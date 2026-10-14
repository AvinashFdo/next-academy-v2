import prisma from '../utils/prisma';
import { toNumber } from '../utils/money';
import { getRevenueBetween } from './finance.service';
import { ACCESS_FILTER, ACCESS_STATUSES } from './courseAccess.service';

const DAY_MS = 24 * 60 * 60 * 1000;

export const getAdminDashboard = async () => {
  const now = new Date();
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY_MS);
  const chartStart = new Date(now.getTime() - 12 * 7 * DAY_MS);

  const [
    revenueThisMonth, revenueLastMonth,
    paidThisMonth, freeThisMonth,
    lessonActors, quizActors,
    publishedCourses, draftCourses,
    pendingReviews, coursesWithoutThumbnail,
    chartEnrollments, topCoursesRaw, recentRaw,
  ] = await Promise.all([
    // Net of refunds, counted by paid date (see finance.service).
    getRevenueBetween(startOfThisMonth),
    getRevenueBetween(startOfLastMonth, startOfThisMonth),
    prisma.enrollment.count({ where: { paymentStatus: 'PAID', enrolledAt: { gte: startOfThisMonth } } }),
    prisma.enrollment.count({ where: { paymentStatus: { in: ACCESS_STATUSES.filter((s) => s !== 'PAID') }, enrolledAt: { gte: startOfThisMonth } } }),
    prisma.lessonProgress.findMany({
      where: { updatedAt: { gte: thirtyDaysAgo } },
      distinct: ['userId'],
      select: { userId: true },
    }),
    prisma.quizAttempt.findMany({
      where: { startedAt: { gte: thirtyDaysAgo } },
      distinct: ['userId'],
      select: { userId: true },
    }),
    prisma.course.count({ where: { status: 'PUBLISHED' } }),
    prisma.course.count({ where: { status: 'DRAFT' } }),
    prisma.review.count({ where: { status: 'PENDING' } }),
    prisma.course.count({ where: { thumbnail: null } }),
    prisma.enrollment.findMany({
      where: { ...ACCESS_FILTER, enrolledAt: { gte: chartStart } },
      select: { enrolledAt: true, paymentStatus: true },
    }),
    prisma.course.findMany({
      take: 5,
      orderBy: [{ enrollments: { _count: 'desc' } }, { createdAt: 'desc' }],
      select: {
        id: true, title: true, thumbnail: true, ratingAvg: true, ratingCount: true,
        _count: { select: { enrollments: { where: ACCESS_FILTER } } },
        enrollments: { where: ACCESS_FILTER, select: { progress: true } },
        transactions: { where: { status: 'COMPLETED' }, select: { amount: true, amountRefunded: true } },
      },
    }),
    prisma.enrollment.findMany({
      take: 8,
      orderBy: { enrolledAt: 'desc' },
      select: {
        id: true, paymentStatus: true, enrolledAt: true,
        user: { select: { id: true, name: true, email: true, profileImage: true } },
        course: { select: { id: true, title: true } },
      },
    }),
  ]);

  const revenueNow = revenueThisMonth.net;
  const revenuePrev = revenueLastMonth.net;
  const activeLearners = new Set([
    ...lessonActors.map((a) => a.userId),
    ...quizActors.map((a) => a.userId),
  ]).size;

  const weeklyEnrollments = Array.from({ length: 12 }, (_, i) => {
    const weekStart = new Date(chartStart.getTime() + i * 7 * DAY_MS);
    const weekEnd = new Date(weekStart.getTime() + 7 * DAY_MS);
    const inWeek = chartEnrollments.filter((e) => e.enrolledAt >= weekStart && e.enrolledAt < weekEnd);
    const paid = inWeek.filter((e) => e.paymentStatus === 'PAID').length;
    return { weekStart: weekStart.toISOString(), paid, free: inWeek.length - paid };
  });

  return {
    kpis: {
      revenueThisMonth: revenueNow,
      revenueLastMonth: revenuePrev,
      // null when there is no previous-month revenue to compare against
      revenueDeltaPercent: revenuePrev > 0 ? Math.round(((revenueNow - revenuePrev) / revenuePrev) * 100) : null,
      newEnrollments: { total: paidThisMonth + freeThisMonth, paid: paidThisMonth, free: freeThisMonth },
      activeLearners30d: activeLearners,
      publishedCourses,
      draftCourses,
    },
    weeklyEnrollments,
    needsAttention: { draftCourses, pendingReviews, coursesWithoutThumbnail },
    topCourses: topCoursesRaw.map((c) => ({
      id: c.id,
      title: c.title,
      thumbnail: c.thumbnail,
      enrolled: c._count.enrollments,
      revenue: c.transactions.reduce((sum, t) => sum + toNumber(t.amount) - toNumber(t.amountRefunded), 0),
      ratingAvg: c.ratingAvg,
      ratingCount: c.ratingCount,
      completionRate: c.enrollments.length
        ? Math.round((c.enrollments.filter((e) => e.progress >= 100).length / c.enrollments.length) * 100)
        : 0,
    })),
    recentEnrollments: recentRaw.map((e) => ({
      id: e.id,
      paymentStatus: e.paymentStatus,
      enrolledAt: e.enrolledAt,
      user: e.user,
      course: e.course,
    })),
  };
};
