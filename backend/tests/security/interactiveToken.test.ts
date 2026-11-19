import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { UPLOAD_DIRS } from '../../src/utils/files';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, enrol, prisma, TAG, type TestUser } from '../helpers/db';

// Interactive lessons load in an iframe, which cannot send a login header, so the file is served
// from a short-lived, single-use token that the app mints for an enrolled learner.

const fileName = `${TAG}-interactive.html`;
const filePath = path.join(UPLOAD_DIRS.interactive, fileName);

let learner: TestUser;
let course: Awaited<ReturnType<typeof createCourse>>;
let lessonId: string;
let otherLessonId: string;

beforeAll(async () => {
  fs.mkdirSync(UPLOAD_DIRS.interactive, { recursive: true });
  fs.writeFileSync(filePath, '<html><body>interactive content</body></html>');
  learner = await createUser();
  course = await createCourse();
  const { lessons } = await addLessons(course.id, 2);
  lessonId = lessons[0].id;
  otherLessonId = lessons[1].id;
  await prisma.lesson.update({ where: { id: lessonId }, data: { interactiveUrl: `/uploads/interactive/${fileName}` } });
  await prisma.lesson.update({ where: { id: otherLessonId }, data: { interactiveUrl: `/uploads/interactive/${fileName}` } });
  await enrol(learner.id, course.id, 'PAID');
});

afterAll(async () => {
  fs.rmSync(filePath, { force: true });
  await cleanupThisFile();
});
afterEach(() => vi.useRealTimers());

const mint = (user: TestUser, id = lessonId) => request(app).post(`/api/lessons/${id}/interactive/token`).set(bearer(user)).send({});
const serve = (token?: string, id = lessonId) => request(app).get(`/api/lessons/${id}/interactive/serve${token === undefined ? '' : `?token=${encodeURIComponent(token)}`}`);

describe('minting a token', () => {
  it('an enrolled learner gets one', async () => {
    const res = await mint(learner);
    expect(res.status).toBe(200);
    expect(res.body.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is refused for a learner who is not enrolled, a refunded learner, and staff who are not admins', async () => {
    expect((await mint(await createUser())).status).toBe(403);

    const refunded = await createUser();
    await enrol(refunded.id, course.id, 'REFUNDED');
    expect((await mint(refunded)).status).toBe(403);

    expect((await mint(await createUser({ role: 'FINANCE' }))).status).toBe(403);
  });

  it('an admin may preview any interactive lesson', async () => {
    expect((await mint(await createUser({ role: 'ADMIN' }))).status).toBe(200);
  });

  it('needs sign-in, and a lesson that has interactive content', async () => {
    expect((await request(app).post(`/api/lessons/${lessonId}/interactive/token`).send({})).status).toBe(401);
    const plain = await prisma.lesson.create({ data: { courseId: course.id, moduleId: (await prisma.module.findFirstOrThrow({ where: { courseId: course.id } })).id, title: 'No interactive', order: 9 } });
    expect((await mint(learner, plain.id)).status).toBe(404);
    expect((await mint(learner, 'no-such-lesson')).status).toBe(404);
  });
});

describe('serving with a token', () => {
  it('serves the file once, and the same token never works a second time', async () => {
    const { token } = (await mint(learner)).body;
    const first = await serve(token);
    expect(first.status).toBe(200);
    expect(first.text).toContain('interactive content');

    const second = await serve(token);
    expect(second.status).toBe(401);
    expect(second.text).not.toContain('interactive content');
  });

  it('refuses no token, an empty token and a made-up token', async () => {
    expect((await serve()).status).toBe(401);
    expect((await serve('')).status).toBe(401);
    expect((await serve('f'.repeat(64))).status).toBe(401);
  });

  it('the learner\'s own login token is not accepted here', async () => {
    expect((await serve(learner.token)).status).toBe(401);
  });

  it('a token is for one lesson: another lesson answers 403 and the token is used up', async () => {
    const { token } = (await mint(learner)).body;
    expect((await serve(token, otherLessonId)).status).toBe(403);
    expect((await serve(token, lessonId)).status).toBe(401);
  });

  it('expires after five minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { token } = (await mint(learner)).body;
    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
    expect((await serve(token)).status).toBe(401);
    vi.useRealTimers();
    // ...but a fresh one still works.
    expect((await serve((await mint(learner)).body.token)).status).toBe(200);
  });

  it('is still served only to the token\'s holder: tokens are random per request', async () => {
    const a = (await mint(learner)).body.token;
    const b = (await mint(learner)).body.token;
    expect(a).not.toBe(b);
  });
});
