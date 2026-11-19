import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { Prisma, PaymentStatus } from '../generated/prisma';
import { restoreEnrollmentProgress } from './moduleProgress.service';
import { ACCESS_FILTER, hasAccessStatus } from './courseAccess.service';
import { restoreRefundRevokedCertificates } from './refund.service';
import { queueEnrolmentConfirmation } from './purchaseEmails';

// ─── Types ────────────────────────────────────────────────────────────────────

interface EnrollmentFilters {
  search?: string;
  courseId?: string;
  userId?: string;
  paymentStatus?: PaymentStatus;
  page?: number;
  limit?: number;
}

// ─── Get all enrollments (admin view) ─────────────────────────────────────────

const PAYMENT_STATUSES: PaymentStatus[] = ['FREE', 'PENDING', 'PAID', 'FAILED', 'REFUNDED', 'COMPLIMENTARY'];

const buildEnrollmentWhere = ({ search, courseId, userId, paymentStatus }: EnrollmentFilters): Prisma.EnrollmentWhereInput => {
  if (paymentStatus && !PAYMENT_STATUSES.includes(paymentStatus)) {
    throw new AppError(`Payment status must be one of: ${PAYMENT_STATUSES.join(', ')}`, 400);
  }

  const where: Prisma.EnrollmentWhereInput = {};
  if (courseId) where.courseId = courseId;
  if (userId) where.userId = userId;
  // Refunded enrolments give no access, so they are not part of the default
  // list, totals or average: they show under the Refunded filter.
  if (paymentStatus) where.paymentStatus = paymentStatus;
  else Object.assign(where, ACCESS_FILTER);
  if (search) {
    where.OR = [
      { user: { name: { contains: search, mode: 'insensitive' } } },
      { user: { email: { contains: search, mode: 'insensitive' } } },
      { course: { title: { contains: search, mode: 'insensitive' } } },
    ];
  }
  return where;
};

export const getAllEnrollments = async (filters: EnrollmentFilters = {}) => {
  const { page = 1, limit = 20 } = filters;
  const where = buildEnrollmentWhere(filters);
  const skip = (page - 1) * limit;

  const [enrollments, total, progressAgg] = await Promise.all([
    prisma.enrollment.findMany({
      where,
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
        course: {
          select: { id: true, title: true, type: true, price: true },
        },
        // For the "Added by {admin}" caption on complimentary enrolments.
        grantedBy: { select: { id: true, name: true } },
      },
      orderBy: { enrolledAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.enrollment.count({ where }),
    // Header summary: average completion across everything that matches.
    prisma.enrollment.aggregate({ where, _avg: { progress: true } }),
  ]);

  return {
    enrollments,
    total,
    averageProgress: Math.round(progressAgg._avg.progress ?? 0),
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

export const getAllEnrollmentsForExport = async (filters: Omit<EnrollmentFilters, 'page' | 'limit'> = {}) => {
  return prisma.enrollment.findMany({
    where: buildEnrollmentWhere(filters),
    include: {
      user: { select: { name: true, email: true } },
      course: { select: { title: true } },
    },
    orderBy: { enrolledAt: 'desc' },
  });
};

// ─── Enroll a learner manually (admin action) ─────────────────────────────────

export const adminEnrollLearner = async (userId: string, courseId: string, grantedById: string) => {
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

  // An enrolment that gives access blocks this. A REFUNDED one does not: the
  // admin can give the learner access again, which reuses that row.
  if (existing && hasAccessStatus(existing.paymentStatus)) {
    throw new AppError('This learner is already enrolled in this course', 409);
  }

  // Enrolling someone in a paid course by hand takes no payment, so it is
  // COMPLIMENTARY (no Transaction, never counted as revenue), not PAID.
  const paymentStatus = course.type === 'FREE' ? 'FREE' : 'COMPLIMENTARY';

  const result = await prisma.$transaction(async (tx) => {
    const enrolment = existing
      ? await tx.enrollment.update({ where: { id: existing.id }, data: { paymentStatus, grantedById } })
      : await tx.enrollment.create({ data: { userId, courseId, paymentStatus, grantedById } });
    // Lesson progress is kept when an enrolment is removed: rebuild from it.
    await restoreEnrollmentProgress(tx, enrolment.id, userId, courseId);
    // Access is back, so certificates revoked only because of the refund come back too.
    if (existing) await restoreRefundRevokedCertificates(tx, userId, courseId);
    return tx.enrollment.findUniqueOrThrow({
      where: { id: enrolment.id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true } },
      },
    });
  });
  // After the commit: the learner is told they were given access.
  void queueEnrolmentConfirmation(userId, courseId, 'complimentary');
  return result;
};

// ─── Remove an enrollment (admin action) ──────────────────────────────────────

export const removeEnrollment = async (enrollmentId: string) => {
  const enrollment = await prisma.enrollment.findUnique({
    where: { id: enrollmentId },
  });

  if (!enrollment) throw new AppError('Enrolment not found', 404);

  await prisma.enrollment.delete({ where: { id: enrollmentId } });
};

// ─── Learner: enroll in a free published course ───────────────────────────────

export const enrollLearnerInCourse = async (userId: string, courseId: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404);

  if (user.role !== 'LEARNER') {
    throw new AppError('Only learner accounts can enrol in courses', 403);
  }

  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('Course not found', 404);
  if (course.status !== 'PUBLISHED') {
    throw new AppError('This course is not available for enrolment', 400);
  }

  const existing = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });
  if (existing && hasAccessStatus(existing.paymentStatus)) {
    throw new AppError('You are already enrolled in this course', 409);
  }

  if (course.type === 'PAID') {
    throw new AppError(
      'Paid course enrolment requires checkout. Please use the purchase flow.',
      400
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    // (A leftover refunded row from when the course was paid is reused.)
    const created = existing
      ? await tx.enrollment.update({ where: { id: existing.id }, data: { paymentStatus: 'FREE' } })
      : await tx.enrollment.create({ data: { userId, courseId, paymentStatus: 'FREE' } });
    // Lesson progress is kept when an enrolment is removed: rebuild from it.
    await restoreEnrollmentProgress(tx, created.id, userId, courseId);
    return tx.enrollment.findUniqueOrThrow({ where: { id: created.id }, include: { course: true } });
  });
  void queueEnrolmentConfirmation(userId, courseId, 'free');
  return result;
};

// ─── Learner: get my enrollments ──────────────────────────────────────────────

export const getMyEnrollments = async (userId: string) => {
  const enrollments = await prisma.enrollment.findMany({
    // Refunded enrolments are not "my courses" any more.
    where: { userId, ...ACCESS_FILTER },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          slug: true,
          thumbnail: true,
          level: true,
          duration: true,
          category: { select: { name: true } },
          instructor: { select: { name: true } },
        },
      },
    },
    orderBy: { enrolledAt: 'desc' },
  });

  // Flatten category/instructor back to strings — matches the shape the
  // pre-Phase-2 frontend Course type expects.
  // Review state for the dashboard and completion screen: has the learner reviewed this
  // course, and may they (a lesson completed and no review yet)? No moderation detail.
  const courseIds = enrollments.map((e) => e.courseId);
  const [reviews, doneRows] = courseIds.length
    ? await Promise.all([
        prisma.review.findMany({ where: { userId, courseId: { in: courseIds } }, select: { courseId: true } }),
        prisma.lessonProgress.groupBy({ by: ['courseId'], where: { userId, courseId: { in: courseIds }, completed: true }, _count: { _all: true } }),
      ])
    : [[], []];
  const reviewed = new Set(reviews.map((r) => r.courseId));
  const hasLesson = new Set(doneRows.map((r) => r.courseId));

  return enrollments.map((e) => ({
    ...e,
    hasReview: reviewed.has(e.courseId),
    canReview: !reviewed.has(e.courseId) && hasLesson.has(e.courseId),
    course: {
      ...e.course,
      category: e.course.category?.name ?? '',
      instructor: e.course.instructor?.name ?? '',
    },
  }));
};

// ─── Check if learner is enrolled in a specific course ────────────────────────

export const checkEnrollment = async (userId: string, courseId: string) => {
  const row = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });
  // A refunded enrolment is reported as "not enrolled" (with a flag so the
  // course page can say the earlier purchase was refunded).
  const enrollment = row && hasAccessStatus(row.paymentStatus) ? row : null;
  const refunded = row?.paymentStatus === 'REFUNDED';

  // Lessons the learner has finished — the course page's enrolled card shows
  // "N of M lessons to go" from this (progress % also counts assessments).
  const lessonsCompleted = enrollment
    ? await prisma.lessonProgress.count({ where: { userId, courseId, completed: true } })
    : 0;

  return { isEnrolled: !!enrollment, enrollment, lessonsCompleted, refunded };
};

// ─── Learner dashboard stats ───────────────────────────────────────────────────

export const getLearnerDashboardStats = async (userId: string) => {
  // Run all independent queries in parallel
  const [enrollments, allAttempts, passedAttempts, recentQuizAttempts] =
    await Promise.all([
      prisma.enrollment.findMany({
        where: { userId, ...ACCESS_FILTER },
        include: {
          course: {
            select: {
              id: true,
              title: true,
              slug: true,
              thumbnail: true,
              duration: true,
              category: { select: { id: true, name: true } },
              instructor: { select: { id: true, name: true } },
              _count: { select: { lessons: true } },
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
              module: { select: { title: true } },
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

  // "Pick up where you left off" — computed from progress/enrolledAt directly,
  // NOT from lastLessonId. lastLessonId is only set once the learner opens
  // the lesson player and triggers the /view endpoint (trackLessonView), so
  // an enrollment whose progress came from somewhere else (seeding, direct
  // completion) would have progress > 0 but no lastLessonId and silently
  // never surface as a resume candidate.
  // Priority: most recently updated in-progress enrollment (0 < progress <
  // 100); fall back to the most recently enrolled not-yet-started course.
  // `order` is only unique WITHIN a module (each module's lessons restart at
  // 1) — sort by the module's own order first, then lesson order, so this
  // flat list matches actual course sequence.
  const resumeCourseSelect = {
    id: true,
    title: true,
    slug: true,
    thumbnail: true,
    lessons: {
      select: { id: true, title: true, order: true },
      orderBy: [{ module: { order: 'asc' as const } }, { order: 'asc' as const }],
    },
  };

  const resumeEnrollment =
    (await prisma.enrollment.findFirst({
      where: { userId, ...ACCESS_FILTER, progress: { gt: 0, lt: 100 } },
      orderBy: { updatedAt: 'desc' },
      include: { course: { select: resumeCourseSelect } },
    })) ??
    (await prisma.enrollment.findFirst({
      where: { userId, ...ACCESS_FILTER, progress: 0 },
      orderBy: { enrolledAt: 'desc' },
      include: { course: { select: resumeCourseSelect } },
    }));

  let resume = null;
  if (resumeEnrollment) {
    const completedProgress = await prisma.lessonProgress.findMany({
      where: { userId, courseId: resumeEnrollment.courseId, completed: true },
      select: { lessonId: true },
    });
    const completedIds = new Set(completedProgress.map((p) => p.lessonId));
    const resumeLesson =
      resumeEnrollment.course.lessons.find((l) => !completedIds.has(l.id)) ??
      resumeEnrollment.course.lessons[0] ??
      null;

    if (resumeLesson) {
      const totalLessons = resumeEnrollment.course.lessons.length;
      const lessonNumber = resumeEnrollment.course.lessons.findIndex((l) => l.id === resumeLesson.id) + 1;
      const avgMinutes = 8; // rough estimate absent real per-lesson durations
      resume = {
        courseId: resumeEnrollment.courseId,
        courseTitle: resumeEnrollment.course.title,
        courseSlug: resumeEnrollment.course.slug,
        thumbnail: resumeEnrollment.course.thumbnail,
        lessonId: resumeLesson.id,
        lessonTitle: resumeLesson.title,
        lessonNumber,
        totalLessons,
        progress: resumeEnrollment.progress,
        minutesLeft: Math.max(0, (totalLessons - lessonNumber) * avgMinutes),
      };
    }
  }

  // Recommended courses — from the learner's enrolled categories, excluding
  // courses they're already in, falling back to featured courses
  const enrolledCourseIds = enrollments.map((e) => e.courseId);
  const categoryIds = [...new Set(enrollments.map((e) => e.course.category?.id).filter(Boolean))] as string[];

  let recommended = categoryIds.length > 0
    ? await prisma.course.findMany({
        where: {
          status: 'PUBLISHED',
          categoryId: { in: categoryIds },
          id: { notIn: enrolledCourseIds },
        },
        select: {
          id: true, title: true, slug: true, thumbnail: true, price: true, type: true, ratingAvg: true,
          category: { select: { name: true } },
        },
        take: 3,
      })
    : [];

  if (recommended.length < 3) {
    const featured = await prisma.course.findMany({
      where: { status: 'PUBLISHED', isFeatured: true, id: { notIn: [...enrolledCourseIds, ...recommended.map((c) => c.id)] } },
      select: {
        id: true, title: true, slug: true, thumbnail: true, price: true, type: true, ratingAvg: true,
        category: { select: { name: true } },
      },
      take: 3 - recommended.length,
    });
    recommended = [...recommended, ...featured];
  }

  // Per-enrollment lesson counters for the dashboard course list — and
  // flatten category/instructor back to strings, matching the shape the
  // pre-Phase-2 frontend Course type expects.
  const enrollmentsWithCounts = enrollments.map((e) => ({
    ...e,
    course: {
      ...e.course,
      category: e.course.category?.name ?? '',
      instructor: e.course.instructor?.name ?? '',
    },
    lessonNumber: Math.round((e.progress / 100) * e.course._count.lessons),
    totalLessons: e.course._count.lessons,
  }));

  return {
    totalEnrolled,
    completedCourses,
    averageProgress,
    quizPassRate,
    certificateCount: completedCourses,
    enrollments: enrollmentsWithCounts,
    recentQuizAttempts,
    resume,
    recommended,
  };
};
