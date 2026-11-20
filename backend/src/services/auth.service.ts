import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import prisma from '../utils/prisma';
import { signToken } from '../utils/jwt';
import { AppError } from '../utils/errors';
import { sendTemplate, queueTemplate } from '../emails/send';
import { appUrl } from '../emails/config';
import { isGoogleOnly, withAuthFlags } from '../utils/authFlags';
import { describeDevice, firstNameOf, formatDate, formatDateTime } from '../emails/format';
import { Prisma } from '../generated/prisma';
import { EMAIL_PATTERN, normaliseEmail } from '../utils/normalise';

// ─── Register ────────────────────────────────────────────────────────────────

export const registerUser = async (data: {
  name: string;
  email: string;
  password: string;
}) => {
  const { name, password } = data;
  const email = normaliseEmail(data.email);

  if (!EMAIL_PATTERN.test(email)) {
    throw new AppError('Please provide a valid email address', 400);
  }

  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400);
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError('An account with this email already exists', 409);
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      password: hashedPassword,
      role: 'LEARNER',
      status: 'ACTIVE',
      authProvider: 'LOCAL',
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      profileImage: true,
      createdAt: true,
    },
  });

  const token = signToken({ id: user.id, email: user.email, role: user.role });

  // Only the request whose insert succeeded gets here, so one welcome per account.
  queueTemplate(
    'welcome',
    user.email,
    { firstName: firstNameOf(user.name), email: user.email, browseUrl: `${appUrl()}/catalog` },
    { dedupeKey: `welcome:${user.id}` }
  );

  return { user, token };
};

// ─── Login ───────────────────────────────────────────────────────────────────

export const loginUser = async (data: {
  email: string;
  password: string;
}) => {
  const { password } = data;
  const email = normaliseEmail(data.email);

  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  if (user.status === 'INACTIVE') {
    throw new AppError('Your account has been deactivated. Please contact support.', 403);
  }

  if (!user.password) {
    // An invited staff member who hasn't set a password yet is not a Google account.
    if (!isGoogleOnly(user)) {
      throw new AppError('This account has no password yet. Use the link in your invitation email, or reset your password.', 400);
    }
    throw new AppError('This account uses Google sign-in. Please log in with Google.', 400);
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);
  if (!isPasswordValid) {
    throw new AppError('Invalid email or password', 401);
  }

  const token = signToken({ id: user.id, email: user.email, role: user.role });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      profileImage: user.profileImage,
    },
    token,
  };
};

// ─── Google Login ─────────────────────────────────────────────────────────────
// Authorisation-code flow: the browser popup returns a one-time `code`; the
// server exchanges it (client id + client SECRET, redirect_uri "postmessage")
// for tokens and verifies the returned ID token. The secret never reaches the
// browser.

const GOOGLE_NOT_CONFIGURED = 'Google sign-in is not configured.';

interface GoogleIdentity {
  googleId: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

const exchangeGoogleCode = async (code: string): Promise<GoogleIdentity> => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new AppError(GOOGLE_NOT_CONFIGURED, 503);

  const client = new OAuth2Client(clientId, clientSecret, 'postmessage');
  let idToken: string | null | undefined;
  try {
    idToken = (await client.getToken(code)).tokens.id_token;
  } catch (err) {
    console.error('[googleLogin] code exchange failed:', err instanceof Error ? err.message : err);
    throw new AppError('Google sign-in failed. Please try again.', 400);
  }
  if (!idToken) throw new AppError('Google sign-in failed. Please try again.', 400);

  let payload;
  try {
    payload = (await client.verifyIdToken({ idToken, audience: clientId })).getPayload();
  } catch (err) {
    console.error('[googleLogin] ID token verification failed:', err instanceof Error ? err.message : err);
    throw new AppError('Invalid Google token', 400);
  }
  if (!payload?.sub || !payload.email) throw new AppError('Invalid Google token', 400);

  return {
    googleId: payload.sub,
    email: payload.email,
    emailVerified: payload.email_verified === true,
    name: payload.name ?? null,
    picture: payload.picture ?? null,
  };
};

const PUBLIC_USER = { id: true, name: true, email: true, role: true, status: true, profileImage: true } as const;
type PublicUser = { id: string; name: string; email: string; role: string; status: string; profileImage: string | null };

const signedIn = (user: PublicUser) => ({
  user: { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status, profileImage: user.profileImage },
  token: signToken({ id: user.id, email: user.email, role: user.role }),
});

const assertMayUseGoogle = (user: { role: string; status: string }) => {
  if (user.role === 'ADMIN' || user.role === 'FINANCE') throw new AppError('Staff accounts cannot use Google sign-in', 403);
  if (user.status === 'INACTIVE') throw new AppError('Your account has been deactivated. Please contact support.', 403);
};

// Which existing account does this Google identity belong to?
//  1. the account that already has this Google id;
//  2. otherwise the account with this email (case-insensitive).
const findAccountFor = async (g: GoogleIdentity) => {
  const byGoogleId = await prisma.user.findUnique({ where: { googleId: g.googleId } });
  if (byGoogleId) return { user: byGoogleId, matchedBy: 'googleId' as const };
  const byEmail = await prisma.user.findFirst({ where: { email: { equals: g.email, mode: 'insensitive' } } });
  return byEmail ? { user: byEmail, matchedBy: 'email' as const } : null;
};

export const googleLogin = async (code: string, userAgent?: string) => {
  const g = await exchangeGoogleCode(code);

  const found = await findAccountFor(g);
  if (found) return signInExisting(g, found, userAgent);

  // New account. An unverified Google email may not create one.
  if (!g.emailVerified) {
    throw new AppError('Google has not verified this email address, so we cannot create an account with it.', 403);
  }

  let newUser: PublicUser;
  try {
    newUser = await prisma.user.create({
      data: {
        name: g.name || g.email.split('@')[0],
        email: normaliseEmail(g.email),
        googleId: g.googleId,
        profileImage: g.picture,
        role: 'LEARNER',
        status: 'ACTIVE',
        authProvider: 'GOOGLE',
      },
      select: PUBLIC_USER,
    });
  } catch (err) {
    // Two first sign-ins at once: the other request created the account. This
    // one signs in to it and sends no welcome.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
    const raced = await findAccountFor(g);
    if (!raced) throw err;
    return signInExisting(g, raced, userAgent);
  }

  // Only the request whose insert succeeded sends the welcome.
  queueTemplate(
    'welcome-google',
    newUser.email,
    { firstName: firstNameOf(newUser.name), email: newUser.email, browseUrl: `${appUrl()}/catalog` },
    { dedupeKey: `welcome:${newUser.id}` }
  );

  return signedIn(newUser);
};

const signInExisting = async (
  g: GoogleIdentity,
  found: { user: Prisma.UserGetPayload<object>; matchedBy: 'googleId' | 'email' },
  userAgent?: string
) => {
  const { user, matchedBy } = found;
  assertMayUseGoogle(user);

  // Matched by Google id: this Google account is already theirs. (The account's
  // email is deliberately not changed if Google's differs.)
  if (matchedBy === 'googleId') return signedIn(user);

  // Matched by email only. A stored Google id is never overwritten.
  if (user.googleId) {
    throw new AppError(
      'This email address is already linked to a different Google account. Sign in with the Google account you used before, or with your password.',
      403
    );
  }
  // Linking an existing account is only safe when Google vouches for the email.
  if (!g.emailVerified) {
    throw new AppError(
      'Google has not verified this email address, so we cannot link it to your existing account. Please sign in with your email and password.',
      403
    );
  }

  // Link: set the Google id only where none is set, so two requests cannot both
  // link, and `authProvider` is left alone (password tools keep working).
  let linked: { count: number };
  try {
    linked = await prisma.user.updateMany({ where: { id: user.id, googleId: null }, data: { googleId: g.googleId } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('This Google account is already linked to a different account.', 403);
    }
    throw err;
  }
  if (linked.count === 0) {
    // Someone linked it a moment ago: fine if it was this same Google account.
    const now = await prisma.user.findUnique({ where: { id: user.id } });
    if (!now || now.googleId !== g.googleId) {
      throw new AppError('This email address is already linked to a different Google account.', 403);
    }
    return signedIn(now);
  }

  if (user.password) {
    queueTemplate(
      'google-linked',
      user.email,
      {
        firstName: firstNameOf(user.name),
        email: user.email,
        googleEmail: g.email,
        linkedAt: formatDateTime(new Date()),
        device: describeDevice(userAgent),
        resetUrl: `${appUrl()}/forgot-password`,
      },
      { dedupeKey: `google-linked:${user.id}` }
    );
  }
  return signedIn(user);
};

// ─── Forgot Password ──────────────────────────────────────────────────────────

export const forgotPassword = async (rawEmail: string) => {
  const user = await prisma.user.findUnique({ where: { email: normaliseEmail(rawEmail) } });

  // Nothing to reset for an account that only signs in with Google (no password hash).
  if (!user || isGoogleOnly(user)) return;

  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expires = new Date(Date.now() + 30 * 60 * 1000);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordResetToken: hashedToken,
      passwordResetExpires: expires,
    },
  });

  const resetUrl = `${appUrl()}/reset-password?token=${rawToken}`;

  // In the background, so the response time does not reveal whether the account exists.
  queueTemplate('password-reset', user.email, {
    firstName: firstNameOf(user.name),
    email: user.email,
    resetUrl,
    expiresInMinutes: 30,
  });
};

// ─── Reset Password ───────────────────────────────────────────────────────────

export const resetPassword = async (data: {
  token: string;
  password: string;
  /** User-Agent of the request, shown in the "password changed" notice. */
  userAgent?: string;
}) => {
  const { token, password } = data;

  if (typeof token !== 'string' || typeof password !== 'string' || !token) {
    throw new AppError('A reset token and a new password are required.', 400);
  }
  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400);
  }

  const hashedToken = hashToken(token);

  // Cheap early check so a spent or expired link fails before the slow hash.
  const target = await prisma.user.findFirst({
    where: { passwordResetToken: hashedToken, passwordResetExpires: { gt: new Date() } },
    select: { id: true, name: true, email: true, password: true },
  });
  if (!target) {
    throw new AppError('This link has expired or has already been used', 400);
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  // Single-use: the token is claimed and the password changed in ONE atomic
  // statement. If two requests race with the same link, only one matches the
  // still-stored token; the other updates nothing and is rejected. A user holds
  // one token at a time (a new reset or invite overwrites the old one), so
  // clearing it here also invalidates every other outstanding link.
  const claimed = await prisma.user.updateMany({
    where: { passwordResetToken: hashedToken, passwordResetExpires: { gt: new Date() } },
    data: { password: hashedPassword, passwordResetToken: null, passwordResetExpires: null },
  });
  if (claimed.count !== 1) {
    throw new AppError('This link has expired or has already been used', 400);
  }

  // Security notice. Not sent when this was the first password (a new staff
  // member accepting an invite): there was no earlier password to be changed.
  if (target.password) {
    queueTemplate('password-changed', target.email, {
      firstName: firstNameOf(target.name),
      email: target.email,
      changedAt: formatDateTime(new Date()),
      device: describeDevice(data.userAgent),
      resetUrl: `${appUrl()}/forgot-password`,
    });
  }
};

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** True while the (hashed, stored) reset or invite token exists and has not expired. */
export const isResetTokenValid = async (token: string): Promise<boolean> => {
  if (!token || typeof token !== 'string') return false;
  const user = await prisma.user.findFirst({
    where: { passwordResetToken: hashToken(token), passwordResetExpires: { gt: new Date() } },
    select: { id: true },
  });
  return !!user;
};

// ─── Get Current User ─────────────────────────────────────────────────────────

export const getCurrentUser = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      profileImage: true,
      authProvider: true,
      password: true,
      googleId: true,
      createdAt: true,
      _count: {
        select: {
          enrollments: true,
          certificates: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  return withAuthFlags(user);
};

// ─── Staff: password reset email and invites ─────────────────────────────────
// Both reuse the single-use reset token, so the link lands on the normal
// /reset-password page. A reset link lasts 30 minutes; an invite lasts 7 days.

const RESET_TTL_MS = 30 * 60 * 1000;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const issuePasswordToken = async (userId: string, ttlMs: number): Promise<string> => {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  await prisma.user.update({
    where: { id: userId },
    data: { passwordResetToken: hashedToken, passwordResetExpires: new Date(Date.now() + ttlMs) },
  });
  return rawToken;
};

const ROLE_DESCRIPTIONS = {
  Admin: 'Full access: courses, learners, certificates, finance and settings.',
  Finance: 'Finance overview and transactions. Read-only.',
} as const;

// Admin-triggered reset for another user. Unlike the public "forgot password"
// flow, the admin is told when the email could not be sent. A staff member who
// has never set a password gets the invite (a fresh 7-day link) instead, since a
// "reset" email makes no sense to them.
export const sendPasswordResetEmailToUser = async (userId: string, actorId?: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);
  if (isGoogleOnly(user)) throw new AppError('This user signs in with Google, so there is no password to reset', 400);
  if (user.status !== 'ACTIVE') throw new AppError('Reactivate the account before sending a password reset', 400);

  if (!user.password && (user.role === 'ADMIN' || user.role === 'FINANCE')) {
    const sent = await sendStaffInvite(user, user.role === 'ADMIN' ? 'Admin' : 'Finance', undefined, await inviterNameOf(actorId));
    if (!sent) throw new AppError('We could not send the email. Please try again.', 502);
    return;
  }

  const rawToken = await issuePasswordToken(user.id, RESET_TTL_MS);
  const resetUrl = `${appUrl()}/reset-password?token=${rawToken}`;
  const result = await sendTemplate('password-reset', user.email, {
    firstName: firstNameOf(user.name),
    email: user.email,
    resetUrl,
    expiresInMinutes: 30,
  });
  if (result !== 'sent') throw new AppError('We could not send the email. Please try again.', 502);
};

const inviterNameOf = async (actorId?: string): Promise<string> => {
  if (!actorId) return 'The Altitude team';
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  return actor?.name || 'The Altitude team';
};

// Invitation for a new staff account: sets the password through the reset link.
// Returns false (rather than throwing) when the email could not be delivered, so
// the caller can keep the created account and tell the admin.
export const sendStaffInvite = async (
  user: { id: string; name: string; email: string },
  roleLabel: 'Admin' | 'Finance',
  note?: string,
  inviterName = 'The Altitude team'
): Promise<boolean> => {
  const rawToken = await issuePasswordToken(user.id, INVITE_TTL_MS);
  const result = await sendTemplate('staff-invite', user.email, {
    firstName: firstNameOf(user.name),
    email: user.email,
    inviterName,
    roleLabel,
    roleDescription: ROLE_DESCRIPTIONS[roleLabel],
    inviteNote: note,
    acceptUrl: `${appUrl()}/reset-password?token=${rawToken}`,
    expiresAt: formatDate(new Date(Date.now() + INVITE_TTL_MS)),
  });
  return result === 'sent';
};
