import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import prisma from '../utils/prisma';
import { signToken } from '../utils/jwt';
import { AppError } from '../utils/errors';
import { sendEmail } from '../utils/email';

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// ─── Register ────────────────────────────────────────────────────────────────

export const registerUser = async (data: {
  name: string;
  email: string;
  password: string;
}) => {
  const { name, email, password } = data;

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    throw new AppError('Please provide a valid email address', 400);
  }

  // Validate password strength
  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400);
  }

  // Check if email already exists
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

  // Google-only account trying to use password login
  if (!user.password) {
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

  // Check if existing user
  const existingUser = await prisma.user.findUnique({ where: { email } });

  if (existingUser) {
    // Block admin and finance from Google login
    if (existingUser.role === 'ADMIN' || existingUser.role === 'FINANCE') {
      throw new AppError('Staff accounts cannot use Google sign-in', 403);
    }

    if (existingUser.status === 'INACTIVE') {
      throw new AppError('Your account has been deactivated. Please contact support.', 403);
    }

    // Link Google ID if not already linked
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

  // Create new learner account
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

  // Always return success — never reveal if email exists
  if (!user || user.authProvider === 'GOOGLE') return;

  // Generate raw token and hashed version
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expires = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordResetToken: hashedToken,
      passwordResetExpires: expires,
    },
  });

  const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${rawToken}`;

  await sendEmail({
    to: user.email,
    subject: 'Reset your NEXT Academy password',
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #0D0F1F;">Reset your password</h2>
        <p style="color: #475569;">Hi ${user.name},</p>
        <p style="color: #475569;">You requested a password reset for your NEXT Academy account. Click the button below to set a new password.</p>
        <a href="${resetUrl}"
           style="display: inline-block; margin: 24px 0; padding: 12px 24px; background: #2563EB; color: white; text-decoration: none; border-radius: 8px; font-weight: 600;">
          Reset password
        </a>
        <p style="color: #94A3B8; font-size: 14px;">This link expires in 30 minutes. If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });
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

  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

  const user = await prisma.user.findFirst({
    where: {
      passwordResetToken: hashedToken,
      passwordResetExpires: { gt: new Date() },
    },
  });

  if (!user) {
    throw new AppError('Reset link is invalid or has expired', 400);
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashedPassword,
      passwordResetToken: null,
      passwordResetExpires: null,
    },
  });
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
