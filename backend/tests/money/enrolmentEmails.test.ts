import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { queuePurchaseReceipt, queueRefundConfirmation, queueEnrolmentConfirmation } from '../../src/services/purchaseEmails';
import { sentMail } from '../setup/mail';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, enrol, prisma, type TestUser } from '../helpers/db';
import { checkout, emailLogs, mailCount, settledLogs } from '../helpers/payments';

afterAll(cleanupThisFile);
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.PUBLIC_API_URL;
});

const body = (to: string) => {
  const mail = sentMail.filter((m) => m.to === to).at(-1)!;
  return `${mail.subject} ${mail.html} ${mail.text}`;
};
const freeCourse = async (lessons = 2, title = 'A Free Course') => {
  const course = await createCourse({ type: 'FREE', title });
  await addLessons(course.id, lessons);
  return course;
};
const selfEnrol = (user: TestUser, courseId: string) => request(app).post('/api/enrollments').set(bearer(user)).send({ courseId });
const grant = (admin: TestUser, userId: string, courseId: string) => request(app).post('/api/enrollments/admin').set(bearer(admin)).send({ userId, courseId });

describe('enrolling in a free course', () => {
  it('sends one confirmation, worded for a free course, with a link to start learning', async () => {
    const learner = await createUser({ name: 'Priya Raman' });
    const course = await freeCourse(2, 'Intro to Testing');
    const res = await selfEnrol(learner, course.id);
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);

    expect(await mailCount(learner.email, 1)).toBe(1);
    const text = body(learner.email);
    expect(text).toContain("You're enrolled in Intro to Testing");
    expect(text).toContain('FREE COURSE');
    expect(text).toContain('Priya');
    expect(text).toContain('Free');
    expect(text).toContain('2 lessons');
    expect(text).toContain(`/learner/courses/${course.id}/learn`);
    expect(text).not.toContain('COMPLIMENTARY');
    expect(await emailLogs({ template: 'enrolment-confirmation', toEmail: learner.email })).toHaveLength(1);
    expect(await emailLogs({ template: 'purchase-receipt', toEmail: learner.email })).toHaveLength(0);
  });

  it('says "1 lesson" for a one-lesson course', async () => {
    const learner = await createUser();
    const course = await freeCourse(1);
    await selfEnrol(learner, course.id);
    await mailCount(learner.email, 1);
    expect(body(learner.email)).toContain('1 lesson');
    expect(body(learner.email)).not.toContain('1 lessons');
  });

  it('enrolling a second time is refused and sends no second email', async () => {
    const learner = await createUser();
    const course = await freeCourse();
    await selfEnrol(learner, course.id);
    expect((await selfEnrol(learner, course.id)).status).toBe(409);
    expect(await mailCount(learner.email, 1)).toBe(1);
  });

  it('staff accounts and paid courses are refused and send nothing', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const free = await freeCourse();
    expect((await selfEnrol(admin, free.id)).status).toBe(403);

    const learner = await createUser();
    const paid = await createCourse({ price: 20 });
    expect((await selfEnrol(learner, paid.id)).status).toBe(400);
    const draft = await createCourse({ type: 'FREE', status: 'DRAFT' });
    expect((await selfEnrol(learner, draft.id)).status).toBe(400);
    expect(await mailCount(learner.email, 0)).toBe(0);
    expect(await mailCount(admin.email, 0)).toBe(0);
  });
});

describe('an admin giving access (complimentary)', () => {
  it('a paid course: COMPLIMENTARY, no transaction, one confirmation worded for complimentary access', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const learner = await createUser({ name: 'Marcus Webb' });
    const course = await createCourse({ price: 99, title: 'Advanced Leadership' });
    await addLessons(course.id, 3);

    const res = await grant(admin, learner.id, course.id);
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const row = await prisma.enrollment.findUniqueOrThrow({ where: { userId_courseId: { userId: learner.id, courseId: course.id } } });
    expect(row).toMatchObject({ paymentStatus: 'COMPLIMENTARY', grantedById: admin.id });
    expect(await prisma.transaction.count({ where: { userId: learner.id } })).toBe(0);

    expect(await mailCount(learner.email, 1)).toBe(1);
    const text = body(learner.email);
    expect(text).toContain("You're enrolled in Advanced Leadership");
    expect(text).toContain('COMPLIMENTARY ACCESS');
    expect(text).toContain('Marcus');
    expect(text).toContain('Lifetime access');
    expect(text).toContain('3 lessons');
    expect(text).not.toContain('FREE COURSE');
    expect(text).toContain('nothing to pay');
  });

  it('a free course: the enrolment is FREE and the learner is still told they were enrolled by the team', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const learner = await createUser();
    const course = await freeCourse();
    expect((await grant(admin, learner.id, course.id)).status).toBeLessThan(300);
    expect((await prisma.enrollment.findUniqueOrThrow({ where: { userId_courseId: { userId: learner.id, courseId: course.id } } })).paymentStatus).toBe('FREE');
    expect(await mailCount(learner.email, 1)).toBe(1);
    expect(body(learner.email)).toContain('COMPLIMENTARY ACCESS');
  });

  it('giving access again after a refund re-enrols on the same row and sends a fresh confirmation', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const learner = await createUser();
    const course = await createCourse({ price: 30 });
    const original = await enrol(learner.id, course.id, 'REFUNDED');
    expect((await grant(admin, learner.id, course.id)).status).toBeLessThan(300);
    const row = await prisma.enrollment.findUniqueOrThrow({ where: { userId_courseId: { userId: learner.id, courseId: course.id } } });
    expect(row.id).toBe(original.id);
    expect(row.paymentStatus).toBe('COMPLIMENTARY');
    expect(await mailCount(learner.email, 1)).toBe(1);
  });

  it('is refused (and sends nothing) for someone who already has access, a staff account, or an unknown user', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const course = await createCourse({ price: 30 });
    const has = await createUser();
    await enrol(has.id, course.id, 'PAID');
    expect((await grant(admin, has.id, course.id)).status).toBe(409);
    const staff = await createUser({ role: 'FINANCE' });
    expect((await grant(admin, staff.id, course.id)).status).toBe(400);
    expect((await grant(admin, 'no-such-user', course.id)).status).toBe(404);
    expect((await grant(admin, has.id, 'no-such-course')).status).toBe(404);
    expect(await mailCount(has.email, 0)).toBe(0);
    expect(await mailCount(staff.email, 0)).toBe(0);
  });

  it('only admins can give access', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 30 });
    for (const who of [learner, await createUser({ role: 'FINANCE' })]) {
      expect((await grant(who, learner.id, course.id)).status).toBe(403);
    }
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(0);
  });
});

describe('the course picture in the email is always an absolute address', () => {
  const picture = async (thumbnail: string | null) => {
    const learner = await createUser();
    const course = await freeCourse();
    await prisma.course.update({ where: { id: course.id }, data: { thumbnail } });
    await selfEnrol(learner, course.id);
    await mailCount(learner.email, 1);
    return sentMail.filter((m) => m.to === learner.email).at(-1)!.html ?? '';
  };

  it('an https address is kept as it is', async () => {
    expect(await picture('https://cdn.test.invalid/pics/course.png')).toContain('https://cdn.test.invalid/pics/course.png');
  });

  it('a stored upload path is turned into an address on the API (localhost outside production)', async () => {
    expect(await picture('/uploads/thumbnails/abc.png')).toContain('http://localhost:5000/uploads/thumbnails/abc.png');
  });

  it('PUBLIC_API_URL is used when it is set, with no doubled slash', async () => {
    process.env.PUBLIC_API_URL = 'https://api.test.invalid/';
    expect(await picture('uploads/thumbnails/abc.png')).toContain('https://api.test.invalid/uploads/thumbnails/abc.png');
  });

  it('in production with no PUBLIC_API_URL a stored path cannot be made absolute, so there is no picture rather than a broken one', async () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const html = await picture('/uploads/thumbnails/abc.png');
      expect(html).not.toContain('/uploads/thumbnails/abc.png');
      expect(html).toContain('Welcome to');
    } finally {
      process.env.NODE_ENV = before;
    }
  });

  it('outside production the local address uses PORT when it is set', async () => {
    process.env.PORT = '5099';
    try {
      expect(await picture('/uploads/thumbnails/abc.png')).toContain('http://localhost:5099/uploads/thumbnails/abc.png');
    } finally {
      delete process.env.PORT;
    }
  });

  it('no thumbnail: no picture, and the email still goes out', async () => {
    const html = await picture(null);
    expect(html).not.toContain('/uploads/thumbnails');
    expect(html).toContain('Welcome to');
  });
});

describe('a failure while preparing an email never breaks the action that caused it', () => {
  it('enrolment confirmation: an unknown learner or course sends nothing and does not throw', async () => {
    const learner = await createUser();
    const course = await freeCourse();
    await expect(queueEnrolmentConfirmation('no-such-user', course.id, 'free')).resolves.toBeUndefined();
    await expect(queueEnrolmentConfirmation(learner.id, 'no-such-course', 'free')).resolves.toBeUndefined();
    expect(await mailCount(learner.email, 0)).toBe(0);
  });

  it('enrolment confirmation: a database error is logged, not thrown', async () => {
    const learner = await createUser();
    const course = await freeCourse();
    vi.spyOn(prisma.user, 'findUnique').mockRejectedValueOnce(new Error('database unavailable'));
    await expect(queueEnrolmentConfirmation(learner.id, course.id, 'complimentary')).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
    expect(await mailCount(learner.email, 0)).toBe(0);
  });

  it('purchase receipt: sent only for a COMPLETED transaction (not pending, failed, or unknown)', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 20 });
    await addLessons(course.id, 1);
    await checkout(learner, course.id);
    const pending = await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id } });
    await queuePurchaseReceipt(pending.id);
    await prisma.transaction.update({ where: { id: pending.id }, data: { status: 'FAILED' } });
    await queuePurchaseReceipt(pending.id);
    await queuePurchaseReceipt('no-such-transaction');
    expect(await mailCount(learner.email, 0)).toBe(0);
    expect(await emailLogs({ template: 'purchase-receipt', toEmail: learner.email })).toHaveLength(0);
  });

  it('purchase receipt: a database error is logged, not thrown', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 20 });
    await checkout(learner, course.id);
    const tx = await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id } });
    vi.spyOn(prisma.transaction, 'findUnique').mockRejectedValueOnce(new Error('database unavailable'));
    await expect(queuePurchaseReceipt(tx.id)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });

  it('refund confirmation: an unknown transaction sends nothing, a database error is logged, not thrown', async () => {
    const notice = { stripeRefundId: 're_x', transactionId: 'no-such-transaction', amountMinor: 500, cumulativeMinor: 500, createdAt: new Date(), endedAccess: false };
    await expect(queueRefundConfirmation(notice)).resolves.toBeUndefined();

    vi.spyOn(prisma.transaction, 'findUnique').mockRejectedValueOnce(new Error('database unavailable'));
    await expect(queueRefundConfirmation({ ...notice, transactionId: 'whatever' })).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
    expect(await emailLogs({ template: 'refund-confirmation', keyStartsWith: 'refund-confirmation:re_x' })).toHaveLength(0);
    await settledLogs({ template: 'refund-confirmation', keyStartsWith: 'refund-confirmation:re_x' }, 0);
  });
});

describe('a receipt copy for an old payment that has no payment date', () => {
  it('falls back to the date the checkout was made', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 20 });
    await addLessons(course.id, 1);
    const tx = await prisma.transaction.create({
      data: {
        userId: learner.id, courseId: course.id, orderRef: `ALL-NODT-${Math.floor(Math.random() * 9000 + 1000)}`,
        stripeCheckoutSessionId: `cs_nodate_${Date.now()}`, stripePaymentIntentId: `pi_nodate_${Date.now()}`,
        originalAmount: 20, discountAmount: 0, amount: 20, currency: 'USD', status: 'COMPLETED', receiptEmail: learner.email,
        paidAt: null, createdAt: new Date('2025-03-14T12:00:00Z'),
      },
    });
    const res = await request(app).post(`/api/payments/me/${tx.id}/email-receipt`).set(bearer(learner));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await mailCount(learner.email, 1)).toBe(1);
    expect(body(learner.email)).toContain('14 Mar 2025');
  });
});
