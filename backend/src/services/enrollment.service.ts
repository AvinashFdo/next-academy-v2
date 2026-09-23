import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { Prisma, PaymentStatus } from '../generated/prisma';

// ─── Types ────────────────────────────────────────────────────────────────────

interface EnrollmentFilters {
  search?: string;
  courseId?: string;
  paymentStatus?: PaymentStatus;
  page?: number;
  limit?: number;
}

// ─── Get all enrollments (admin view) ─────────────────────────────────────────

export const getAllEnrollments = async (filters: EnrollmentFilters = {}) => {
  const { search, courseId, paymentStatus, page = 1, limit = 20 } = filters;

  const where: Prisma.EnrollmentWhereInput = {};

  if (courseId) where.courseId = courseId;
  if (paymentStatus) where.paymentStatus = paymentStatus;

  if (search) {
    where.OR = [
      { user: { name: { contains: search, mode: 'insensitive' } } },
      { user: { email: { contains: search, mode: 'insensitive' } } },
      { course: { title: { contains: search, mode: 'insensitive' } } },
    ];
  }

  const skip = (page - 1) * limit;

  const [enrollments, total] = await Promise.all([
    prisma.enrollment.findMany({
      where,
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
        course: {
          select: { id: true, title: true, type: true, price: true },
        },
      },
      orderBy: { enrolledAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.enrollment.count({ where }),
  ]);

  return {
    enrollments,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

// ─── Enroll a learner manually (admin action) ─────────────────────────────────

export const adminEnrollLearner = async (userId: string, courseId: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);

  if (user.role !== 'LEARNER') {
    throw new AppError('Only learner accounts can be enrolled in courses', 400);
  }

  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('Course not found', 404);

  const existing = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });

  if (existing) {
    throw new AppError('This learner is already enrolled in this course', 409);
  }

  return prisma.enrollment.create({
    data: {
      userId,
      courseId,
      paymentStatus: course.type === 'FREE' ? 'FREE' : 'PAID',
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
      course: { select: { id: true, title: true } },
    },
  });
};

// ─── Remove an enrollment (admin action) ──────────────────────────────────────

export const removeEnrollment = async (enrollmentId: string) => {
  const enrollment = await prisma.enrollment.findUnique({
    where: { id: enrollmentId },
  });

  if (!enrollment) throw new AppError('Enrollment not found', 404);

  await prisma.enrollment.delete({ where: { id: enrollmentId } });
};

// ─── Learner: enroll in a free published course ───────────────────────────────

export const enrollLearnerInCourse = async (userId: string, courseId: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);

  if (user.role !== 'LEARNER') {
    throw new AppError('Only learner accounts can enroll in courses', 403);
  }

  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('Course not found', 404);
  if (course.status !== 'PUBLISHED') {
    throw new AppError('This course is not available for enrollment', 400);
  }

  const existing = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });
  if (existing) {
    throw new AppError('You are already enrolled in this course', 409);
  }

  if (course.type === 'PAID') {
    throw new AppError(
      'Paid course enrollment requires checkout. Please use the purchase flow.',
      400
    );
  }

  return prisma.enrollment.create({
    data: {
      userId,
      courseId,
      paymentStatus: 'FREE',
    },
    include: {
      course: true,
    },
  });
};

// ─── Learner: get my enrollments ──────────────────────────────────────────────

export const getMyEnrollments = async (userId: string) => {
  return prisma.enrollment.findMany({
    where: { userId },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          slug: true,
          thumbnail: true,
          category: true,
          level: true,
          duration: true,
          instructor: true,
        },
      },
    },
    orderBy: { enrolledAt: 'desc' },
  });
};

// ─── Check if learner is enrolled in a specific course ────────────────────────

export const checkEnrollment = async (userId: string, courseId: string) => {
  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });

  return { isEnrolled: !!enrollment, enrollment };
};

// ─── Learner dashboard stats ───────────────────────────────────────────────────

export const getLearnerDashboardStats = async (userId: string) => {
  // Run all independent queries in parallel
  const [enrollments, allAttempts, passedAttempts, recentQuizAttempts] =
    await Promise.all([
      prisma.enrollment.findMany({
        where: { userId },
        include: {
          course: {
            select: {
              id: true,
              title: true,
              slug: true,
              thumbnail: true,
              category: true,
              duration: true,
              instructor: true,
            },
          },
        },
        orderBy: { enrolledAt: 'desc' },
      }),
      prisma.quizAttempt.count({
        where: { userId, submittedAt: { not: null } },
      }),
      prisma.quizAttempt.count({
        where: { userId, submittedAt: { not: null }, passed: true },
      }),
      prisma.quizAttempt.findMany({
        where: { userId, submittedAt: { not: null } },
        orderBy: { submittedAt: 'desc' },
        take: 5,
        include: {
          quiz: {
            select: {
              title: true,
              lesson: { select: { title: true } },
            },
          },
        },
      }),
    ]);

  const totalEnrolled = enrollments.length;
  const completedCourses = enrollments.filter((e) => e.progress >= 100).length;
  const averageProgress =
    totalEnrolled > 0
      ? Math.round(
          enrollments.reduce((sum, e) => sum + e.progress, 0) / totalEnrolled
        )
      : 0;

  const quizPassRate = allAttempts > 0
    ? Math.round((passedAttempts / allAttempts) * 100)
    : 0;

  return {
    totalEnrolled,
    completedCourses,
    averageProgress,
    quizPassRate,
    certificateCount: completedCourses,
    enrollments,
    recentQuizAttempts,
  };
};
