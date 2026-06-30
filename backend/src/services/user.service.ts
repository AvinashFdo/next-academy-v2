import bcrypt from 'bcryptjs';
import prisma from '../utils/prisma';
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

  return {
    users,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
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
