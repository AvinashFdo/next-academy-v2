import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import prisma from '../utils/prisma';
import { signToken } from '../utils/jwt';
import { AppError } from '../utils/errors';
import { sendEmail } from '../utils/email';
import { renderEmail } from '../emails';
import { appUrl } from '../emails/config';
import { firstNameOf, formatDate } from '../emails/format';

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// ─── Register ────────────────────────────────────────────────────────────────

export const registerUser = async (data: {
  name: string;
  email: string;
  password: string;
}) => {
  const { name, email, password } = data;

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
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

  return { user, token };
};

// ─── Login ───────────────────────────────────────────────────────────────────

export const loginUser = async (data: {
  email: string;
  password: string;
}) => {
  const { email, password } = data;

  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  if (user.status === 'INACTIVE') {
    throw new AppError('Your account has been deactivated. Please contact support.', 403);
  }

  if (!user.password) {
    // An invited staff member who hasn't set a password yet is not a Google account.
    if (user.authProvider !== 'GOOGLE') {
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

export const googleLogin = async (idToken: string) => {
  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: process.env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();
  if (!payload || !payload.email) {
    throw new AppError('Invalid Google token', 400);
  }

  const { email, name, sub: googleId, picture } = payload;

  const existingUser = await prisma.user.findUnique({ where: { email } });

  if (existingUser) {
    if (existingUser.role === 'ADMIN' || existingUser.role === 'FINANCE') {
      throw new AppError('Staff accounts cannot use Google sign-in', 403);
    }

    if (existingUser.status === 'INACTIVE') {
      throw new AppError('Your account has been deactivated. Please contact support.', 403);
    }

    if (!existingUser.googleId) {
      await prisma.user.update({
        where: { id: existingUser.id },
        data: { googleId, authProvider: 'GOOGLE' },
      });
    }

    const token = signToken({
      id: existingUser.id,
      email: existingUser.email,
      role: existingUser.role,
    });

    return {
      user: {
        id: existingUser.id,
        name: existingUser.name,
        email: existingUser.email,
        role: existingUser.role,
        status: existingUser.status,
        profileImage: existingUser.profileImage,
      },
      token,
    };
  }

  const newUser = await prisma.user.create({
    data: {
      name: name || email.split('@')[0],
      email,
      googleId,
      profileImage: picture,
      role: 'LEARNER',
      status: 'ACTIVE',
      authProvider: 'GOOGLE',
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      profileImage: true,
    },
  });

  const token = signToken({
    id: newUser.id,
    email: newUser.email,
    role: newUser.role,
  });

  return { user: newUser, token };
};

// ─── Forgot Password ──────────────────────────────────────────────────────────

export const forgotPassword = async (email: string) => {
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || user.authProvider === 'GOOGLE') return;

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

  try {
    await sendEmail({
      to: user.email,
      ...renderEmail('password-reset', {
        firstName: firstNameOf(user.name),
        email: user.email,
        resetUrl,
        expiresInMinutes: 30,
      }),
    });
  } catch (emailErr) {
    console.error('[forgotPassword] email delivery failed:', emailErr);
  }
};

// ─── Reset Password ───────────────────────────────────────────────────────────

export const resetPassword = async (data: {
  token: string;
  password: string;
}) => {
  const { token, password } = data;

  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400);
  }

  const hashedToken = hashToken(token);

  // Cheap early check so a spent or expired link fails before the slow hash.
  if (!(await isResetTokenValid(token))) {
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

  return user;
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
  if (user.authProvider === 'GOOGLE') throw new AppError('This user signs in with Google, so there is no password to reset', 400);
  if (user.status !== 'ACTIVE') throw new AppError('Reactivate the account before sending a password reset', 400);

  if (!user.password && (user.role === 'ADMIN' || user.role === 'FINANCE')) {
    const sent = await sendStaffInvite(user, user.role === 'ADMIN' ? 'Admin' : 'Finance', undefined, await inviterNameOf(actorId));
    if (!sent) throw new AppError('We could not send the email. Please try again.', 502);
    return;
  }

  const rawToken = await issuePasswordToken(user.id, RESET_TTL_MS);
  const resetUrl = `${appUrl()}/reset-password?token=${rawToken}`;
  try {
    await sendEmail({
      to: user.email,
      ...renderEmail('password-reset', {
        firstName: firstNameOf(user.name),
        email: user.email,
        resetUrl,
        expiresInMinutes: 30,
      }),
    });
  } catch (err) {
    console.error('[sendPasswordResetEmailToUser] email delivery failed:', err);
    throw new AppError('We could not send the email. Please try again.', 502);
  }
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
  try {
    await sendEmail({
      to: user.email,
      ...renderEmail('staff-invite', {
        firstName: firstNameOf(user.name),
        email: user.email,
        inviterName,
        roleLabel,
        roleDescription: ROLE_DESCRIPTIONS[roleLabel],
        inviteNote: note,
        acceptUrl: `${appUrl()}/reset-password?token=${rawToken}`,
        expiresAt: formatDate(new Date(Date.now() + INVITE_TTL_MS)),
      }),
    });
    return true;
  } catch (err) {
    console.error('[sendStaffInvite] email delivery failed:', err);
    return false;
  }
};
