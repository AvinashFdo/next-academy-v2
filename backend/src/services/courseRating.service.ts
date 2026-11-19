import prisma from '../utils/prisma';
import { Prisma } from '../generated/prisma';

// The one place a course's cached ratingAvg and ratingCount are calculated. Call it after
// anything that adds, removes or changes a PUBLISHED review: moderation, a learner deleting
// their review, a user being removed, scripts that delete reviews. `npm run ratings:recompute`
// uses `calculateRating` to repair every course.

type Db = Pick<typeof prisma, 'review' | 'course'> | Prisma.TransactionClient;

export interface RatingValues { ratingAvg: number; ratingCount: number }

/** Average to one decimal place and the count, from the course's PUBLISHED reviews only. */
export const calculateRating = async (courseId: string, db: Db = prisma): Promise<RatingValues> => {
  const agg = await db.review.aggregate({
    where: { courseId, status: 'PUBLISHED' },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return {
    ratingAvg: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : 0,
    ratingCount: agg._count.rating,
  };
};

export const recomputeCourseRating = async (courseId: string, db: Db = prisma): Promise<RatingValues> => {
  const values = await calculateRating(courseId, db);
  await db.course.update({ where: { id: courseId }, data: values });
  return values;
};

export const recomputeCourseRatings = async (courseIds: Iterable<string>, db: Db = prisma) => {
  for (const id of new Set(courseIds)) await recomputeCourseRating(id, db);
};

/** The courses that have at least one review by a matching user, for use before a delete. */
export const courseIdsReviewedBy = async (where: Prisma.UserWhereInput): Promise<string[]> => {
  const rows = await prisma.review.findMany({ where: { user: where }, select: { courseId: true }, distinct: ['courseId'] });
  return rows.map((r) => r.courseId);
};

/**
 * Deletes users (their reviews go with them through the cascade) and then recalculates the
 * rating of every course they had reviewed, so no course keeps a rating that no longer
 * exists. Use this instead of prisma.user.delete / deleteMany.
 */
export const deleteUsersAndRecompute = async (where: Prisma.UserWhereInput) => {
  const courseIds = await courseIdsReviewedBy(where);
  const { count } = await prisma.user.deleteMany({ where });
  await recomputeCourseRatings(courseIds);
  return { count, coursesRecomputed: courseIds.length };
};

/** Every course, with the stored values next to the values its published reviews give. */
export const compareAllRatings = async () => {
  const courses = await prisma.course.findMany({ select: { id: true, title: true, slug: true, ratingAvg: true, ratingCount: true }, orderBy: { title: 'asc' } });
  const rows = [];
  for (const c of courses) {
    const next = await calculateRating(c.id);
    rows.push({
      id: c.id, title: c.title, slug: c.slug,
      before: { ratingAvg: c.ratingAvg, ratingCount: c.ratingCount },
      after: next,
      changed: c.ratingAvg !== next.ratingAvg || c.ratingCount !== next.ratingCount,
    });
  }
  return rows;
};
