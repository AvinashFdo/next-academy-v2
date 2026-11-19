import prisma from '../utils/prisma';
import { toNumber } from '../utils/money';
import { getRevenueBetween } from './finance.service';
import { ACCESS_FILTER, ACCESS_STATUSES } from './courseAccess.service';
import { reviewWaitingWhere } from './adminAttention.service';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface DashboardRange {
  /** Start of the first day (UTC). */
  from: Date;
  /** Start of the day AFTER the last day (UTC), so the range is [from, to). */
  to: Date;
}

/** The default range: the last 30 days up to and including today (UTC). */
export const defaultDashboardRange = (now = new Date()): DashboardRange => {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { from: new Date(today.getTime() - 29 * DAY_MS), to: new Date(today.getTime() + DAY_MS) };
};

const ATTENTION_ITEMS_PER_KIND = 3;

export const getAdminDashboard = async (range: DashboardRange = defaultDashboardRange()) => {
  const { from, to } = range;
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY_MS));
  // The comparison period is the same length, immediately before.
  const prevFrom = new Date(from.getTime() - days * DAY_MS);
  const inRange = { gte: from, lt: to };

  // One bar per day for ranges up to 45 days, otherwise one per week.
  const bucketDays = days <= 45 ? 1 : 7;
  const bucketCount = Math.ceil(days / bucketDays);

  const [
    revenue, revenuePrev,
    paidInRange, freeInRange,
    lessonActors, quizActors,
    publishedCourses, draftCourses,
    pendingReviews, coursesWithoutThumbnail,
    transactionsNeedingReview, certificatesNeedingAttention,
    chartEnrollments, topGroups, recentRaw,
    draftItems, reviewItems, thumbnailItems, transactionItems, certificateItems,
  ] = await Promise.all([
    // Net of refunds, counted by paid date (see finance.service).
    getRevenueBetween(from, to),
    getRevenueBetween(prevFrom, from),
    prisma.enrollment.count({ where: { paymentStatus: 'PAID', enrolledAt: inRange } }),
    prisma.enrollment.count({ where: { paymentStatus: { in: ACCESS_STATUSES.filter((s) => s !== 'PAID') }, enrolledAt: inRange } }),
    prisma.lessonProgress.findMany({ where: { updatedAt: inRange }, distinct: ['userId'], select: { userId: true } }),
    prisma.quizAttempt.findMany({ where: { startedAt: inRange }, distinct: ['userId'], select: { userId: true } }),
    prisma.course.count({ where: { status: 'PUBLISHED' } }),
    prisma.course.count({ where: { status: 'DRAFT' } }),
    prisma.review.count({ where: reviewWaitingWhere }),
    prisma.course.count({ where: { thumbnail: null } }),
    prisma.transaction.count({ where: { reviewReason: { not: null }, reviewedAt: null } }),
    prisma.certificate.count({ where: { renderError: { not: null }, revokedAt: null } }),
    prisma.enrollment.findMany({
      where: { ...ACCESS_FILTER, enrolledAt: inRange },
      select: { enrolledAt: true, paymentStatus: true },
    }),
    prisma.enrollment.groupBy({
      by: ['courseId'],
      where: { ...ACCESS_FILTER, enrolledAt: inRange },
      _count: { _all: true },
      orderBy: { _count: { courseId: 'desc' } },
      take: 5,
    }),
    prisma.enrollment.findMany({
      where: { enrolledAt: inRange },
      take: 8,
      orderBy: { enrolledAt: 'desc' },
      select: {
        id: true, paymentStatus: true, enrolledAt: true,
        user: { select: { id: true, name: true, email: true, profileImage: true } },
        course: { select: { id: true, title: true } },
      },
    }),
    // The specific items behind the "needs attention" counts, newest first.
    prisma.course.findMany({ where: { status: 'DRAFT' }, orderBy: { updatedAt: 'desc' }, take: ATTENTION_ITEMS_PER_KIND, select: { id: true, title: true } }),
    prisma.review.findMany({
      where: reviewWaitingWhere, orderBy: { createdAt: 'desc' }, take: ATTENTION_ITEMS_PER_KIND,
      select: { id: true, rating: true, user: { select: { name: true } }, course: { select: { title: true } } },
    }),
    prisma.course.findMany({ where: { thumbnail: null }, orderBy: { updatedAt: 'desc' }, take: ATTENTION_ITEMS_PER_KIND, select: { id: true, title: true } }),
    prisma.transaction.findMany({
      where: { reviewReason: { not: null }, reviewedAt: null }, orderBy: { createdAt: 'desc' }, take: ATTENTION_ITEMS_PER_KIND,
      select: { orderRef: true, reviewReason: true, user: { select: { name: true } }, course: { select: { title: true } } },
    }),
    prisma.certificate.findMany({
      where: { renderError: { not: null }, revokedAt: null }, orderBy: { renderAttentionAt: 'desc' }, take: ATTENTION_ITEMS_PER_KIND,
      select: { certificateNumber: true, recipientName: true, courseTitleSnapshot: true },
    }),
  ]);

  const topCourseIds = topGroups.map((g) => g.courseId);
  const [topCoursesRaw, topRevenue] = await Promise.all([
    prisma.course.findMany({
      where: { id: { in: topCourseIds } },
      select: {
        id: true, title: true, thumbnail: true, ratingAvg: true, ratingCount: true,
        enrollments: { where: ACCESS_FILTER, select: { progress: true } },
      },
    }),
    prisma.transaction.groupBy({
      by: ['courseId'],
      where: { courseId: { in: topCourseIds }, status: { in: ['COMPLETED', 'REFUNDED'] }, paidAt: inRange },
      _sum: { amount: true, amountRefunded: true },
    }),
  ]);

  const revenueNow = revenue.net;
  const revenueBefore = revenuePrev.net;
  const activeLearners = new Set([
    ...lessonActors.map((a) => a.userId),
    ...quizActors.map((a) => a.userId),
  ]).size;

  const points = Array.from({ length: bucketCount }, (_, i) => {
    const start = new Date(from.getTime() + i * bucketDays * DAY_MS);
    const end = new Date(start.getTime() + bucketDays * DAY_MS);
    const inBucket = chartEnrollments.filter((e) => e.enrolledAt >= start && e.enrolledAt < end);
    const paid = inBucket.filter((e) => e.paymentStatus === 'PAID').length;
    return { start: start.toISOString(), paid, free: inBucket.length - paid };
  });

  const enrolledByCourse = new Map(topGroups.map((g) => [g.courseId, g._count._all]));
  const revenueByCourse = new Map(topRevenue.map((r) => [r.courseId, toNumber(r._sum.amount) - toNumber(r._sum.amountRefunded)]));

  return {
    range: { from: from.toISOString(), to: new Date(to.getTime() - 1).toISOString(), days },
    kpis: {
      revenue: revenueNow,
      revenuePrevious: revenueBefore,
      // null when there is no revenue in the previous period to compare against
      revenueDeltaPercent: revenueBefore > 0 ? Math.round(((revenueNow - revenueBefore) / revenueBefore) * 100) : null,
      newEnrollments: { total: paidInRange + freeInRange, paid: paidInRange, free: freeInRange },
      activeLearners,
      publishedCourses,
      draftCourses,
    },
    chart: { granularity: bucketDays === 1 ? 'day' : 'week', points },
    // The counts are current (not limited to the range): they are things waiting for someone.
    needsAttention: {
      counts: { draftCourses, pendingReviews, coursesWithoutThumbnail, transactionsNeedingReview, certificatesNeedingAttention },
      items: {
        draftCourses: draftItems,
        pendingReviews: reviewItems.map((r) => ({ id: r.id, rating: r.rating, learner: r.user.name, course: r.course.title })),
        coursesWithoutThumbnail: thumbnailItems,
        transactions: transactionItems.map((t) => ({ orderRef: t.orderRef, reason: t.reviewReason, learner: t.user.name, course: t.course.title })),
        certificates: certificateItems.map((c) => ({ certificateNumber: c.certificateNumber, learner: c.recipientName, course: c.courseTitleSnapshot })),
      },
    },
    topCourses: topCourseIds.flatMap((id) => {
      const c = topCoursesRaw.find((x) => x.id === id);
      if (!c) return [];
      return [{
        id: c.id,
        title: c.title,
        thumbnail: c.thumbnail,
        enrolled: enrolledByCourse.get(id) ?? 0,
        revenue: revenueByCourse.get(id) ?? 0,
        ratingAvg: c.ratingAvg,
        ratingCount: c.ratingCount,
        completionRate: c.enrollments.length
          ? Math.round((c.enrollments.filter((e) => e.progress >= 100).length / c.enrollments.length) * 100)
          : 0,
      }];
    }),
    recentEnrollments: recentRaw.map((e) => ({
      id: e.id,
      paymentStatus: e.paymentStatus,
      enrolledAt: e.enrolledAt,
      user: e.user,
      course: e.course,
    })),
  };
};
