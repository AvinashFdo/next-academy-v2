import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { ReviewStatus } from '../generated/prisma';

// ─── Public: published reviews for a course, paginated ────────────────────────

export const getCourseReviews = async (courseId: string, page = 1, limit = 10) => {
  const skip = (page - 1) * limit;

  const [reviews, total] = await Promise.all([
    prisma.review.findMany({
      where: { courseId, status: 'PUBLISHED' },
      include: { user: { select: { id: true, name: true, profileImage: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.review.count({ where: { courseId, status: 'PUBLISHED' } }),
  ]);

  return { reviews, total, page, limit, totalPages: Math.ceil(total / limit) };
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

export const getAdminReviews = async (status?: ReviewStatus) => {
  return prisma.review.findMany({
    where: status ? { status } : undefined,
    include: {
      user: { select: { id: true, name: true, email: true } },
      course: { select: { id: true, title: true, slug: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
};

// ─── Admin: change status — recomputes the course's cached rating ────────────

export const updateReviewStatus = async (reviewId: string, status: ReviewStatus) => {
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
