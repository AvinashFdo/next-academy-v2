import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { buildSamples } from '../../src/emails/samples';
import { EMAIL_NAMES, renderEmail, type EmailName } from '../../src/emails';
import { AppError } from '../../src/utils/errors';
import { safeResolvePath, UPLOAD_DIRS } from '../../src/utils/files';
import { escapeHtml } from '../../src/utils/html';
import { uploadInteractiveFile, uploadPhoto, uploadResource, uploadThumbnail } from '../../src/middlewares/upload.middleware';
import { safeRedirectPath } from '../../../frontend/src/lib/redirect';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, prisma, type TestUser } from '../helpers/db';

afterAll(cleanupThisFile);

// ─── escapeHtml and the email templates ───────────────────────────────────────

describe('escapeHtml', () => {
  it('escapes every character that matters in element text and in quoted attributes', () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'y'`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;');
    expect(escapeHtml('"><img src=x onerror=alert(1)>')).not.toMatch(/[<>"]/);
  });

  it('is safe for non-strings and does not double-escape twice-run text wrongly', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(42)).toBe('42');
    expect(escapeHtml('&amp;')).toBe('&amp;amp;');
  });
});

describe('hostile text in an email never becomes markup', () => {
  const HOSTILE = '<script>alert(1)</script>"><img src=x onerror=alert(2)>';
  // Markup only. The templates have their own <img> tags, and the escaped text
  // "&lt;img src=x onerror=alert(2)&gt;" is harmless even though it contains "onerror=".
  const NEEDLES = ['<script>alert', '<img src=x', '"><img src=x', '</script>'];

  // Every free-text value in every template, one at a time, replaced by the hostile string.
  const leaves = (value: unknown, trail: (string | number)[] = []): (string | number)[][] => {
    if (typeof value === 'string') return [trail];
    if (Array.isArray(value)) return value.flatMap((v, i) => leaves(v, [...trail, i]));
    if (value && typeof value === 'object' && !Buffer.isBuffer(value)) return Object.entries(value).flatMap(([k, v]) => leaves(v, [...trail, k]));
    return [];
  };
  const withLeaf = (data: unknown, trail: (string | number)[], replacement: string): unknown => {
    const copy = JSON.parse(JSON.stringify(data, (_k, v) => (v && v.type === 'Buffer' ? undefined : v))) as Record<string, unknown>;
    let cursor: Record<string | number, unknown> = copy;
    for (const key of trail.slice(0, -1)) cursor = cursor[key] as Record<string | number, unknown>;
    cursor[trail[trail.length - 1]] = replacement;
    return copy;
  };

  const samples = buildSamples();
  for (const name of EMAIL_NAMES) {
    it(`${name}`, () => {
      let checked = 0;
      for (const [variant, sample] of Object.entries(samples[name] as Record<string, unknown>)) {
        for (const trail of leaves(sample)) {
          let rendered;
          try {
            rendered = renderEmail(name as EmailName, withLeaf(sample, trail, HOSTILE) as never);
          } catch {
            continue; // a structured field (such as a template variant name) rejected the value
          }
          for (const needle of NEEDLES) {
            expect(rendered.html.includes(needle), `${name}/${variant} field ${trail.join('.')} leaked ${needle}`).toBe(false);
          }
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(0);
    });
  }
});

// ─── redirects ────────────────────────────────────────────────────────────────

describe('safeRedirectPath (the ?redirect= after sign-in)', () => {
  it.each([
    '/learner/dashboard',
    '/courses/advanced-leadership?tab=reviews',
    '/checkout/success?session_id=cs_test_123',
    '/',
    '/%0d%0aSet-Cookie:x=1', // stays encoded, same site: not a redirect to anywhere else
  ])('keeps the same-site path %s', (value) => {
    expect(safeRedirectPath(value)).toBe(value);
  });

  it.each([
    'https://evil.example/phish',
    'http://evil.example',
    '//evil.example',
    '//evil.example/path',
    '/\\evil.example',
    '\\\\evil.example',
    '/\\/evil.example',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'evil.example',
    '/ok\nhttps://evil.example',
    '/ok\\..\\evil',
    'https:evil.example',
    '',
    null,
    undefined,
  ])('rejects %j', (value) => {
    expect(safeRedirectPath(value as string | null | undefined)).toBeNull();
  });
});

// ─── safeResolvePath ──────────────────────────────────────────────────────────

describe('safeResolvePath keeps stored paths inside their upload folder', () => {
  const dir = UPLOAD_DIRS.thumbnails;

  it('resolves a normal stored path inside the folder', () => {
    expect(safeResolvePath('/uploads/thumbnails/a.png', dir)).toBe(path.join(dir, 'a.png'));
    expect(safeResolvePath('uploads/thumbnails/sub/a.png', dir)).toBe(path.join(dir, 'sub', 'a.png'));
  });

  it.each([
    '/uploads/thumbnails/../../.env',
    '../../.env',
    '/uploads/thumbnails/../resources/secret.pdf',
    '/../../../../etc/passwd',
    '/uploads/thumbnails/..\\..\\.env',
    '/uploads/thumbnails-evil/x.png',
    '/uploads/thumbnailsX/x.png',
    '/etc/passwd',
    'C:\\Windows\\win.ini',
    '',
  ])('refuses %j', (value) => {
    expect(() => safeResolvePath(value, dir)).toThrowError(AppError);
  });

  it('refuses a path that is the right shape for a different folder', () => {
    expect(() => safeResolvePath('/uploads/resources/a.pdf', UPLOAD_DIRS.thumbnails)).toThrowError(/Invalid file path/);
    expect(() => safeResolvePath('/uploads/certificates/a.pdf', UPLOAD_DIRS.interactive)).toThrowError(/Invalid file path/);
  });
});

// ─── uploads ──────────────────────────────────────────────────────────────────

describe('uploads', () => {
  let learner: TestUser;
  let admin: TestUser;
  let lessonId: string;
  const before = new Map<string, Set<string>>();
  const dirs = [UPLOAD_DIRS.thumbnails, UPLOAD_DIRS.resources, UPLOAD_DIRS.interactive];

  const list = (dir: string) => new Set(fs.existsSync(dir) ? fs.readdirSync(dir) : []);

  beforeAll(async () => {
    for (const dir of dirs) before.set(dir, list(dir));
    learner = await createUser();
    admin = await createUser({ role: 'ADMIN' });
    const course = await createCourse();
    lessonId = (await addLessons(course.id, 1)).lessons[0].id;
  });

  // Whatever a test leaves in the upload folders is removed, and only what it created.
  afterEach(() => {
    for (const dir of dirs) {
      for (const file of list(dir)) if (!before.get(dir)!.has(file)) fs.rmSync(path.join(dir, file), { force: true });
    }
  });

  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
  const photo = (who: TestUser, file: Buffer, contentType: string, filename = 'photo.png', field = 'photo') =>
    request(app).patch('/api/users/me').set(bearer(who)).field('name', 'Upload Test').attach(field, file, { filename, contentType });

  it('the limits are the documented ones', () => {
    const limit = (m: unknown) => (m as { limits: { fileSize: number; files: number } }).limits;
    expect(limit(uploadThumbnail)).toEqual({ fileSize: 5 * 1024 * 1024, files: 1 });
    expect(limit(uploadPhoto)).toEqual({ fileSize: 5 * 1024 * 1024, files: 1 });
    expect(limit(uploadInteractiveFile)).toEqual({ fileSize: 50 * 1024 * 1024, files: 1 });
    expect(limit(uploadResource)).toEqual({ fileSize: 200 * 1024 * 1024, files: 1 });
  });

  it('accepts a small image', async () => {
    const res = await photo(learner, PNG, 'image/png');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });

  it.each([
    ['text/html', 'photo.html'],
    ['application/pdf', 'photo.pdf'],
    ['image/svg+xml', 'photo.svg'],
    ['application/x-msdownload', 'photo.exe'],
    ['application/octet-stream', 'photo.png'],
    ['', 'photo.png'],
  ])('refuses a photo declared as %j', async (contentType, filename) => {
    const res = await photo(learner, PNG, contentType || 'application/octet-stream', filename);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not allowed/);
  });

  it('refuses an image over 5 MB with 413, and a second file or an unexpected field', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1024, 0);
    const tooBig = await photo(learner, big, 'image/png');
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error).toMatch(/too large/i);

    const wrongField = await photo(learner, PNG, 'image/png', 'x.png', 'avatar');
    expect(wrongField.status).toBe(400);
    const two = await request(app).patch('/api/users/me').set(bearer(learner)).attach('photo', PNG, { filename: 'a.png', contentType: 'image/png' }).attach('photo', PNG, { filename: 'b.png', contentType: 'image/png' });
    expect(two.status).toBe(400);
  });

  it('the stored file name is random and never the one the client chose', async () => {
    const hostile = '../../../../evil-name.png';
    const res = await photo(learner, PNG, 'image/png', hostile);
    expect(res.status).toBe(200);
    const created = [...list(UPLOAD_DIRS.thumbnails)].filter((f) => !before.get(UPLOAD_DIRS.thumbnails)!.has(f));
    expect(created).toHaveLength(1);
    expect(created[0]).toMatch(/^\d+-\d+\.png$/);
    expect(fs.existsSync(path.resolve(UPLOAD_DIRS.thumbnails, '..', '..', 'evil-name.png'))).toBe(false);
  });

  it('a file that is not an image is never served from the thumbnails folder, whatever it is called', async () => {
    // The declared type is all the upload checks, so the folder itself refuses non-image extensions.
    const res = await photo(learner, Buffer.from('<script>alert(1)</script>'), 'image/png', 'page.html');
    expect(res.status).toBe(200);
    const stored = [...list(UPLOAD_DIRS.thumbnails)].filter((f) => !before.get(UPLOAD_DIRS.thumbnails)!.has(f))[0];
    expect(stored).toMatch(/\.html$/);
    const served = await request(app).get(`/uploads/thumbnails/${stored}`);
    expect(served.status).toBe(403);
    expect(served.text).not.toContain('<script>');
    expect((await request(app).get('/uploads/thumbnails/..%2f..%2f.env')).status).toBeGreaterThanOrEqual(400);
    expect((await request(app).get('/uploads/resources/anything.pdf')).status).toBe(404);
  });

  it('resource uploads accept documents, refuse scripts and web pages, and are admin-only', async () => {
    const attach = (who: TestUser, type: string, name: string) =>
      request(app).post(`/api/resources/lesson/${lessonId}`).set(bearer(who)).field('name', name).attach('resource', Buffer.from('%PDF-1.4 test'), { filename: name, contentType: type });

    expect((await attach(admin, 'application/pdf', 'notes.pdf')).status).toBe(201);
    for (const [type, name] of [['text/html', 'page.html'], ['application/x-sh', 'run.sh'], ['image/svg+xml', 'x.svg'], ['application/javascript', 'a.js']]) {
      const res = await attach(admin, type, name);
      expect(res.status, `${type}: ${JSON.stringify(res.body)}`).toBe(400);
    }
    expect((await attach(learner, 'application/pdf', 'notes.pdf')).status).toBe(403);
  });

  it('interactive content must be HTML', async () => {
    const attach = (type: string, name: string) =>
      request(app).post(`/api/lessons/${lessonId}/interactive`).set(bearer(admin)).attach('interactive', Buffer.from('<html></html>'), { filename: name, contentType: type });
    expect((await attach('image/png', 'x.png')).status).toBe(400);
    expect((await attach('application/zip', 'x.zip')).status).toBe(400);
  });
});

// ─── editing a lesson ─────────────────────────────────────────────────────────

describe('editing a lesson changes only what an editor may change', () => {
  let admin: TestUser;
  let course: Awaited<ReturnType<typeof createCourse>>;
  let otherCourse: Awaited<ReturnType<typeof createCourse>>;
  let lesson: { id: string; courseId: string; moduleId: string };
  let foreignModuleId: string;

  beforeAll(async () => {
    admin = await createUser({ role: 'ADMIN' });
    course = await createCourse();
    otherCourse = await createCourse();
    lesson = (await addLessons(course.id, 1)).lessons[0];
    foreignModuleId = (await addLessons(otherCourse.id, 1)).module.id;
  });

  const edit = (body: object) => request(app).put(`/api/lessons/${lesson.id}`).set(bearer(admin)).send(body);

  it('ignores fields it was never meant to take (id, course, interactive file, dates)', async () => {
    const before = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } });
    const res = await edit({
      title: 'Renamed lesson',
      id: 'hijacked-id', courseId: otherCourse.id, interactiveUrl: '/uploads/../../.env',
      createdAt: '2001-01-01T00:00:00.000Z', order: 99,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const after = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } });
    expect(after.title).toBe('Renamed lesson');
    expect(after.id).toBe(before.id);
    expect(after.courseId).toBe(course.id);
    expect(after.interactiveUrl).toBe(before.interactiveUrl);
    expect(after.createdAt.getTime()).toBe(before.createdAt.getTime());
    expect(after.order).toBe(before.order);
  });

  it('a lesson cannot be moved into a module of a different course', async () => {
    const res = await edit({ moduleId: foreignModuleId });
    expect(res.status, `answered ${res.status} ${JSON.stringify(res.body)}`).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    const after = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } });
    expect(after.moduleId).toBe(lesson.moduleId);
  });

  it('a lesson can be moved to another module of the same course', async () => {
    const second = await prisma.module.create({ data: { courseId: course.id, title: 'Second module', order: 2 } });
    const res = await edit({ moduleId: second.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } })).moduleId).toBe(second.id);
    await edit({ moduleId: lesson.moduleId });
  });

  it('a module that does not exist is refused too', async () => {
    const res = await edit({ moduleId: 'no-such-module' });
    expect(res.status).toBe(400);
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } })).moduleId).toBe(lesson.moduleId);
  });
});

describe('adding a lesson files it under a module of the same course', () => {
  let admin: TestUser;
  let course: Awaited<ReturnType<typeof createCourse>>;
  let ownModuleId: string;
  let foreignModuleId: string;

  beforeAll(async () => {
    admin = await createUser({ role: 'ADMIN' });
    course = await createCourse();
    ownModuleId = (await addLessons(course.id, 1)).module.id;
    foreignModuleId = (await addLessons((await createCourse()).id, 1)).module.id;
  });

  const add = (body: object) => request(app).post(`/api/lessons/course/${course.id}`).set(bearer(admin)).send(body);
  const lessonsIn = (courseId: string) => prisma.lesson.count({ where: { courseId } });

  it('accepts its own module, and no module at all (the default one is used)', async () => {
    const before = await lessonsIn(course.id);
    expect((await add({ title: 'In my module', moduleId: ownModuleId })).status).toBe(201);
    expect((await add({ title: 'No module given' })).status).toBe(201);
    expect(await lessonsIn(course.id)).toBe(before + 2);
  });

  it("refuses another course's module and a module that does not exist, creating nothing", async () => {
    const before = await lessonsIn(course.id);
    for (const moduleId of [foreignModuleId, 'no-such-module']) {
      const res = await add({ title: 'Should not exist', moduleId });
      expect(res.status, moduleId).toBe(400);
      expect(res.body.error).toMatch(/does not belong to this course/);
    }
    expect(await lessonsIn(course.id)).toBe(before);
    expect(await prisma.lesson.count({ where: { moduleId: foreignModuleId, courseId: course.id } })).toBe(0);
  });
});
