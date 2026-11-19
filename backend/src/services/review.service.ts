import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { Prisma, ReviewEventKind, ReviewStatus } from '../generated/prisma';
import { getCourseAccess, assertCourseAccess, hasAccessStatus } from './courseAccess.service';

// ─── Rules (Phase 13) ─────────────────────────────────────────────────────────
// Learners never see moderation. A learner always sees their own latest text;
// everyone else sees only the published columns (rating, comment). An edit to a
// review that is already published (or hidden) waits in the pending columns
// until an admin publishes it, so the public version never changes under it.

export const COMMENT_MIN = 20;
export const COMMENT_MAX = 1000;
const UNDO_WINDOW_MS = 15_000; // the app offers 10 seconds; a little grace for the network

/** "Asha Perera" becomes "Asha P." Public lists never show a full surname. */
export const publicName = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? 'Learner';
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
};

const stripHtml = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+\n/g, '\n').trim();

const cleanInput = (data: { rating: unknown; comment: unknown }) => {
  const rating = data.rating;
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new AppError('Choose a star rating from 1 to 5.', 400, { code: 'invalid_rating' });
  }
  const comment = typeof data.comment === 'string' ? stripHtml(data.comment) : '';
  if (comment.length < COMMENT_MIN) {
    throw new AppError(`Your review needs at least ${COMMENT_MIN} characters.`, 400, { code: 'comment_too_short' });
  }
  if (comment.length > COMMENT_MAX) {
    throw new AppError(`Your review can be at most ${COMMENT_MAX} characters.`, 400, { code: 'comment_too_long' });
  }
  return { rating, comment };
};

// ─── Public: published reviews for a course, paginated ────────────────────────

export const getCourseReviews = async (
  courseId: string,
  page = 1,
  limit = 10,
  sort: 'recent' | 'highest' | 'lowest' = 'recent'
) => {
  const safeLimit = Math.min(50, Math.max(1, limit));
  const skip = (Math.max(1, page) - 1) * safeLimit;
  const orderBy =
    sort === 'highest' ? [{ rating: 'desc' as const }, { createdAt: 'desc' as const }] :
    sort === 'lowest' ? [{ rating: 'asc' as const }, { createdAt: 'desc' as const }] :
    [{ createdAt: 'desc' as const }];

  const [rows, total] = await Promise.all([
    prisma.review.findMany({
      where: { courseId, status: 'PUBLISHED' },
      select: {
        id: true, rating: true, comment: true, createdAt: true, userId: true,
        user: { select: { name: true, profileImage: true } },
      },
      orderBy,
      skip,
      take: safeLimit,
    }),
    prisma.review.count({ where: { courseId, status: 'PUBLISHED' } }),
  ]);

  // Public shape: first name and last initial only, and no email or moderation fields.
  const reviews = rows.map((r) => ({
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    createdAt: r.createdAt,
    userId: r.userId,
    user: { name: publicName(r.user.name), profileImage: r.user.profileImage },
  }));

  return { reviews, total, page, limit: safeLimit, totalPages: Math.ceil(total / safeLimit) };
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

// ─── Public: overall average across the whole catalogue (About page chip) ─────

export const getOverallRating = async () => {
  const agg = await prisma.review.aggregate({
    where: { status: 'PUBLISHED' },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return {
    average: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : null,
    count: agg._count.rating,
  };
};

// ─── Eligibility ──────────────────────────────────────────────────────────────

/** Active access AND at least one completed lesson. A refunded learner has no access. */
export const canWriteReview = async (userId: string, courseId: string): Promise<boolean> => {
  const access = await getCourseAccess(userId, courseId);
  if (!access) return false;
  const done = await prisma.lessonProgress.count({ where: { userId, courseId, completed: true } });
  return done > 0;
};

type OwnReview = {
  rating: number; comment: string | null;
  pendingRating: number | null; pendingComment: string | null; pendingAt: Date | null;
  declinedRating: number | null; declinedComment: string | null;
  status: ReviewStatus;
};

/**
 * What the learner sees as their review: an edit that is waiting, otherwise the version that
 * is on the course page (so it always matches the course rating, even after "Keep previous").
 * A hidden review has no public version, so the learner sees their latest text. A declined
 * edit is kept for admins in the history only.
 */
const latestText = (r: OwnReview) => {
  if (r.pendingAt && r.pendingRating != null) return { rating: r.pendingRating, comment: r.pendingComment ?? '' };
  if (r.status === 'HIDDEN' && r.declinedRating != null) return { rating: r.declinedRating, comment: r.declinedComment ?? '' };
  return { rating: r.rating, comment: r.comment ?? '' };
};

const snapshotOf = (r: Record<string, unknown>): Prisma.InputJsonValue => {
  const keys = ['status', 'rating', 'comment', 'pendingRating', 'pendingComment', 'pendingAt',
    'declinedRating', 'declinedComment', 'editedAt', 'moderatedById', 'moderatedAt'];
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = r[k] instanceof Date ? (r[k] as Date).toISOString() : r[k] ?? null;
  return out as Prisma.InputJsonValue;
};

/** For a learner's course list: which courses they have reviewed, and which they may review now. */
export const getReviewFlags = async (userId: string, courseIds: string[]) => {
  if (courseIds.length === 0) return (courseId: string) => ({ hasReview: false, canReview: false });
  const [reviews, doneRows] = await Promise.all([
    prisma.review.findMany({ where: { userId, courseId: { in: courseIds } }, select: { courseId: true } }),
    prisma.lessonProgress.groupBy({ by: ['courseId'], where: { userId, courseId: { in: courseIds }, completed: true }, _count: { _all: true } }),
  ]);
  const reviewed = new Set(reviews.map((r) => r.courseId));
  const started = new Set(doneRows.map((r) => r.courseId));
  return (courseId: string) => ({ hasReview: reviewed.has(courseId), canReview: !reviewed.has(courseId) && started.has(courseId) });
};

// ─── Learner: my review for a course (never includes moderation fields) ──────

export const getMyReview = async (userId: string, courseId: string) => {
  const [review, enrollment, completed, started] = await Promise.all([
    prisma.review.findUnique({ where: { userId_courseId: { userId, courseId } } }),
    prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } }, select: { paymentStatus: true } }),
    prisma.lessonProgress.count({ where: { userId, courseId, completed: true } }),
    prisma.lessonProgress.count({ where: { userId, courseId } }),
  ]);
  // none: never enrolled. ended: had access once (refunded or removed). active: can learn now.
  const access = !enrollment ? 'none' : hasAccessStatus(enrollment.paymentStatus) ? 'active' : 'ended';
  const canReview = !review && access === 'active' && completed > 0;
  if (!review) return { review: null, canReview, access, started: started > 0 };
  const text = latestText(review);
  return {
    review: { id: review.id, rating: text.rating, comment: text.comment, createdAt: review.createdAt, editedAt: review.editedAt },
    canReview: false,
    access,
    started: started > 0,
  };
};

// ─── Learner: submit a review ─────────────────────────────────────────────────

export const createReview = async (userId: string, courseId: string, data: { rating: unknown; comment: unknown }) => {
  const { rating, comment } = cleanInput(data);

  await assertCourseAccess(userId, courseId, 'You must be enrolled in this course to leave a review');
  if (!(await canWriteReview(userId, courseId))) {
    throw new AppError('Complete at least one lesson before you review this course.', 403, { code: 'not_eligible' });
  }

  const existing = await prisma.review.findUnique({ where: { userId_courseId: { userId, courseId } } });
  if (existing) throw new AppError('You have already reviewed this course.', 409, { code: 'already_reviewed' });

  const review = await prisma.review.create({
    data: {
      userId, courseId, rating, comment, status: 'PENDING',
      events: { create: { kind: 'SUBMITTED', actorId: userId } },
    },
  });
  return { id: review.id, rating, comment, createdAt: review.createdAt, editedAt: null };
};

// ─── Learner: edit my review ──────────────────────────────────────────────────

export const editMyReview = async (userId: string, reviewId: string, data: { rating: unknown; comment: unknown }) => {
  const { rating, comment } = cleanInput(data);
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  // Someone else's review is reported as missing, not forbidden.
  if (!review || review.userId !== userId) throw new AppError('Review not found', 404);
  const now = new Date();

  if (review.status === 'PENDING') {
    // Never published: just update the waiting review.
    const updated = await prisma.review.update({
      where: { id: reviewId },
      data: { rating, comment, editedAt: now, declinedRating: null, declinedComment: null, pendingRating: null, pendingComment: null, pendingAt: null,
        events: { create: { kind: 'EDITED', actorId: userId, snapshot: snapshotOf(review) } } },
    });
    return { id: updated.id, rating, comment, createdAt: updated.createdAt, editedAt: updated.editedAt };
  }

  // Published or hidden: the public columns do not move. An edit that puts the text
  // back exactly as it is publicly just withdraws the pending edit.
  const sameAsPublic = review.status === 'PUBLISHED' && rating === review.rating && comment === (review.comment ?? '');
  const updated = await prisma.review.update({
    where: { id: reviewId },
    data: sameAsPublic
      ? { pendingRating: null, pendingComment: null, pendingAt: null, declinedRating: null, declinedComment: null, editedAt: now,
          events: { create: { kind: 'EDITED', actorId: userId, snapshot: snapshotOf(review) } } }
      : { pendingRating: rating, pendingComment: comment, pendingAt: now, declinedRating: null, declinedComment: null, editedAt: now,
          events: { create: { kind: 'EDITED', actorId: userId, snapshot: snapshotOf(review) } } },
  });
  return { id: updated.id, rating, comment, createdAt: updated.createdAt, editedAt: updated.editedAt };
};

// ─── Learner: delete my review (gone for good; the course rating is recalculated)

export const deleteMyReview = async (userId: string, reviewId: string) => {
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review || review.userId !== userId) throw new AppError('Review not found', 404);
  await prisma.review.delete({ where: { id: reviewId } });
  await recomputeCourseRating(review.courseId);
};

// ─── Admin: list reviews, optionally filtered by status ───────────────────────

const REVIEW_STATUSES: ReviewStatus[] = ['PENDING', 'PUBLISHED', 'HIDDEN'];

/** The Pending tab holds new reviews and edits that are waiting. */
const waitingWhere: Prisma.ReviewWhereInput = { OR: [{ status: 'PENDING' }, { pendingAt: { not: null } }] };

export const getAdminReviews = async (status?: ReviewStatus, page = 1, limit = 25) => {
  if (status && !REVIEW_STATUSES.includes(status)) {
    throw new AppError(`Status must be one of: ${REVIEW_STATUSES.join(', ')}`, 400);
  }
  const where: Prisma.ReviewWhereInput | undefined =
    status === 'PENDING' ? waitingWhere : status ? { status } : undefined;

  const [rows, total, publishedAgg, pending, byStatus] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, profileImage: true } },
        course: { select: { id: true, title: true, slug: true } },
        moderatedBy: { select: { name: true } },
      },
      orderBy: status === 'PENDING' ? [{ pendingAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }] : { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.review.count({ where }),
    // Header summary: average and count of what learners can see (published only).
    prisma.review.aggregate({ where: { status: 'PUBLISHED' }, _avg: { rating: true }, _count: { rating: true } }),
    prisma.review.count({ where: waitingWhere }),
    // Tab badges: how many reviews each status holds, whatever tab is open.
    prisma.review.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);

  const counts = { ALL: 0, PENDING: 0, PUBLISHED: 0, HIDDEN: 0 };
  for (const row of byStatus) {
    counts[row.status] = row._count._all;
    counts.ALL += row._count._all;
  }
  // Edits wait inside Published or Hidden rows but also count as Pending.
  counts.PENDING = pending;

  const reviews = rows.map((r) => ({
    ...r,
    editWaiting: r.pendingAt != null,
  }));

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

// ─── Admin: one review with its history, for the compare drawer ──────────────

export const getAdminReviewDetail = async (reviewId: string) => {
  const review = await prisma.review.findUnique({
    where: { id: reviewId },
    include: {
      user: { select: { id: true, name: true, email: true, profileImage: true } },
      course: { select: { id: true, title: true, slug: true } },
      moderatedBy: { select: { name: true } },
      events: { orderBy: { createdAt: 'desc' }, take: 20, include: { actor: { select: { name: true } } } },
    },
  });
  if (!review) throw new AppError('Review not found', 404);
  const [enrollment, editCount] = await Promise.all([
    prisma.enrollment.findUnique({ where: { userId_courseId: { userId: review.userId, courseId: review.courseId } }, select: { progress: true } }),
    prisma.reviewEvent.count({ where: { reviewId, kind: 'EDITED' } }),
  ]);
  return {
    ...review,
    editWaiting: review.pendingAt != null,
    progress: enrollment?.progress ?? null,
    editCount,
    events: review.events.map((e) => ({ id: e.id, kind: e.kind, note: e.note, createdAt: e.createdAt, actorName: e.actor?.name ?? null })),
  };
};

// ─── Admin moderation ────────────────────────────────────────────────────────
// Every action writes a history row holding the review as it was, which is what
// Undo restores (within a few seconds, and only while nothing newer has happened).

type Decision = { kind: ReviewEventKind; data: Prisma.ReviewUncheckedUpdateInput };

const decide = async (reviewId: string, actorId: string, build: (r: NonNullable<Awaited<ReturnType<typeof loadReview>>>) => Decision, note?: string) => {
  const review = await loadReview(reviewId);
  const { kind, data } = build(review);
  const now = new Date();
  const [updated, event] = await prisma.$transaction([
    prisma.review.update({ where: { id: reviewId }, data: { ...data, moderatedById: actorId, moderatedAt: now } }),
    prisma.reviewEvent.create({ data: { reviewId, kind, actorId, note: note?.slice(0, 500) || null, snapshot: snapshotOf(review) } }),
  ]);
  await recomputeCourseRating(review.courseId);
  return { review: updated, eventId: event.id };
};

const loadReview = async (reviewId: string) => {
  const r = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!r) throw new AppError('Review not found', 404);
  return r;
};

const clearPending = { pendingRating: null, pendingComment: null, pendingAt: null } as const;

export const updateReviewStatus = async (reviewId: string, status: ReviewStatus, actorId: string, note?: string) => {
  if (!REVIEW_STATUSES.includes(status)) {
    throw new AppError(`Status must be one of: ${REVIEW_STATUSES.join(', ')}`, 400);
  }
  return decide(reviewId, actorId, (r) => {
    if (status === 'HIDDEN') {
      // Both versions leave the course page; the learner keeps their latest text.
      const declined = r.pendingAt ? { declinedRating: r.pendingRating, declinedComment: r.pendingComment } : {};
      return { kind: 'HIDDEN', data: { status, ...clearPending, ...declined } };
    }
    if (status === 'PUBLISHED') {
      return { kind: r.status === 'HIDDEN' ? 'RESTORED' : 'APPROVED', data: { status } };
    }
    return { kind: 'RESTORED', data: { status } };
  }, note);
};

export const publishEdit = async (reviewId: string, actorId: string) =>
  decide(reviewId, actorId, (r) => {
    if (!r.pendingAt || r.pendingRating == null) throw new AppError('This review has no edit waiting.', 409);
    return {
      kind: 'EDIT_PUBLISHED',
      data: { rating: r.pendingRating, comment: r.pendingComment, status: 'PUBLISHED', ...clearPending, declinedRating: null, declinedComment: null },
    };
  });

export const keepPrevious = async (reviewId: string, actorId: string) =>
  decide(reviewId, actorId, (r) => {
    if (!r.pendingAt) throw new AppError('This review has no edit waiting.', 409);
    return { kind: 'EDIT_DECLINED', data: { ...clearPending, declinedRating: r.pendingRating, declinedComment: r.pendingComment } };
  });

export const undoModeration = async (reviewId: string, eventId: string, actorId: string) => {
  const event = await prisma.reviewEvent.findUnique({ where: { id: eventId } });
  if (!event || event.reviewId !== reviewId || !event.snapshot) throw new AppError('Nothing to undo.', 404);
  const newest = await prisma.reviewEvent.findFirst({ where: { reviewId }, orderBy: { createdAt: 'desc' } });
  if (!newest || newest.id !== eventId || Date.now() - event.createdAt.getTime() > UNDO_WINDOW_MS) {
    throw new AppError('This can no longer be undone.', 409, { code: 'undo_expired' });
  }
  const s = event.snapshot as Record<string, unknown>;
  const date = (v: unknown) => (typeof v === 'string' ? new Date(v) : null);
  const review = await loadReview(reviewId);
  const [updated] = await prisma.$transaction([
    prisma.review.update({
      where: { id: reviewId },
      data: {
        status: s.status as ReviewStatus,
        rating: s.rating as number,
        comment: (s.comment as string | null) ?? null,
        pendingRating: (s.pendingRating as number | null) ?? null,
        pendingComment: (s.pendingComment as string | null) ?? null,
        pendingAt: date(s.pendingAt),
        declinedRating: (s.declinedRating as number | null) ?? null,
        declinedComment: (s.declinedComment as string | null) ?? null,
        editedAt: date(s.editedAt),
        moderatedById: (s.moderatedById as string | null) ?? null,
        moderatedAt: date(s.moderatedAt),
      },
    }),
    prisma.reviewEvent.create({ data: { reviewId, kind: 'UNDO', actorId, snapshot: snapshotOf(review) } }),
  ]);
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
