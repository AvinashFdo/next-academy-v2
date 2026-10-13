import bcrypt from 'bcryptjs';
import prisma from '../utils/prisma';
import { toNumber } from '../utils/money';
import { AppError } from '../utils/errors';
import { UserRole, UserStatus } from '../generated/prisma';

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
  password: string;
  role: UserRole;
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
        profileImage: true,
        createdAt: true,
        _count: {
          select: { enrollments: true },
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
    users,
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
      profileImage: true,
      createdAt: true,
      _count: {
        select: { enrollments: true, certificates: true },
      },
    },
  });

  if (!user) throw new AppError('User not found', 404);
  return user;
};

// ─── Create user (admin or finance only — never learner) ──────────────────────

export const createStaffUser = async (data: CreateUserData) => {
  const { name, email, password, role } = data;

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

  return user;
};

// ─── Update user details ──────────────────────────────────────────────────────

export const updateUser = async (
  userId: string,
  data: { name?: string; email?: string }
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

  return prisma.user.update({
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
};

// ─── Change user role ─────────────────────────────────────────────────────────

export const changeUserRole = async (userId: string, role: UserRole) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);

  if ((role === 'ADMIN' || role === 'FINANCE') && user.authProvider === 'GOOGLE') {
    throw new AppError(
      'Google sign-in accounts cannot be promoted to staff roles',
      400
    );
  }

  return prisma.user.update({
    where: { id: userId },
    data: { role },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
    },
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
  newPassword: string
) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);

  if (user.authProvider !== 'LOCAL' || !user.password) {
    throw new AppError('Google sign-in accounts cannot change their password here', 400);
  }

  const isValid = await bcrypt.compare(currentPassword, user.password);
  if (!isValid) throw new AppError('Current password is incorrect', 400);

  if (newPassword.length < 8) {
    throw new AppError('New password must be at least 8 characters', 400);
  }

  const hashedPassword = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: userId }, data: { password: hashedPassword } });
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
  status: UserStatus
) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);

  return prisma.user.update({
    where: { id: userId },
    data: { status },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
    },
  });
};
