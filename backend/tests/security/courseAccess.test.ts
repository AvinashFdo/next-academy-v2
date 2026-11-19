import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { ACCESS_STATUSES, getCourseAccess, hasAccessStatus } from '../../src/services/courseAccess.service';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, enrol, prisma, TAG, type TestUser } from '../helpers/db';
import type { PaymentStatus } from '../../src/generated/prisma';

afterAll(cleanupThisFile);

// Course access is an allow-list: only FREE, PAID and COMPLIMENTARY enrolments give access.
// A refunded learner, one whose payment is pending or failed, and someone not enrolled at all
// are all refused at every gate, and a status added in future gives nothing until listed.

const ALLOWED: PaymentStatus[] = ['FREE', 'PAID', 'COMPLIMENTARY'];
const DENIED: (PaymentStatus | 'NONE')[] = ['REFUNDED', 'PENDING', 'FAILED', 'NONE'];

let course: Awaited<ReturnType<typeof createCourse>>;
let lessons: { id: string }[];
let moduleId: string;
let lessonQuizId = '';
let assessmentId = '';
let resourceId: string;

beforeAll(async () => {
  course = await createCourse({ price: 20 });
  const built = await addLessons(course.id, 2);
  lessons = built.lessons;
  moduleId = built.module.id;
  const quiz = await prisma.quiz.create({ data: { lessonId: lessons[0].id, title: 'Gate quiz', questions: { create: [{ text: 'Q', order: 1, options: { create: [{ text: 'a', isCorrect: true, order: 1 }] } }] } } });
  lessonQuizId = quiz.id;
  const assessment = await prisma.quiz.create({ data: { kind: 'MODULE_ASSESSMENT', moduleId, title: 'Gate assessment', questions: { create: [{ text: 'Q', order: 1, options: { create: [{ text: 'a', isCorrect: true, order: 1 }] } }] } } });
  assessmentId = assessment.id;
  resourceId = (await prisma.lessonResource.create({ data: { lessonId: lessons[0].id, name: 'notes.pdf', fileUrl: `/uploads/resources/${TAG}-missing.pdf`, fileType: 'application/pdf', fileSize: 10 } })).id;
  await prisma.lesson.update({ where: { id: lessons[0].id }, data: { interactiveUrl: `/uploads/interactive/${TAG}-missing.html` } });
});

/** A learner whose enrolment has the given status (or none). */
const learnerWith = async (status: PaymentStatus | 'NONE'): Promise<TestUser> => {
  const user = await createUser();
  if (status !== 'NONE') await enrol(user.id, course.id, status);
  return user;
};

const refusedForAccess = (res: { status: number; body: { error?: string; code?: string } }) =>
  res.status === 403 && (res.body.code === 'COURSE_ACCESS_REFUNDED' || /enrolled/i.test(res.body.error ?? ''));

interface Gate {
  name: string;
  call: (user: TestUser) => Promise<request.Response>;
  /** Set up whatever the call needs for this user (an open attempt, a finished lesson). */
  prepare?: (user: TestUser) => Promise<void>;
}

const attemptFor = (quizId: string, expiresAt?: Date) => async (user: TestUser) => {
  await prisma.quizAttempt.create({ data: { userId: user.id, quizId, courseId: course.id, ...(expiresAt ? { expiresAt } : {}) } });
};
const openAttemptId = async (user: TestUser, quizId: string) => (await prisma.quizAttempt.findFirstOrThrow({ where: { userId: user.id, quizId } })).id;

const gates: Gate[] = [
  { name: 'course learning data', call: (u) => request(app).get(`/api/progress/course/${course.id}`).set(bearer(u)) },
  { name: 'view a lesson', call: (u) => request(app).patch(`/api/progress/lesson/${lessons[1].id}/view`).set(bearer(u)).send({}) },
  { name: 'complete a lesson', call: (u) => request(app).patch(`/api/progress/lesson/${lessons[1].id}/complete`).set(bearer(u)).send({}) },
  { name: 'read a lesson quiz', call: (u) => request(app).get(`/api/quizzes/lesson/${lessons[0].id}/learner`).set(bearer(u)) },
  { name: 'start a lesson quiz', call: (u) => request(app).post(`/api/quizzes/${lessonQuizId}/start`).set(bearer(u)).send({ courseId: course.id }) },
  {
    name: 'submit a lesson quiz begun earlier', prepare: (u) => attemptFor(lessonQuizId)(u),
    call: async (u) => request(app).post(`/api/quizzes/attempts/${await openAttemptId(u, lessonQuizId)}/submit`).set(bearer(u)).send({ answers: [] }),
  },
  { name: 'read an assessment intro', call: (u) => request(app).get(`/api/assessments/${assessmentId}/intro`).set(bearer(u)) },
  { name: 'start an assessment', call: (u) => request(app).post(`/api/assessments/${assessmentId}/attempts`).set(bearer(u)).send({}) },
  {
    name: 'submit an assessment begun earlier', prepare: (u) => attemptFor(assessmentId, new Date(Date.now() + 3_600_000))(u),
    call: async (u) => request(app).post(`/api/attempts/${await openAttemptId(u, assessmentId)}/submit`).set(bearer(u)).send({}),
  },
  { name: 'download a lesson resource', call: (u) => request(app).get(`/api/resources/${resourceId}/download`).set(bearer(u)) },
  { name: 'get an interactive-content token', call: (u) => request(app).post(`/api/lessons/${lessons[0].id}/interactive/token`).set(bearer(u)).send({}) },
  {
    name: 'review the course', prepare: async (u) => { await prisma.lessonProgress.create({ data: { userId: u.id, lessonId: lessons[0].id, courseId: course.id, completed: true, completedAt: new Date() } }); },
    call: (u) => request(app).post(`/api/courses/${course.id}/reviews`).set(bearer(u)).send({ rating: 5, comment: 'Clear, well paced and worth every minute of it.' }),
  },
];

describe('the allow-list itself', () => {
  it('lists exactly FREE, PAID and COMPLIMENTARY', () => {
    expect([...ACCESS_STATUSES].sort()).toEqual(['COMPLIMENTARY', 'FREE', 'PAID']);
  });

  it('gives access to nothing else, whatever the status is called', () => {
    for (const status of ['REFUNDED', 'PENDING', 'FAILED', 'SOMETHING_NEW', '', 'paid'] as unknown as PaymentStatus[]) {
      expect(hasAccessStatus(status), String(status)).toBe(false);
    }
  });

  it('getCourseAccess agrees, for every status', async () => {
    for (const status of [...ALLOWED, ...DENIED]) {
      const user = await learnerWith(status);
      expect(!!(await getCourseAccess(user.id, course.id)), String(status)).toBe(ALLOWED.includes(status as PaymentStatus));
    }
  });
});

describe('every gate lets the allow-list through and refuses everyone else', () => {
  for (const gate of gates) {
    it(gate.name, async () => {
      for (const status of ALLOWED) {
        const user = await learnerWith(status);
        await gate.prepare?.(user);
        const res = await gate.call(user);
        expect(refusedForAccess(res), `${status}: ${res.status} ${JSON.stringify(res.body).slice(0, 140)}`).toBe(false);
        expect(res.status, `${status}: ${JSON.stringify(res.body).slice(0, 140)}`).toBeLessThan(500);
      }
      for (const status of DENIED) {
        const user = await learnerWith(status);
        await gate.prepare?.(user);
        const res = await gate.call(user);
        expect(refusedForAccess(res), `${status}: ${res.status} ${JSON.stringify(res.body).slice(0, 140)}`).toBe(true);
      }
    });
  }
});

describe('a refunded learner is told why, so the app can offer to buy again', () => {
  for (const gate of gates) {
    it(gate.name, async () => {
      const user = await learnerWith('REFUNDED');
      await gate.prepare?.(user);
      const res = await gate.call(user);
      expect(res.status).toBe(403);
      expect(res.body.code, JSON.stringify(res.body)).toBe('COURSE_ACCESS_REFUNDED');
    });
  }
});

describe('lists and checks only count enrolments that give access', () => {
  it('"my courses", the enrolment check and the dashboard stats', async () => {
    for (const status of [...ALLOWED, ...DENIED]) {
      const user = await learnerWith(status);
      const listed = JSON.stringify((await request(app).get('/api/enrollments/me').set(bearer(user))).body);
      const check = await request(app).get(`/api/enrollments/check/${course.id}`).set(bearer(user));
      const should = ALLOWED.includes(status as PaymentStatus);
      expect(listed.includes(course.id), `my courses: ${status}`).toBe(should);
      expect(JSON.stringify(check.body), `check: ${status}`).toMatch(should ? /true/ : /false/);
    }
  });

  it('a refunded enrolment stays in the database (history) but gives nothing', async () => {
    const user = await learnerWith('REFUNDED');
    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(1);
    expect(await getCourseAccess(user.id, course.id)).toBeNull();
  });
});

describe('buying: the same allow-list decides who may pay', () => {
  it.each([...ALLOWED])('%s already has the course: 409', async (status) => {
    const user = await learnerWith(status);
    const res = await request(app).post('/api/payments/checkout-session').set(bearer(user)).send({ courseId: course.id });
    expect(res.status).toBe(409);
  });

  it.each([...DENIED])('%s may buy', async (status) => {
    const user = await learnerWith(status);
    const res = await request(app).post('/api/payments/checkout-session').set(bearer(user)).send({ courseId: course.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });
});
