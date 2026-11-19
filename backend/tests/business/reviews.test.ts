import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, enrol, prisma, type TestUser } from '../helpers/db';

afterAll(cleanupThisFile);

let admin: TestUser;
let course: Awaited<ReturnType<typeof createCourse>>;
let lessonId: string;

beforeAll(async () => {
  admin = await createUser({ role: 'ADMIN' });
  course = await createCourse();
  lessonId = (await addLessons(course.id, 2)).lessons[0].id;
});

const COMMENT = 'A really clear course, the examples were useful and well paced.';

/** A learner with access and one completed lesson. */
const eligible = async (name = 'Priya Raman') => {
  const user = await createUser({ name });
  await enrol(user.id, course.id, 'PAID');
  await prisma.lessonProgress.create({ data: { userId: user.id, lessonId, courseId: course.id, completed: true, completedAt: new Date() } });
  return user;
};

const write = (user: TestUser, body: object) => request(app).post(`/api/courses/${course.id}/reviews`).set(bearer(user)).send(body);
const edit = (user: TestUser, id: string, body: object) => request(app).patch(`/api/reviews/${id}`).set(bearer(user)).send(body);
const mine = async (user: TestUser) => (await request(app).get(`/api/courses/${course.id}/reviews/mine`).set(bearer(user))).body;
const status = (id: string, to: string) => request(app).post(`/api/reviews/admin/${id}/status`).set(bearer(admin)).send({ status: to });
const publish = (id: string) => request(app).post(`/api/reviews/admin/${id}/edit/publish`).set(bearer(admin)).send({});
const keep = (id: string) => request(app).post(`/api/reviews/admin/${id}/edit/keep`).set(bearer(admin)).send({});
const publicList = async () => (await request(app).get(`/api/courses/${course.id}/reviews`)).body;
const courseRating = async () => prisma.course.findUniqueOrThrow({ where: { id: course.id }, select: { ratingAvg: true, ratingCount: true } });
const publishedRows = () => prisma.review.findMany({ where: { courseId: course.id, status: 'PUBLISHED' } });

/** Expected cached rating, worked out from the published rows themselves. */
const expectRatingMatchesPublished = async () => {
  const rows = await publishedRows();
  const avg = rows.length ? Math.round((rows.reduce((s, r) => s + r.rating, 0) / rows.length) * 10) / 10 : 0;
  expect(await courseRating()).toEqual({ ratingAvg: avg, ratingCount: rows.length });
};

describe('who may write a review', () => {
  it('needs access to the course: not enrolled and refunded learners are refused', async () => {
    const stranger = await createUser();
    expect((await write(stranger, { rating: 5, comment: COMMENT })).status).toBe(403);

    const refunded = await createUser();
    await enrol(refunded.id, course.id, 'REFUNDED');
    await prisma.lessonProgress.create({ data: { userId: refunded.id, lessonId, courseId: course.id, completed: true, completedAt: new Date() } });
    const res = await write(refunded, { rating: 5, comment: COMMENT });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('COURSE_ACCESS_REFUNDED');
  });

  it('needs at least one completed lesson', async () => {
    const early = await createUser();
    await enrol(early.id, course.id, 'FREE');
    const res = await write(early, { rating: 5, comment: COMMENT });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('not_eligible');
    expect((await mine(early)).canReview).toBe(false);
  });

  it('an eligible learner may, once', async () => {
    const learner = await eligible();
    expect((await mine(learner)).canReview).toBe(true);
    expect((await write(learner, { rating: 4, comment: COMMENT })).status).toBe(201);
    const again = await write(learner, { rating: 5, comment: COMMENT });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('already_reviewed');
    expect((await mine(learner)).canReview).toBe(false);
  });

  it('only learners: staff and guests cannot', async () => {
    expect((await write(admin, { rating: 5, comment: COMMENT })).status).toBe(403);
    expect((await request(app).post(`/api/courses/${course.id}/reviews`).send({ rating: 5, comment: COMMENT })).status).toBe(401);
  });
});

describe('what a review may contain', () => {
  it.each([
    [{ rating: 0, comment: COMMENT }, 'a rating of 0'],
    [{ rating: 6, comment: COMMENT }, 'a rating of 6'],
    [{ rating: 2.5, comment: COMMENT }, 'a half star'],
    [{ rating: '5', comment: COMMENT }, 'a rating sent as text'],
    [{ comment: COMMENT }, 'no rating'],
    [{ rating: 5, comment: 'too short' }, 'a comment under 20 characters'],
    [{ rating: 5, comment: 'x'.repeat(1001) }, 'a comment over 1000 characters'],
    [{ rating: 5 }, 'no comment'],
    [{ rating: 5, comment: 12345678901234567890 }, 'a comment that is a number'],
  ])('refuses %j (%s)', async (body, _why) => {
    const learner = await eligible();
    const res = await write(learner, body);
    expect(res.status).toBe(400);
    expect(await prisma.review.count({ where: { userId: learner.id } })).toBe(0);
  });

  it('accepts the limits exactly (20 and 1000 characters, ratings 1 and 5)', async () => {
    const low = await eligible();
    expect((await write(low, { rating: 1, comment: 'x'.repeat(20) })).status).toBe(201);
    const high = await eligible();
    expect((await write(high, { rating: 5, comment: 'y'.repeat(1000) })).status).toBe(201);
  });

  it('strips markup from the comment', async () => {
    const learner = await eligible();
    const res = await write(learner, { rating: 5, comment: 'Great <script>alert(1)</script><b>course</b> with lots of detail and care.' });
    expect(res.status).toBe(201);
    const row = await prisma.review.findFirstOrThrow({ where: { userId: learner.id } });
    expect(row.comment).not.toMatch(/[<>]/);
    expect(row.comment).toContain('course');
  });
});

describe('moderation: nothing is public until an admin approves it', () => {
  it('a new review waits, is invisible to the public, and does not move the course rating', async () => {
    const learner = await eligible();
    const before = await courseRating();
    const id = (await write(learner, { rating: 5, comment: COMMENT })).body.review?.id ?? (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;
    expect((await prisma.review.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING');
    expect(JSON.stringify(await publicList())).not.toContain(id);
    expect(await courseRating()).toEqual(before);
  });

  it('approve publishes it and recalculates the rating; hide removes it and recalculates; restore brings it back', async () => {
    const learner = await eligible();
    await write(learner, { rating: 5, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;

    expect((await status(id, 'PUBLISHED')).status).toBe(200);
    expect(JSON.stringify(await publicList())).toContain(id);
    await expectRatingMatchesPublished();

    expect((await status(id, 'HIDDEN')).status).toBe(200);
    expect(JSON.stringify(await publicList())).not.toContain(id);
    await expectRatingMatchesPublished();

    expect((await status(id, 'PUBLISHED')).status).toBe(200);
    expect(JSON.stringify(await publicList())).toContain(id);
    await expectRatingMatchesPublished();
  });

  it('the public sees first name and last initial only, never an email or moderation fields', async () => {
    const learner = await eligible('Priya Raman');
    await write(learner, { rating: 4, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;
    await status(id, 'PUBLISHED');
    const entry = (await publicList()).reviews.find((r: { id: string }) => r.id === id);
    expect(entry.user.name).toBe('Priya R.');
    const text = JSON.stringify(entry);
    expect(text).not.toContain(learner.email);
    expect(text).not.toMatch(/pending|declined|moderat/i);
  });

  it('only admins moderate', async () => {
    const learner = await eligible();
    await write(learner, { rating: 5, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;
    const finance = await createUser({ role: 'FINANCE' });
    for (const who of [learner, finance]) {
      expect((await request(app).post(`/api/reviews/admin/${id}/status`).set(bearer(who)).send({ status: 'PUBLISHED' })).status).toBe(403);
    }
    expect((await prisma.review.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING');
    expect((await status(id, 'NONSENSE')).status).toBe(400);
  });

  it('the star breakdown counts only published reviews', async () => {
    const res = (await request(app).get(`/api/courses/${course.id}/reviews/breakdown`)).body;
    const breakdown = (res.breakdown ?? res) as { n: number; count: number }[];
    const published = await publishedRows();
    for (const bar of breakdown) expect(bar.count).toBe(published.filter((r) => r.rating === bar.n).length);
  });
});

describe('editing a published review', () => {
  const publishedReview = async () => {
    const learner = await eligible();
    await write(learner, { rating: 4, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;
    await status(id, 'PUBLISHED');
    return { learner, id };
  };
  const EDITED = 'On reflection the later modules moved too quickly for me.';

  it('leaves the public version alone and waits for an admin; the learner sees their edit', async () => {
    const { learner, id } = await publishedReview();
    expect((await edit(learner, id, { rating: 2, comment: EDITED })).status).toBe(200);
    const row = await prisma.review.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ rating: 4, comment: COMMENT, status: 'PUBLISHED', pendingRating: 2, pendingComment: EDITED });
    expect(JSON.stringify(await publicList())).toContain(COMMENT.slice(0, 20));
    expect(JSON.stringify(await publicList())).not.toContain(EDITED.slice(0, 20));
    expect((await mine(learner)).review).toMatchObject({ rating: 2, comment: EDITED });
    await expectRatingMatchesPublished();
  });

  it('Publish edit makes it public and recalculates the rating', async () => {
    const { learner, id } = await publishedReview();
    await edit(learner, id, { rating: 2, comment: EDITED });
    expect((await publish(id)).status).toBe(200);
    expect(await prisma.review.findUniqueOrThrow({ where: { id } })).toMatchObject({ rating: 2, comment: EDITED, pendingAt: null });
    await expectRatingMatchesPublished();
  });

  it('Keep previous leaves the public version, and the learner then sees the published text (matching the course rating)', async () => {
    const { learner, id } = await publishedReview();
    await edit(learner, id, { rating: 2, comment: EDITED });
    expect((await keep(id)).status).toBe(200);
    const row = await prisma.review.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ rating: 4, comment: COMMENT, pendingAt: null });
    expect(row.declinedComment).toBe(EDITED); // kept for the admin history only
    expect((await mine(learner)).review).toMatchObject({ rating: 4, comment: COMMENT });
    await expectRatingMatchesPublished();
  });

  it('putting the public text back withdraws the waiting edit', async () => {
    const { learner, id } = await publishedReview();
    await edit(learner, id, { rating: 2, comment: EDITED });
    await edit(learner, id, { rating: 4, comment: COMMENT });
    expect((await prisma.review.findUniqueOrThrow({ where: { id } })).pendingAt).toBeNull();
  });

  it('an edit to a hidden review stays hidden; the learner sees their latest text', async () => {
    const { learner, id } = await publishedReview();
    await status(id, 'HIDDEN');
    await edit(learner, id, { rating: 1, comment: EDITED });
    expect((await prisma.review.findUniqueOrThrow({ where: { id } })).status).toBe('HIDDEN');
    expect(JSON.stringify(await publicList())).not.toContain(id);
    expect((await mine(learner)).review).toMatchObject({ rating: 1, comment: EDITED });
  });

  it('hiding a review with an edit waiting hides both versions', async () => {
    const { learner, id } = await publishedReview();
    await edit(learner, id, { rating: 2, comment: EDITED });
    await status(id, 'HIDDEN');
    expect(JSON.stringify(await publicList())).not.toContain(id);
    expect((await prisma.review.findUniqueOrThrow({ where: { id } })).pendingAt).toBeNull();
    await expectRatingMatchesPublished();
  });

  it('a review that was never approved is simply updated in place', async () => {
    const learner = await eligible();
    await write(learner, { rating: 3, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;
    await edit(learner, id, { rating: 5, comment: EDITED });
    expect(await prisma.review.findUniqueOrThrow({ where: { id } })).toMatchObject({ rating: 5, comment: EDITED, status: 'PENDING', pendingAt: null });
  });
});

describe('Undo and deleting', () => {
  it('undo reverses the newest decision within the window, once, and not after something newer', async () => {
    const learner = await eligible();
    await write(learner, { rating: 5, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;

    const approved = await status(id, 'PUBLISHED');
    const hidden = await status(id, 'HIDDEN');
    // The approval is no longer the newest event.
    expect((await request(app).post(`/api/reviews/admin/${id}/undo`).set(bearer(admin)).send({ eventId: approved.body.eventId })).status).toBeGreaterThanOrEqual(400);

    const undone = await request(app).post(`/api/reviews/admin/${id}/undo`).set(bearer(admin)).send({ eventId: hidden.body.eventId });
    expect(undone.status, JSON.stringify(undone.body)).toBe(200);
    expect((await prisma.review.findUniqueOrThrow({ where: { id } })).status).toBe('PUBLISHED');
    await expectRatingMatchesPublished();
  });

  it('undo is refused after the 15 second window', async () => {
    const learner = await eligible();
    await write(learner, { rating: 5, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;
    const approved = await status(id, 'PUBLISHED');
    await prisma.reviewEvent.update({ where: { id: approved.body.eventId }, data: { createdAt: new Date(Date.now() - 20_000) } });
    expect((await request(app).post(`/api/reviews/admin/${id}/undo`).set(bearer(admin)).send({ eventId: approved.body.eventId })).status).toBeGreaterThanOrEqual(400);
    expect((await prisma.review.findUniqueOrThrow({ where: { id } })).status).toBe('PUBLISHED');
  });

  it('deleting your own review removes it for good and recalculates the rating', async () => {
    const learner = await eligible();
    await write(learner, { rating: 1, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;
    await status(id, 'PUBLISHED');
    await expectRatingMatchesPublished();
    expect((await request(app).delete(`/api/reviews/${id}`).set(bearer(learner))).status).toBe(200);
    expect(await prisma.review.count({ where: { id } })).toBe(0);
    await expectRatingMatchesPublished();
    // ...and they may review again.
    expect((await mine(learner)).canReview).toBe(true);
  });

  it('a refund after publishing does not delete the review, but the learner can no longer write a new one', async () => {
    const learner = await eligible();
    await write(learner, { rating: 5, comment: COMMENT });
    const id = (await prisma.review.findFirstOrThrow({ where: { userId: learner.id } })).id;
    await status(id, 'PUBLISHED');
    await prisma.enrollment.update({ where: { userId_courseId: { userId: learner.id, courseId: course.id } }, data: { paymentStatus: 'REFUNDED' } });
    expect(await prisma.review.count({ where: { id } })).toBe(1);
    expect((await mine(learner)).canReview).toBe(false);
  });
});
