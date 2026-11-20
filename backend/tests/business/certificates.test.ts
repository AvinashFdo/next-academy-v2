import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { issueCertificateIfEligible } from '../../src/services/certificate.service';
import { enqueueRender } from '../../src/services/certificateRender.service';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, enrol, prisma, type TestUser } from '../helpers/db';
import type { PaymentStatus } from '../../src/generated/prisma';

// Rendering the PDF needs fonts and files on disk and is covered by its own scripts; here only
// the rules about WHEN a certificate exists, is hidden or is revoked are under test.
vi.mock('../../src/services/certificateRender.service', async (importActual) => {
  const actual = await importActual<Record<string, unknown>>();
  return {
    ...actual,
    enqueueRender: vi.fn(),
    renderRevokedCopy: vi.fn(async () => Buffer.from('%PDF-1.4 revoked copy')),
  };
});

afterAll(cleanupThisFile);
beforeEach(() => vi.mocked(enqueueRender).mockClear());

let admin: TestUser;
beforeAll(async () => {
  admin = await createUser({ role: 'ADMIN' });
});

const NUMBER = /^ALL-\d{4}-\d{6}$/;

const finishedCourse = async (opts: { status?: PaymentStatus; progress?: number; title?: string } = {}) => {
  const learner = await createUser({ name: 'Sarah Mitchell' });
  const course = await createCourse({ title: opts.title ?? 'Advanced Leadership' });
  const { module, lessons } = await addLessons(course.id, 2);
  const enrolment = await enrol(learner.id, course.id, opts.status ?? 'PAID');
  await prisma.enrollment.update({ where: { id: enrolment.id }, data: { progress: opts.progress ?? 100 } });
  return { learner, course, module, lessons, enrolment };
};

const certificatesOf = (userId: string) => prisma.certificate.findMany({ where: { userId } });

describe('a certificate is issued automatically when the course is finished', () => {
  it.each(['PAID', 'FREE', 'COMPLIMENTARY'] as const)('for a %s enrolment at 100%', async (status) => {
    const { learner, course } = await finishedCourse({ status });
    const cert = await issueCertificateIfEligible(learner.id, course.id);
    expect(cert).not.toBeNull();
    expect(cert!.certificateNumber).toMatch(NUMBER);
    expect(cert!.certificateNumber.split('-')[1]).toBe(String(new Date().getFullYear()));
    expect(cert).toMatchObject({ userId: learner.id, courseId: course.id, recipientName: 'Sarah Mitchell', courseTitleSnapshot: 'Advanced Leadership', revokedAt: null });
    expect(enqueueRender).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['REFUNDED', 100],
    ['PENDING', 100],
    ['FAILED', 100],
    ['PAID', 99],
    ['PAID', 0],
  ] as const)('not for a %s enrolment at %s%%', async (status, progress) => {
    const { learner, course } = await finishedCourse({ status, progress });
    await issueCertificateIfEligible(learner.id, course.id);
    expect(await certificatesOf(learner.id)).toHaveLength(0);
    expect(enqueueRender).not.toHaveBeenCalled();
  });

  it('not for someone who is not enrolled', async () => {
    const learner = await createUser();
    const course = await createCourse();
    expect(await issueCertificateIfEligible(learner.id, course.id)).toBeFalsy();
    expect(await certificatesOf(learner.id)).toHaveLength(0);
  });

  it('only one certificate per learner and course, however often or however many at once', async () => {
    const { learner, course } = await finishedCourse();
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => issueCertificateIfEligible(learner.id, course.id)));
    expect(results.filter((r) => r.status === 'rejected'), 'a simultaneous issue must not throw').toHaveLength(0);
    expect(await certificatesOf(learner.id)).toHaveLength(1);
    const again = await issueCertificateIfEligible(learner.id, course.id);
    expect(again!.id).toBe((await certificatesOf(learner.id))[0].id);
  });

  it('simultaneous issues render and email once: only the request that created it queues the render', async () => {
    const { learner, course } = await finishedCourse();
    const results = await Promise.all([1, 2, 3, 4].map(() => issueCertificateIfEligible(learner.id, course.id)));
    expect(new Set(results.map((c) => c!.id)).size).toBe(1);
    expect(enqueueRender).toHaveBeenCalledTimes(1);
  });

  it('the name and title on it are a snapshot: renaming the course or learner later does not change it', async () => {
    const { learner, course } = await finishedCourse();
    const cert = await issueCertificateIfEligible(learner.id, course.id);
    await prisma.course.update({ where: { id: course.id }, data: { title: 'Totally Different Title' } });
    await prisma.user.update({ where: { id: learner.id }, data: { name: 'Someone Else' } });
    expect(await prisma.certificate.findUniqueOrThrow({ where: { id: cert!.id } })).toMatchObject({ recipientName: 'Sarah Mitchell', courseTitleSnapshot: 'Advanced Leadership' });
  });

  describe('when the last module has an assessment', () => {
    const withAssessment = async () => {
      const f = await finishedCourse();
      await prisma.quiz.create({ data: { kind: 'MODULE_ASSESSMENT', moduleId: f.module.id, title: 'Final assessment' } });
      return f;
    };

    it('lesson completion alone is not enough', async () => {
      const { learner, course } = await withAssessment();
      expect(await issueCertificateIfEligible(learner.id, course.id)).toBeNull();
      expect(await certificatesOf(learner.id)).toHaveLength(0);
    });

    it('passing it, or an admin waiving it, is', async () => {
      for (const flag of ['assessmentPassedAt', 'waivedAt'] as const) {
        const { learner, course, module, enrolment } = await withAssessment();
        await prisma.moduleProgress.create({ data: { enrollmentId: enrolment.id, moduleId: module.id, [flag]: new Date() } });
        expect(await issueCertificateIfEligible(learner.id, course.id), flag).not.toBeNull();
      }
    });
  });
});

describe('issuing one by hand (admin)', () => {
  const issue = (who: TestUser | null, body: object) => {
    const req = request(app).post('/api/certificates');
    return (who ? req.set(bearer(who)) : req).send(body);
  };

  it('works with or without completion (it bypasses the completion rules), and can be back-dated', async () => {
    const learner = await createUser();
    const course = await createCourse();
    const res = await issue(admin, { userId: learner.id, courseId: course.id, issuedAt: '2024-03-15' });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const cert = (await certificatesOf(learner.id))[0];
    expect(cert.certificateNumber).toMatch(NUMBER);
    expect(cert.issuedAt.toISOString().slice(0, 10)).toBe('2024-03-15');
  });

  it('refuses a future or invalid date, an unknown learner or course, and a second certificate', async () => {
    const learner = await createUser();
    const course = await createCourse();
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    expect((await issue(admin, { userId: learner.id, courseId: course.id, issuedAt: tomorrow })).status).toBe(400);
    expect((await issue(admin, { userId: learner.id, courseId: course.id, issuedAt: 'not a date' })).status).toBe(400);
    expect((await issue(admin, { userId: 'nobody', courseId: course.id })).status).toBe(404);
    expect((await issue(admin, { userId: learner.id, courseId: 'nothing' })).status).toBe(404);
    expect(await certificatesOf(learner.id)).toHaveLength(0);

    expect((await issue(admin, { userId: learner.id, courseId: course.id })).status).toBeLessThan(300);
    expect((await issue(admin, { userId: learner.id, courseId: course.id })).status).toBe(409);
    expect(await certificatesOf(learner.id)).toHaveLength(1);
  });

  it('two admins issuing the same certificate at once: one succeeds, the other gets 409, never a 500', async () => {
    const learner = await createUser();
    const course = await createCourse();
    const results = await Promise.all([1, 2, 3].map(() => issue(admin, { userId: learner.id, courseId: course.id })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await certificatesOf(learner.id)).toHaveLength(1);
  });

  it('is admin-only', async () => {
    const learner = await createUser();
    const course = await createCourse();
    for (const who of [learner, await createUser({ role: 'FINANCE' }), null]) {
      expect((await issue(who, { userId: learner.id, courseId: course.id })).status).toBeGreaterThanOrEqual(401);
    }
    expect(await certificatesOf(learner.id)).toHaveLength(0);
  });
});

describe('revoking a certificate', () => {
  const issued = async () => {
    const f = await finishedCourse();
    const cert = (await issueCertificateIfEligible(f.learner.id, f.course.id))!;
    return { ...f, cert };
  };
  const revoke = (id: string, body: object, who: TestUser = admin) => request(app).patch(`/api/certificates/${id}/revoke`).set(bearer(who)).send(body);

  it('needs a reason of at most 500 characters, and records who and why', async () => {
    const { cert } = await issued();
    expect((await revoke(cert.id, {})).status).toBe(400);
    expect((await revoke(cert.id, { reason: '   ' })).status).toBe(400);
    expect((await revoke(cert.id, { reason: 'x'.repeat(501) })).status).toBe(400);
    expect((await revoke(cert.id, { reason: 12345 })).status).toBe(400);
    expect((await prisma.certificate.findUniqueOrThrow({ where: { id: cert.id } })).revokedAt).toBeNull();

    expect((await revoke(cert.id, { reason: 'Issued in error' })).status).toBe(200);
    expect(await prisma.certificate.findUniqueOrThrow({ where: { id: cert.id } })).toMatchObject({ revokedReason: 'Issued in error', revokedById: admin.id, revocationSource: 'MANUAL' });
    expect((await revoke(cert.id, { reason: 'Again' })).status).toBe(400);
  });

  it('only an admin can revoke', async () => {
    const { cert, learner } = await issued();
    expect((await revoke(cert.id, { reason: 'Mine to cancel' }, learner)).status).toBe(403);
    expect((await prisma.certificate.findUniqueOrThrow({ where: { id: cert.id } })).revokedAt).toBeNull();
  });

  it('after revoking: the learner loses it, the public check says REVOKED without naming anyone, and the number still exists', async () => {
    const { cert, learner } = await issued();
    await revoke(cert.id, { reason: 'Issued in error' });

    expect(JSON.stringify((await request(app).get('/api/certificates/me').set(bearer(learner))).body)).not.toContain(cert.id);
    const download = await request(app).get(`/api/certificates/${cert.id}/download`).set(bearer(learner));
    expect(download.status).toBe(404);

    const verify = await request(app).get(`/api/certificates/verify/${cert.certificateNumber}`);
    expect(verify.status).toBe(200);
    expect(JSON.stringify(verify.body)).toMatch(/REVOKED/);
    expect(JSON.stringify(verify.body)).not.toContain('Sarah Mitchell');
    expect(JSON.stringify(verify.body)).not.toContain(learner.email);

    expect((await request(app).get('/api/certificates/lookup').query({ number: cert.certificateNumber })).status).toBe(200);
    // An admin gets a marked copy, never the clean file.
    const adminCopy = await request(app).get(`/api/certificates/${cert.id}/download`).set(bearer(admin));
    expect(adminCopy.status).toBe(200);
    expect(adminCopy.headers['content-disposition']).toContain('REVOKED-');
  });

  it('a revoked certificate is not re-issued automatically', async () => {
    const { cert, learner, course } = await issued();
    await revoke(cert.id, { reason: 'Issued in error' });
    const again = await issueCertificateIfEligible(learner.id, course.id);
    expect(again!.id).toBe(cert.id);
    expect(again!.revokedAt).not.toBeNull();
    expect(await certificatesOf(learner.id)).toHaveLength(1);
  });
});

describe('checking a certificate', () => {
  it('a valid one shows the name, course and date, and nothing else about the learner', async () => {
    const { learner, course } = await finishedCourse();
    const cert = (await issueCertificateIfEligible(learner.id, course.id))!;
    const res = await request(app).get(`/api/certificates/verify/${cert.certificateNumber}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'VALID', certificateNumber: cert.certificateNumber, learnerName: 'Sarah Mitchell', courseTitle: 'Advanced Leadership' });
    expect(JSON.stringify(res.body)).not.toContain(learner.email);
    expect(JSON.stringify(res.body)).not.toContain(learner.id);
  });

  it('an unknown number is a 404, and the lookup only accepts the right format', async () => {
    expect((await request(app).get('/api/certificates/verify/ALL-2020-000000')).status).toBe(404);
    for (const number of ['', 'abc', 'ALL-2026-12345', 'ALL-26-123456', "ALL-2026-123456'; DROP TABLE users;--", 'all-2026-123456 ']) {
      expect((await request(app).get('/api/certificates/lookup').query({ number })).status, number).toBe(404);
    }
    expect((await request(app).get('/api/certificates/lookup')).status).toBe(404);
  });

  it('the lookup of a real number is case-insensitive and reveals only the number', async () => {
    const { learner, course } = await finishedCourse();
    const cert = (await issueCertificateIfEligible(learner.id, course.id))!;
    const res = await request(app).get('/api/certificates/lookup').query({ number: cert.certificateNumber.toLowerCase() });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ number: cert.certificateNumber });
  });
});
