import bcrypt from 'bcryptjs';
import prisma from '../utils/prisma';
import { ACCESS_FILTER } from './courseAccess.service';
import { toNumber } from '../utils/money';
import { AppError } from '../utils/errors';
import { sendStaffInvite } from './auth.service';
import { queueTemplate } from '../emails/send';
import { isGoogleOnly, withAuthFlags } from '../utils/authFlags';
import { appUrl } from '../emails/config';
import { describeDevice, firstNameOf, formatDate, formatDateTime, maskEmail } from '../emails/format';
import { Prisma, UserRole, UserStatus } from '../generated/prisma';

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserFilters {
  search?: string;
  role?: UserRole;
  status?: UserStatus;
  page?: number;
  limit?: number;
}

interface CreateUserData {
  name: string;
  email: string;
  /** Omit to send an invite instead (the new user sets their own). */
  password?: string;
  role: UserRole;
  /** Optional personal line added to the invite email. */
  note?: string;
}

// ─── Get all users with filters ───────────────────────────────────────────────

export const getAllUsers = async (filters: UserFilters = {}) => {
  const { search, role, status, page = 1, limit = 20 } = filters;

  const where: any = {};

  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ];
  }

  if (role) where.role = role;
  if (status) where.status = status;

  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        authProvider: true,
        password: true,
        googleId: true,
        profileImage: true,
        createdAt: true,
        _count: {
          select: { enrollments: { where: ACCESS_FILTER } },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);

  // Role tab counts — ignore the role filter itself so all tabs stay visible,
  // but respect search/status so the counts match what's actually browsable
  const roleCountWhere = { ...where };
  delete roleCountWhere.role;
  const [adminCount, financeCount, learnerCount] = await Promise.all([
    prisma.user.count({ where: { ...roleCountWhere, role: 'ADMIN' } }),
    prisma.user.count({ where: { ...roleCountWhere, role: 'FINANCE' } }),
    prisma.user.count({ where: { ...roleCountWhere, role: 'LEARNER' } }),
  ]);

  return {
    users: users.map(withAuthFlags),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    roleCounts: {
      all: adminCount + financeCount + learnerCount,
      ADMIN: adminCount,
      FINANCE: financeCount,
      LEARNER: learnerCount,
    },
  };
};

// ─── Get single user by ID ────────────────────────────────────────────────────

export const getUserById = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      authProvider: true,
      password: true,
      googleId: true,
      profileImage: true,
      createdAt: true,
      _count: {
        select: { enrollments: { where: ACCESS_FILTER }, certificates: true },
      },
    },
  });

  if (!user) throw new AppError('User not found', 404);
  return withAuthFlags(user);
};

// ─── Create user (admin or finance only — never learner) ──────────────────────

export const createStaffUser = async (data: CreateUserData, actorId?: string) => {
  const { name, email, password, role, note } = data;

  if (role === 'LEARNER') {
    throw new AppError(
      'Learners must register through the public registration page',
      400
    );
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    throw new AppError('Please provide a valid email address', 400);
  }

  if (password !== undefined && password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400);
  }
  if (note && note.length > 500) throw new AppError('The note must be 500 characters or fewer', 400);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError('An account with this email already exists', 409);
  }

  // Without a password the new staff member is invited: they set their own
  // through a link that works for 7 days.
  const hashedPassword = password === undefined ? null : await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      password: hashedPassword,
      role,
      status: 'ACTIVE',
      authProvider: 'LOCAL',
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      createdAt: true,
    },
  });

  if (password !== undefined) return { ...user, inviteSent: null as boolean | null };
  const actor = actorId ? await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } }) : null;
  const inviteSent = await sendStaffInvite(user, role === 'ADMIN' ? 'Admin' : 'Finance', note?.trim() || undefined, actor?.name);
  return { ...user, inviteSent };
};

// ─── Update user details ──────────────────────────────────────────────────────

export const updateUser = async (
  userId: string,
  data: { name?: string; email?: string },
  actorId?: string
) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);

  if (data.email && data.email !== user.email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(data.email)) {
      throw new AppError('Please provide a valid email address', 400);
    }

    const existing = await prisma.user.findUnique({
      where: { email: data.email },
    });
    if (existing) {
      throw new AppError('An account with this email already exists', 409);
    }
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
    },
  });

  // Security notice to the OLD address (never the new one, which is only shown masked).
  if (data.email && data.email !== user.email) {
    queueTemplate('email-changed', user.email, {
      firstName: firstNameOf(user.name),
      email: user.email,
      newEmailMasked: maskEmail(data.email),
      changedAt: formatDateTime(new Date()),
      changedBy: actorId && actorId === userId ? 'You' : 'The Altitude team',
    });
  }

  return updated;
};

// ─── Change user role ─────────────────────────────────────────────────────────

const USER_ROLES: UserRole[] = ['LEARNER', 'ADMIN', 'FINANCE'];
const USER_STATUSES: UserStatus[] = ['ACTIVE', 'INACTIVE'];

// Locking every admin out of the admin area can't be undone from the app, so
// the last active admin can't be demoted or deactivated. The count only
// includes ACTIVE users with the ADMIN role, excludes the user being changed,
// and runs on the same transaction client as the update that follows it.
const assertNotLastActiveAdmin = async (
  tx: Prisma.TransactionClient,
  user: { id: string; role: UserRole; status: UserStatus }
) => {
  if (user.role !== 'ADMIN' || user.status !== 'ACTIVE') return;
  const otherAdmins = await tx.user.count({
    where: { role: 'ADMIN', status: 'ACTIVE', id: { not: user.id } },
  });
  if (otherAdmins === 0) {
    throw new AppError("This is the only active admin account, so it can't be demoted or deactivated", 400);
  }
};

// Reads, checks and update happen in one Serializable transaction, so two admins
// demoting or deactivating each other at the same moment can't both pass the
// "another admin exists" check. The loser gets a retryable 409.
const runSerializable = async <T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> => {
  try {
    return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2034') {
      throw new AppError('Another change was made at the same time. Please try again.', 409);
    }
    throw error;
  }
};

const STAFF_SELECT = { id: true, name: true, email: true, role: true, status: true } as const;

export const changeUserRole = async (userId: string, role: UserRole, actorId?: string) => {
  if (!USER_ROLES.includes(role)) {
    throw new AppError(`Role must be one of: ${USER_ROLES.join(', ')}`, 400);
  }

  return runSerializable(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError('User not found', 404);

    if (actorId && actorId === userId && role !== user.role) {
      throw new AppError("You can't change your own role", 400);
    }
    if (role !== 'ADMIN') await assertNotLastActiveAdmin(tx, user);

    if ((role === 'ADMIN' || role === 'FINANCE') && isGoogleOnly(user)) {
      throw new AppError('Google sign-in accounts without a password cannot be promoted to staff roles', 400);
    }

    return tx.user.update({ where: { id: userId }, data: { role }, select: STAFF_SELECT });
  });
};

// ─── Learner: update my own profile (name, photo) ─────────────────────────────

export const updateMyProfile = async (
  userId: string,
  data: { name?: string; profileImage?: string | null }
) => {
  return prisma.user.update({
    where: { id: userId },
    data,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      profileImage: true,
    },
  });
};

// ─── Learner: change my own password (LOCAL accounts only) ────────────────────

export const changeMyPassword = async (
  userId: string,
  currentPassword: string,
  newPassword: string,
  userAgent?: string
) => {
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    throw new AppError('Current and new password are required.', 400);
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);

  // Depends on whether a password exists, not on how the account was created.
  if (!user.password) {
    throw new AppError('This account signs in with Google and has no password to change', 400);
  }

  const isValid = await bcrypt.compare(currentPassword, user.password);
  if (!isValid) throw new AppError('Current password is incorrect', 400);

  if (newPassword.length < 8) {
    throw new AppError('New password must be at least 8 characters', 400);
  }

  const hashedPassword = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: userId }, data: { password: hashedPassword } });

  queueTemplate('password-changed', user.email, {
    firstName: firstNameOf(user.name),
    email: user.email,
    changedAt: formatDateTime(new Date()),
    device: describeDevice(userAgent),
    resetUrl: `${appUrl()}/forgot-password`,
  });
};

// ─── Learner: notification preferences ─────────────────────────────────────────

export const getMyNotificationPreferences = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      notifyCourseUpdates: true,
      notifyQuizResults: true,
      notifyCertificates: true,
      notifyMarketing: true,
    },
  });
  if (!user) throw new AppError('User not found', 404);
  return user;
};

export const updateMyNotificationPreferences = async (
  userId: string,
  data: {
    notifyCourseUpdates?: boolean;
    notifyQuizResults?: boolean;
    notifyCertificates?: boolean;
    notifyMarketing?: boolean;
  }
) => {
  return prisma.user.update({
    where: { id: userId },
    data,
    select: {
      notifyCourseUpdates: true,
      notifyQuizResults: true,
      notifyCertificates: true,
      notifyMarketing: true,
    },
  });
};

// ─── Learner: purchase history ─────────────────────────────────────────────────

// Purchase history shows real purchases only (paid / refunded) — pending and
// failed checkout attempts are internal. Prefer GET /api/payments/me; this
// older route is kept for compatibility and returns the same rows, with money
// as numbers (the DB columns are Decimal).
export const getMyTransactions = async (userId: string) => {
  const rows = await prisma.transaction.findMany({
    where: { userId, status: { in: ['COMPLETED', 'REFUNDED'] } },
    include: { course: { select: { id: true, title: true, slug: true, thumbnail: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((t) => ({
    ...t,
    amount: toNumber(t.amount),
    originalAmount: toNumber(t.originalAmount),
    discountAmount: toNumber(t.discountAmount),
  }));
};

// ─── Change user status (activate / deactivate) ───────────────────────────────

export const changeUserStatus = async (
  userId: string,
  status: UserStatus,
  actorId?: string
) => {
  if (!USER_STATUSES.includes(status)) {
    throw new AppError(`Status must be one of: ${USER_STATUSES.join(', ')}`, 400);
  }

  let deactivated: { name: string; email: string } | null = null;

  const updated = await runSerializable(async (tx) => {
    deactivated = null; // the transaction can be retried
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError('User not found', 404);

    if (status === 'INACTIVE') {
      if (actorId && actorId === userId) throw new AppError("You can't deactivate your own account", 400);
      await assertNotLastActiveAdmin(tx, user);
    }

    // Only a real ACTIVE → INACTIVE change is announced.
    if (status === 'INACTIVE' && user.status === 'ACTIVE') deactivated = { name: user.name, email: user.email };

    return tx.user.update({ where: { id: userId }, data: { status }, select: STAFF_SELECT });
  });

  // After the transaction has committed.
  const notice = deactivated as { name: string; email: string } | null;
  if (notice) {
    queueTemplate('account-deactivated', notice.email, {
      firstName: firstNameOf(notice.name),
      email: notice.email,
      deactivatedAt: formatDate(new Date()),
    });
  }

  return updated;
};
