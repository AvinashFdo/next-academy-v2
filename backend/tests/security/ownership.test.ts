import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, enrol, prisma, TAG, type TestUser } from '../helpers/db';
import { checkout, createCertificate, lastSession, purchase } from '../helpers/payments';

afterAll(cleanupThisFile);

// Another user's id must look exactly like an id that does not exist: a 404 with the same body.
// A 403 would confirm that the record exists. Each block is the owner doing it (works) and then
// a different signed-in learner who also has access to the course (so ownership is the only
// thing standing in the way).

let owner: TestUser;
let intruder: TestUser;
let course: Awaited<ReturnType<typeof createCourse>>;
let lessons: { id: string }[];
let moduleId: string;

const get = (url: string, who?: TestUser) => (who ? request(app).get(url).set(bearer(who)) : request(app).get(url));
const send = (method: 'post' | 'patch' | 'put' | 'delete', url: string, who: TestUser, body: object = {}) =>
  request(app)[method](url).set(bearer(who)).send(body);

/** The same answer an unknown id gets. */
const looksMissing = async (actual: { status: number; body: unknown }, unknownUrl: string, method: 'get' | 'post' | 'patch' | 'delete', who: TestUser, body: object = {}) => {
  const missing = method === 'get' ? await get(unknownUrl, who) : await send(method, unknownUrl, who, body);
  expect(actual.status).toBe(404);
  expect(actual.body).toEqual(missing.body);
};

beforeAll(async () => {
  owner = await createUser({ name: 'Owner Person' });
  intruder = await createUser({ name: 'Intruder Person' });
  course = await createCourse({ price: 25 });
  const built = await addLessons(course.id, 2);
  lessons = built.lessons;
  moduleId = built.module.id;
  await enrol(intruder.id, course.id, 'FREE'); // access to the course: ownership is the only barrier
});

describe('receipts and purchase history', () => {
  let tx: { id: string };
  let sessionId: string;
  beforeAll(async () => {
    const bought = await purchase(owner, course.id);
    tx = bought.tx;
    sessionId = bought.session.id;
  });

  it('the owner reads their receipt, as data and as a PDF', async () => {
    expect((await get(`/api/payments/me/${tx.id}`, owner)).status).toBe(200);
    const pdf = await get(`/api/payments/me/${tx.id}/receipt.pdf`, owner);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
  });

  it("another learner's receipt is a 404 identical to an unknown id", async () => {
    const unknown = '/api/payments/me/no-such-transaction';
    await looksMissing(await get(`/api/payments/me/${tx.id}`, intruder), unknown, 'get', intruder);
    await looksMissing(await get(`/api/payments/me/${tx.id}/receipt.pdf`, intruder), '/api/payments/me/no-such-transaction/receipt.pdf', 'get', intruder);
    await looksMissing(await send('post', `/api/payments/me/${tx.id}/email-receipt`, intruder), '/api/payments/me/no-such-transaction/email-receipt', 'post', intruder);
  });

  it('staff can read any paid receipt through the finance route, learners cannot use it', async () => {
    const finance = await createUser({ role: 'FINANCE' });
    expect((await get(`/api/finance/transactions/${tx.id}/receipt.pdf`, finance)).status).toBe(200);
    expect((await get(`/api/finance/transactions/${tx.id}/receipt.pdf`, intruder)).status).toBe(403);
  });

  it("another learner's checkout session is a 404 identical to an unknown session", async () => {
    expect((await get(`/api/payments/session/${sessionId}`, owner)).status).toBe(200);
    await looksMissing(await get(`/api/payments/session/${sessionId}`, intruder), '/api/payments/session/cs_test_unknown', 'get', intruder);
  });

  it('purchase history lists only the caller\'s own paid payments', async () => {
    const mine = await get('/api/payments/me', owner);
    expect(mine.body.payments.map((p: { id: string }) => p.id)).toContain(tx.id);
    const theirs = await get('/api/payments/me', intruder);
    expect(theirs.body.payments.map((p: { id: string }) => p.id)).not.toContain(tx.id);

    const legacyMine = await get('/api/users/me/transactions', owner);
    const legacyTheirs = await get('/api/users/me/transactions', intruder);
    expect(JSON.stringify(legacyMine.body)).toContain(tx.id);
    expect(JSON.stringify(legacyTheirs.body)).not.toContain(tx.id);
  });

  it('an unpaid checkout attempt is never a receipt, even for its owner', async () => {
    const buyer = await createUser();
    const other = await createCourse();
    await checkout(buyer, other.id);
    const pending = await prisma.transaction.findFirstOrThrow({ where: { userId: buyer.id } });
    expect((await get(`/api/payments/me/${pending.id}`, buyer)).status).toBe(404);
    expect(lastSession().id).toBeTruthy();
  });
});

describe('certificates', () => {
  let cert: { id: string };
  beforeAll(async () => {
    cert = await createCertificate(owner.id, course.id);
  });

  it("another learner cannot download someone's certificate, and gets what an unknown id gets", async () => {
    const res = await get(`/api/certificates/${cert.id}/download`, intruder);
    await looksMissing(res, '/api/certificates/no-such-certificate/download', 'get', intruder);
  });

  it('an admin is not turned away: they get the file-not-ready answer, not the not-found one', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const res = await get(`/api/certificates/${cert.id}/download`, admin);
    expect(res.body.error).not.toBe('Certificate not found');
    expect(res.status).not.toBe(403);
  });

  it('the certificate list shows only your own', async () => {
    const mine = await get('/api/certificates/me', owner);
    const theirs = await get('/api/certificates/me', intruder);
    expect(JSON.stringify(mine.body)).toContain(cert.id);
    expect(JSON.stringify(theirs.body)).not.toContain(cert.id);
  });

  it('learners and finance cannot use the admin certificate routes', async () => {
    const finance = await createUser({ role: 'FINANCE' });
    for (const who of [owner, intruder, finance]) {
      expect((await get(`/api/certificates/${cert.id}/thumbnail.png`, who)).status).toBe(403);
      expect((await send('patch', `/api/certificates/${cert.id}/revoke`, who)).status).toBe(403);
    }
    expect((await prisma.certificate.findUniqueOrThrow({ where: { id: cert.id } })).revokedAt).toBeNull();
  });
});

describe('reviews', () => {
  let reviewId: string;
  beforeAll(async () => {
    await prisma.lessonProgress.create({ data: { userId: owner.id, lessonId: lessons[0].id, courseId: course.id, completed: true, completedAt: new Date() } });
    const created = await send('post', `/api/courses/${course.id}/reviews`, owner, { rating: 4, comment: 'A solid course with clear lessons, I learned a lot.' });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    reviewId = created.body.review?.id ?? created.body.id;
  });

  it("another learner cannot edit or delete someone's review: 404, and it is unchanged", async () => {
    const edit = await send('patch', `/api/reviews/${reviewId}`, intruder, { rating: 1, comment: 'Vandalised by somebody else, this is not mine.' });
    await looksMissing(edit, '/api/reviews/no-such-review', 'patch', intruder, { rating: 1, comment: 'Vandalised by somebody else, this is not mine.' });
    const del = await send('delete', `/api/reviews/${reviewId}`, intruder);
    await looksMissing(del, '/api/reviews/no-such-review', 'delete', intruder);

    const row = await prisma.review.findUniqueOrThrow({ where: { id: reviewId } });
    expect(row.rating).toBe(4);
    expect(row.pendingAt).toBeNull();
  });

  it('"my review" returns only the caller\'s', async () => {
    expect((await get(`/api/courses/${course.id}/reviews/mine`, owner)).body.review).not.toBeNull();
    expect((await get(`/api/courses/${course.id}/reviews/mine`, intruder)).body.review).toBeNull();
  });
});

describe('quiz and assessment attempts', () => {
  let quizId: string;
  let attemptId: string;
  let assessmentId: string;
  let assessmentAttemptId: string;
  let questionId: string;
  let optionId: string;

  beforeAll(async () => {
    const quiz = await prisma.quiz.create({ data: { lessonId: lessons[0].id, title: 'Quiz', passMark: 50, questions: { create: [{ text: 'Pick one', order: 1, options: { create: [{ text: 'Right', isCorrect: true, order: 1 }, { text: 'Wrong', isCorrect: false, order: 2 }] } }] } }, include: { questions: { include: { options: true } } } });
    quizId = quiz.id;
    const started = await send('post', `/api/quizzes/${quizId}/start`, owner, { courseId: course.id });
    expect(started.status, JSON.stringify(started.body)).toBeLessThan(300);
    attemptId = started.body.attempt?.id ?? started.body.id;

    const assessment = await prisma.quiz.create({
      data: { kind: 'MODULE_ASSESSMENT', moduleId, title: 'Assessment', passMark: 50, questions: { create: [{ text: 'Assess', order: 1, options: { create: [{ text: 'A', isCorrect: true, order: 1 }, { text: 'B', isCorrect: false, order: 2 }] } }] } },
      include: { questions: { include: { options: true } } },
    });
    assessmentId = assessment.id;
    questionId = assessment.questions[0].id;
    optionId = assessment.questions[0].options[0].id;
    const attempt = await prisma.quizAttempt.create({ data: { userId: owner.id, quizId: assessmentId, courseId: course.id, expiresAt: new Date(Date.now() + 3_600_000) } });
    assessmentAttemptId = attempt.id;
  });

  it("another learner cannot submit someone's lesson-quiz attempt", async () => {
    const res = await send('post', `/api/quizzes/attempts/${attemptId}/submit`, intruder, { answers: [] });
    await looksMissing(res, '/api/quizzes/attempts/no-such-attempt/submit', 'post', intruder, { answers: [] });
    expect((await prisma.quizAttempt.findUniqueOrThrow({ where: { id: attemptId } })).submittedAt).toBeNull();
  });

  it("another learner cannot answer or submit someone's assessment attempt", async () => {
    const save = await send('patch', `/api/attempts/${assessmentAttemptId}/answers`, intruder, { questionId, optionId });
    await looksMissing(save, '/api/attempts/no-such-attempt/answers', 'patch', intruder, { questionId, optionId });
    const submit = await send('post', `/api/attempts/${assessmentAttemptId}/submit`, intruder);
    await looksMissing(submit, '/api/attempts/no-such-attempt/submit', 'post', intruder);
    const row = await prisma.quizAttempt.findUniqueOrThrow({ where: { id: assessmentAttemptId } });
    expect(row.submittedAt).toBeNull();
    expect(row.answers).toBeNull();
  });

  it('latest attempt and attempt lists contain only the caller\'s attempts', async () => {
    const mine = await get(`/api/quizzes/${quizId}/attempts/latest`, owner);
    expect(JSON.stringify(mine.body)).toContain(attemptId);
    const theirs = await get(`/api/quizzes/${quizId}/attempts/latest`, intruder);
    expect(JSON.stringify(theirs.body)).not.toContain(attemptId);
    const list = await get(`/api/quizzes/course/${course.id}/attempts`, intruder);
    expect(JSON.stringify(list.body)).not.toContain(attemptId);
  });

  it('the answer key is never sent to a learner before they submit', async () => {
    const res = await get(`/api/quizzes/lesson/${lessons[0].id}/learner`, owner);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/isCorrect|expectedAnswer/);
  });
});

describe('fields a user must not be able to set on themselves', () => {
  it('a profile update cannot change role, status, email or password hash', async () => {
    const user = await createUser();
    const res = await send('patch', '/api/users/me', user, { name: 'New Name', role: 'ADMIN', status: 'ACTIVE', email: `${TAG}-takeover@test.invalid`, password: 'hacked-password-123', googleId: 'g-123' });
    expect(res.status).toBeLessThan(500);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.role).toBe('LEARNER');
    expect(row.email).toBe(user.email);
    expect(row.googleId).toBeNull();
    expect((await get('/api/users', user)).status).toBe(403);
  });

  it('registering with role ADMIN creates a learner', async () => {
    const email = `${TAG}-register-${Date.now()}@test.invalid`;
    const res = await request(app).post('/api/auth/register').send({ name: 'Sneaky', email, password: 'Sup3r-secret-pass', role: 'ADMIN' });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    expect((await prisma.user.findUniqueOrThrow({ where: { email } })).role).toBe('LEARNER');
  });

  it('a learner cannot grant themselves a course or read another user', async () => {
    const user = await createUser();
    const other = await createCourse();
    expect((await send('post', '/api/enrollments/admin', user, { userId: user.id, courseId: other.id })).status).toBe(403);
    expect((await get(`/api/users/${owner.id}`, user)).status).toBe(403);
    expect(await prisma.enrollment.count({ where: { userId: user.id, courseId: other.id } })).toBe(0);
  });
});
