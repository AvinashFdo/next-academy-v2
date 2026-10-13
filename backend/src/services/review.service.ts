import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { ReviewStatus } from '../generated/prisma';

// ─── Public: published reviews for a course, paginated ────────────────────────

export const getCourseReviews = async (
  courseId: string,
  page = 1,
  limit = 10,
  sort: 'recent' | 'highest' | 'lowest' = 'recent'
) => {
  const skip = (page - 1) * limit;
  const orderBy =
    sort === 'highest' ? { rating: 'desc' as const } :
    sort === 'lowest' ? { rating: 'asc' as const } :
    { createdAt: 'desc' as const };

  const [reviews, total] = await Promise.all([
    prisma.review.findMany({
      where: { courseId, status: 'PUBLISHED' },
      include: { user: { select: { id: true, name: true, profileImage: true } } },
      orderBy,
      skip,
      take: limit,
    }),
    prisma.review.count({ where: { courseId, status: 'PUBLISHED' } }),
  ]);

  return { reviews, total, page, limit, totalPages: Math.ceil(total / limit) };
};

// ─── Public: 5→1 star breakdown for a course's published reviews ──────────────

export const getCourseReviewBreakdown = async (courseId: string) => {
  const grouped = await prisma.review.groupBy({
    by: ['rating'],
    where: { courseId, status: 'PUBLISHED' },
    _count: { rating: true },
  });

  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  grouped.forEach((g) => { counts[g.rating] = g._count.rating; });
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return [5, 4, 3, 2, 1].map((n) => ({
    n,
    count: counts[n],
    percent: total > 0 ? Math.round((counts[n] / total) * 100) : 0,
  }));
};

// ─── Learner: submit a review (must be enrolled, one per course) ──────────────

export const createReview = async (
  userId: string,
  courseId: string,
  data: { rating: number; comment?: string }
) => {
  if (data.rating < 1 || data.rating > 5) {
    throw new AppError('Rating must be between 1 and 5', 400);
  }

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });
  if (!enrollment) {
    throw new AppError('You must be enrolled in this course to leave a review', 403);
  }

  const existing = await prisma.review.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });
  if (existing) {
    throw new AppError('You have already reviewed this course', 409);
  }

  return prisma.review.create({
    data: { userId, courseId, rating: data.rating, comment: data.comment, status: 'PENDING' },
  });
};

// ─── Admin: list reviews, optionally filtered by status ───────────────────────

const REVIEW_STATUSES: ReviewStatus[] = ['PENDING', 'PUBLISHED', 'HIDDEN'];

export const getAdminReviews = async (status?: ReviewStatus, page = 1, limit = 25) => {
  if (status && !REVIEW_STATUSES.includes(status)) {
    throw new AppError(`Status must be one of: ${REVIEW_STATUSES.join(', ')}`, 400);
  }
  const where = status ? { status } : undefined;

  const [reviews, total, publishedAgg, pending, byStatus] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, profileImage: true } },
        course: { select: { id: true, title: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.review.count({ where }),
    // Header summary: average and count of what learners can see (published only).
    prisma.review.aggregate({ where: { status: 'PUBLISHED' }, _avg: { rating: true }, _count: { rating: true } }),
    prisma.review.count({ where: { status: 'PENDING' } }),
    // Tab badges: how many reviews each status holds, whatever tab is open.
    prisma.review.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);

  const counts = { ALL: 0, PENDING: 0, PUBLISHED: 0, HIDDEN: 0 };
  for (const row of byStatus) {
    counts[row.status] = row._count._all;
    counts.ALL += row._count._all;
  }

  return {
    reviews,
    total,
    page,
    limit,
    summary: {
      ratingAvg: publishedAgg._avg.rating ? Math.round(publishedAgg._avg.rating * 10) / 10 : 0,
      published: publishedAgg._count.rating,
      pending,
      counts,
    },
  };
};

// ─── Admin: change status — recomputes the course's cached rating ────────────

export const updateReviewStatus = async (reviewId: string, status: ReviewStatus) => {
  if (!REVIEW_STATUSES.includes(status)) {
    throw new AppError(`Status must be one of: ${REVIEW_STATUSES.join(', ')}`, 400);
  }
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review) throw new AppError('Review not found', 404);

  const updated = await prisma.review.update({ where: { id: reviewId }, data: { status } });

  await recomputeCourseRating(review.courseId);

  return updated;
};

// ─── Recompute a course's cached ratingAvg / ratingCount from PUBLISHED reviews

export const recomputeCourseRating = async (courseId: string) => {
  const agg = await prisma.review.aggregate({
    where: { courseId, status: 'PUBLISHED' },
    _avg: { rating: true },
    _count: { rating: true },
  });

  await prisma.course.update({
    where: { id: courseId },
    data: {
      ratingAvg: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : 0,
      ratingCount: agg._count.rating,
    },
  });
};
