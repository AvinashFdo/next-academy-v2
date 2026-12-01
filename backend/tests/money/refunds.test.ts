import request from 'supertest';
import Stripe from 'stripe';
import app from '../../src/app';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCourseAccess } from '../../src/services/courseAccess.service';
import { stripeFake } from '../setup/fakeStripe';
import { sentMail } from '../setup/mail';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, prisma, type TestUser } from '../helpers/db';
import {
  adminRefund, checkout, completedEvent, createCertificate, emailLogs, lastSession, mailCount, manualPending,
  postWebhook, purchase, refundEvent, refundThroughStripe, settledLogs,
} from '../helpers/payments';

afterAll(cleanupThisFile);
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

let admin: TestUser;
const getAdmin = async () => (admin ??= await createUser({ role: 'ADMIN' }));

/** A learner who has bought a $49.99 course (with lessons), through the real checkout and webhook. */
const bought = async (price = 49.99) => {
  const learner = await createUser();
  const course = await createCourse({ price });
  const { lessons } = await addLessons(course.id);
  const p = await purchase(learner, course.id);
  return { learner, course, lessons, ...p };
};

const txOf = (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id } });
const enrolmentOf = (userId: string, courseId: string) => prisma.enrollment.findUniqueOrThrow({ where: { userId_courseId: { userId, courseId } } });
const ledger = (transactionId: string) => prisma.refund.findMany({ where: { transactionId }, orderBy: { createdAt: 'asc' } });
const money = (n: unknown) => Number(n);

describe('the Refund button only asks Stripe', () => {
  it('sends the right amount, key and requester, and changes nothing until Stripe confirms', async () => {
    const a = await getAdmin();
    const { tx, piId } = await bought(49.99);
    const res = await adminRefund(a, tx.id);
    expect(res.status).toBe(202);
    expect(res.body.refund.amount).toBe(49.99);

    expect(stripeFake.calls.refundCreate).toHaveLength(1);
    const { params, options } = stripeFake.calls.refundCreate[0];
    expect(params).toMatchObject({ payment_intent: piId, amount: 4999, metadata: { requestedBy: a.id, transactionId: tx.id } });
    expect(options?.idempotencyKey).toBe(`refund_${tx.id}_4999_0_0`);

    // Nothing is written by the button itself.
    expect((await txOf(tx.id)).status).toBe('COMPLETED');
    expect(await ledger(tx.id)).toHaveLength(0);
  });

  it('a request with no body at all means "refund what is left"', async () => {
    const a = await getAdmin();
    const { tx } = await bought(30);
    const res = await request(app).post(`/api/finance/transactions/${tx.id}/refund`).set(bearer(a));
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    expect(stripeFake.calls.refundCreate[0].params.amount).toBe(3000);
  });

  it('a double click uses the same idempotency key, so Stripe makes at most one refund', async () => {
    const a = await getAdmin();
    const { tx } = await bought();
    await adminRefund(a, tx.id, { amount: 10 });
    await adminRefund(a, tx.id, { amount: 10 });
    const keys = stripeFake.calls.refundCreate.map((c) => c.options?.idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
  });

  it('refuses what cannot be refunded, without calling Stripe', async () => {
    const a = await getAdmin();
    const { tx } = await bought(20);
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ amount: 20.01 }, /cannot be more than/],
      [{ amount: 0 }, /greater than zero/],
      [{ amount: -5 }, /greater than zero/],
      [{ amount: '10' }, /greater than zero/],
      [{ reason: 'because' }, /Reason must be one of/],
    ];
    for (const [body, message] of cases) {
      const res = await adminRefund(a, tx.id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error).toMatch(message);
    }
    expect(stripeFake.calls.refundCreate).toHaveLength(0);
  });

  it('only an admin can refund: finance, learners and guests cannot', async () => {
    const { learner, tx } = await bought();
    const finance = await createUser({ role: 'FINANCE' });
    expect((await adminRefund(finance, tx.id)).status).toBe(403);
    expect((await adminRefund(learner, tx.id)).status).toBe(403);
    const guest = await (await import('supertest')).default((await import('../../src/app')).default).post(`/api/finance/transactions/${tx.id}/refund`).send({});
    expect(guest.status).toBe(401);
    expect(stripeFake.calls.refundCreate).toHaveLength(0);
  });

  it('refuses a payment that is pending, flagged as a mismatch, already refunded, or unknown', async () => {
    const a = await getAdmin();
    const learner = await createUser();
    const course = await createCourse();
    await checkout(learner, course.id);
    const pending = await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id } });
    expect((await adminRefund(a, pending.id)).status).toBe(400);

    const mismatched = await createUser();
    await checkout(mismatched, course.id);
    await postWebhook(completedEvent(lastSession().id, { amount: 5 }));
    const flagged = await prisma.transaction.findFirstOrThrow({ where: { userId: mismatched.id } });
    expect(flagged.reviewReason).toBe('AMOUNT_MISMATCH');
    expect((await adminRefund(a, flagged.id)).status).toBe(400);

    const { tx, piId } = await bought();
    await refundThroughStripe(a, tx, piId);
    const again = await adminRefund(a, tx.id);
    expect(again.status).toBe(400);
    expect(again.body.error).toMatch(/already been fully refunded/);

    expect((await adminRefund(a, 'no-such-transaction')).status).toBe(404);
    expect(stripeFake.calls.refundCreate).toHaveLength(1); // only the one real refund above
  });

  it('turns a Stripe refusal into a clear 400', async () => {
    const a = await getAdmin();
    const { tx } = await bought();
    stripeFake.failNext.refundCreate = new Stripe.errors.StripeInvalidRequestError({ message: 'Charge has already been refunded', type: 'invalid_request_error' } as never);
    const res = await adminRefund(a, tx.id);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Stripe could not refund this payment');
  });
});

describe('a full refund', () => {
  it('takes the access away, revokes the certificate, and records one ledger row', async () => {
    const a = await getAdmin();
    const { learner, course, tx, piId } = await bought(49.99);
    await createCertificate(learner.id, course.id);

    await refundThroughStripe(a, tx, piId);

    const after = await txOf(tx.id);
    expect(after.status).toBe('REFUNDED');
    expect(after.refundedAt).not.toBeNull();
    expect(money(after.amountRefunded)).toBe(49.99);
    expect((await enrolmentOf(learner.id, course.id)).paymentStatus).toBe('REFUNDED');
    expect(await getCourseAccess(learner.id, course.id)).toBeNull();

    const cert = await prisma.certificate.findFirstOrThrow({ where: { userId: learner.id } });
    expect(cert.revokedAt).not.toBeNull();
    expect(cert.revocationSource).toBe('REFUND');

    const rows = await ledger(tx.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'SUCCEEDED', currency: 'USD', initiatedById: a.id });
    expect(money(rows[0].amount)).toBe(49.99);
  });

  it('emails the learner once, when the refund succeeds', async () => {
    const a = await getAdmin();
    const { learner, tx, piId } = await bought();
    await refundThroughStripe(a, tx, piId);
    // one receipt + one refund confirmation
    expect(await mailCount(learner.email, 2)).toBe(2);
    expect(await emailLogs({ template: 'refund-confirmation', toEmail: learner.email })).toHaveLength(1);
  });

  it('a refund that is still pending does not take access or send the email yet', async () => {
    const a = await getAdmin();
    stripeFake.newRefundStatus = 'pending';
    const { learner, tx, piId } = await bought();
    await refundThroughStripe(a, tx, piId);
    const rows = await ledger(tx.id);
    expect(rows[0].status).toBe('PENDING');
    // Pending money counts as going back, so the payment shows as refunded in full.
    expect((await txOf(tx.id)).status).toBe('REFUNDED');
    expect(await emailLogs({ template: 'refund-confirmation', toEmail: learner.email })).toHaveLength(0);
  });
});

describe('a partial refund', () => {
  it('records it, keeps the access and the certificate, and says how much is left', async () => {
    const a = await getAdmin();
    const { learner, course, tx, piId } = await bought(49.99);
    await createCertificate(learner.id, course.id);

    await refundThroughStripe(a, tx, piId, { amount: 10 });

    const after = await txOf(tx.id);
    expect(after.status).toBe('COMPLETED');
    expect(after.refundedAt).toBeNull();
    expect(money(after.amountRefunded)).toBe(10);
    expect(await getCourseAccess(learner.id, course.id)).not.toBeNull();
    expect((await prisma.certificate.findFirstOrThrow({ where: { userId: learner.id } })).revokedAt).toBeNull();
    const rows = await ledger(tx.id);
    expect(rows).toHaveLength(1);
    expect(money(rows[0].amount)).toBe(10);

    await mailCount(learner.email, 2);
    const refundMail = sentMail.filter((m) => m.to === learner.email).at(-1)!;
    expect(`${refundMail.html} ${refundMail.text}`).toContain('39.99');
  });
});

describe('a partial refund, then the rest', () => {
  it('ends access only when the total reaches the full amount; one ledger row and one email per refund', async () => {
    const a = await getAdmin();
    const { learner, course, tx, piId } = await bought(49.99);

    await refundThroughStripe(a, tx, piId, { amount: 10 });
    expect((await txOf(tx.id)).status).toBe('COMPLETED');
    expect(await getCourseAccess(learner.id, course.id)).not.toBeNull();

    // The remaining amount is what is left, not the original price.
    await refundThroughStripe(a, tx, piId);
    expect(stripeFake.calls.refundCreate[1].params.amount).toBe(3999);

    const after = await txOf(tx.id);
    expect(after.status).toBe('REFUNDED');
    expect(money(after.amountRefunded)).toBe(49.99);
    expect(await getCourseAccess(learner.id, course.id)).toBeNull();
    expect(await ledger(tx.id)).toHaveLength(2);

    // receipt + two refund confirmations, one per Stripe refund
    expect(await mailCount(learner.email, 3)).toBe(3);
    expect(await emailLogs({ template: 'refund-confirmation', toEmail: learner.email })).toHaveLength(2);
  });

  it('cannot refund more than the whole across several refunds', async () => {
    const a = await getAdmin();
    const { tx, piId } = await bought(20);
    await refundThroughStripe(a, tx, piId, { amount: 15 });
    const res = await adminRefund(a, tx.id, { amount: 5.01 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/5\.00 still refundable/);
  });
});

describe('a failed refund', () => {
  it('after a full refund, restores the access and the certificate and flags the payment', async () => {
    const a = await getAdmin();
    const finance = await createUser({ role: 'FINANCE' });
    const { learner, course, tx, piId } = await bought();
    await createCertificate(learner.id, course.id);
    await refundThroughStripe(a, tx, piId);
    expect(await getCourseAccess(learner.id, course.id)).toBeNull();

    // The bank bounces it.
    const refund = stripeFake.refunds[0];
    stripeFake.setRefundStatus(refund.id, 'failed', 'insufficient_funds');
    const res = await postWebhook(refundEvent(piId, 'refund.updated'));
    expect(res.status).toBe(200);

    const after = await txOf(tx.id);
    expect(after.status).toBe('COMPLETED');
    expect(after.refundedAt).toBeNull();
    expect(money(after.amountRefunded)).toBe(0);
    expect(after.reviewReason).toBe('REFUND_FAILED');
    expect(after.reviewedAt).toBeNull();
    expect((await enrolmentOf(learner.id, course.id)).paymentStatus).toBe('PAID');
    expect(await getCourseAccess(learner.id, course.id)).not.toBeNull();
    const cert = await prisma.certificate.findFirstOrThrow({ where: { userId: learner.id } });
    expect(cert.revokedAt).toBeNull();
    expect(cert.revocationSource).toBeNull();
    expect((await ledger(tx.id))[0].status).toBe('FAILED');

    await mailCount(finance.email, 1);
    expect(await settledLogs({ template: 'finance-alert', toEmail: finance.email, keyStartsWith: `finance-alert:${tx.id}:` }, 1)).toHaveLength(1);
  });

  it('only restores certificates revoked because of the refund, never an admin\'s own revocation', async () => {
    const a = await getAdmin();
    const { learner, course, tx, piId } = await bought();
    await createCertificate(learner.id, course.id, { revoked: 'MANUAL' });
    await refundThroughStripe(a, tx, piId);
    stripeFake.setRefundStatus(stripeFake.refunds[0].id, 'failed');
    await postWebhook(refundEvent(piId, 'refund.updated'));
    const cert = await prisma.certificate.findFirstOrThrow({ where: { userId: learner.id } });
    expect(cert.revokedAt).not.toBeNull();
    expect(cert.revocationSource).toBe('MANUAL');
  });

  it('one that never succeeded changes no access, sends the learner nothing and alerts finance once', async () => {
    const a = await getAdmin();
    const finance = await createUser({ role: 'FINANCE' });
    stripeFake.newRefundStatus = 'failed';
    const { learner, course, tx, piId } = await bought();
    await refundThroughStripe(a, tx, piId);

    const after = await txOf(tx.id);
    expect(after.status).toBe('COMPLETED');
    expect(after.reviewReason).toBe('REFUND_FAILED');
    expect(money(after.amountRefunded)).toBe(0);
    expect(await getCourseAccess(learner.id, course.id)).not.toBeNull();
    expect(await emailLogs({ template: 'refund-confirmation', toEmail: learner.email })).toHaveLength(0);
    await mailCount(finance.email, 1);
    expect(await settledLogs({ template: 'finance-alert', toEmail: finance.email, keyStartsWith: `finance-alert:${tx.id}:` }, 1)).toHaveLength(1);

    // Redelivering the failure does not alert again.
    await postWebhook(refundEvent(piId, 'refund.updated'));
    expect(await settledLogs({ template: 'finance-alert', toEmail: finance.email, keyStartsWith: `finance-alert:${tx.id}:` }, 1)).toHaveLength(1);
  });
});

describe('refunding a duplicate payment', () => {
  it('keeps the access that the first payment gave, and uses the duplicate wording', async () => {
    const a = await getAdmin();
    const learner = await createUser();
    const course = await createCourse({ price: 30 });
    await addLessons(course.id);
    const first = await purchase(learner, course.id);
    await createCertificate(learner.id, course.id);

    const { tx: second, session } = await manualPending(learner, course);
    const paid = completedEvent(session.id);
    await postWebhook(paid);
    const secondPi = (paid.data.object as { payment_intent: string }).payment_intent;
    expect((await txOf(second.id)).reviewReason).toBe('DUPLICATE_PAYMENT');

    await refundThroughStripe(a, second, secondPi);

    expect((await txOf(second.id)).status).toBe('REFUNDED');
    expect((await txOf(first.tx.id)).status).toBe('COMPLETED');
    const enrolment = await enrolmentOf(learner.id, course.id);
    expect(enrolment.paymentStatus).toBe('PAID');
    expect(enrolment.stripePaymentIntentId).toBe(first.piId);
    expect(await getCourseAccess(learner.id, course.id)).not.toBeNull();
    expect((await prisma.certificate.findFirstOrThrow({ where: { userId: learner.id } })).revokedAt).toBeNull();

    // receipt for the first payment + the refund confirmation, and nothing that says access ended
    expect(await mailCount(learner.email, 2)).toBe(2);
    const mail = sentMail.filter((m) => m.to === learner.email).at(-1)!;
    expect(`${mail.subject} ${mail.text}`.toLowerCase()).not.toContain('access has ended');
  });
});

describe('the ledger has one row per refund, however often Stripe tells us', () => {
  it('different events for the same refund, and a replay, add nothing', async () => {
    const a = await getAdmin();
    const { learner, tx, piId } = await bought();
    await adminRefund(a, tx.id, { amount: 10 });
    const first = refundEvent(piId, 'charge.refunded');
    expect((await postWebhook(first)).body.result).toBe('processed');
    // Stripe also sends refund.created / refund.updated for the same refund.
    expect((await postWebhook(refundEvent(piId, 'refund.created'))).body.result).toBe('processed');
    expect((await postWebhook(refundEvent(piId, 'refund.updated'))).body.result).toBe('processed');
    expect((await postWebhook(first)).body.result).toBe('duplicate');

    expect(await ledger(tx.id)).toHaveLength(1);
    expect(money((await txOf(tx.id)).amountRefunded)).toBe(10);
    expect(await mailCount(learner.email, 2)).toBe(2);
    expect(await emailLogs({ template: 'refund-confirmation', toEmail: learner.email })).toHaveLength(1);
  });

  it('a refund made in the Stripe dashboard (no admin involved) is recorded the same way', async () => {
    const { tx, piId } = await bought(40);
    stripeFake.addRefund(piId, { amount: 4000, status: 'succeeded' });
    await postWebhook(refundEvent(piId));
    const rows = await ledger(tx.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].initiatedById).toBeNull();
    expect((await txOf(tx.id)).status).toBe('REFUNDED');
  });

  it('a refund event for a payment we do not know: retried when recent, ignored when old', async () => {
    const recent = refundEvent('pi_unknown_recent', 'charge.refunded');
    expect((await postWebhook(recent)).status).toBe(500);

    const old = refundEvent('pi_unknown_old', 'charge.refunded');
    (old as { created: number }).created = Math.floor(Date.now() / 1000) - 3600;
    const res = await postWebhook(old);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('ignored');
  });

  it('Stripe being unreachable while reading refunds: nothing written and 500', async () => {
    const a = await getAdmin();
    const { tx, piId } = await bought();
    await adminRefund(a, tx.id, { amount: 5 });
    const event = refundEvent(piId);
    stripeFake.failNext.refundList = new Error('network down');
    expect((await postWebhook(event)).status).toBe(500);
    expect(await ledger(tx.id)).toHaveLength(0);
    expect(await prisma.stripeEvent.count({ where: { id: event.id } })).toBe(0);
    expect((await postWebhook(event)).status).toBe(200);
    expect(await ledger(tx.id)).toHaveLength(1);
  });
});

describe('buying again after a refund', () => {
  it('re-enrols on the same row, keeps progress, restores a refund-revoked certificate, and sends one receipt per purchase', async () => {
    const a = await getAdmin();
    const { learner, course, lessons, tx, piId } = await bought(49.99);
    await prisma.lessonProgress.create({ data: { userId: learner.id, lessonId: lessons[0].id, courseId: course.id, completed: true, completedAt: new Date() } });
    await createCertificate(learner.id, course.id);
    const original = await enrolmentOf(learner.id, course.id);

    await refundThroughStripe(a, tx, piId);
    expect(await getCourseAccess(learner.id, course.id)).toBeNull();

    const again = await purchase(learner, course.id);
    expect(again.tx.id).not.toBe(tx.id);
    expect(again.piId).not.toBe(piId);

    const enrolment = await enrolmentOf(learner.id, course.id);
    expect(enrolment.id).toBe(original.id);
    expect(enrolment.paymentStatus).toBe('PAID');
    expect(enrolment.stripePaymentIntentId).toBe(again.piId);
    expect(enrolment.progress).toBeGreaterThan(0);
    expect(await getCourseAccess(learner.id, course.id)).not.toBeNull();
    expect((await prisma.certificate.findFirstOrThrow({ where: { userId: learner.id } })).revokedAt).toBeNull();

    // The old payment stays refunded; the new one is its own paid transaction.
    expect((await txOf(tx.id)).status).toBe('REFUNDED');
    expect((await txOf(again.tx.id)).status).toBe('COMPLETED');
    expect((await txOf(again.tx.id)).reviewReason).toBeNull();

    // Refunding the OLD payment again must not remove the access the new payment gave.
    await postWebhook(refundEvent(piId, 'refund.updated'));
    expect(await getCourseAccess(learner.id, course.id)).not.toBeNull();

    // two receipts (one per purchase) + one refund confirmation
    expect(await mailCount(learner.email, 3)).toBe(3);
    expect(await emailLogs({ template: 'purchase-receipt', toEmail: learner.email })).toHaveLength(2);
  });

  it('an admin\'s own certificate revocation is not undone by buying again', async () => {
    const a = await getAdmin();
    const { learner, course, tx, piId } = await bought();
    await createCertificate(learner.id, course.id, { revoked: 'MANUAL' });
    await refundThroughStripe(a, tx, piId);
    await purchase(learner, course.id);
    const cert = await prisma.certificate.findFirstOrThrow({ where: { userId: learner.id } });
    expect(cert.revokedAt).not.toBeNull();
    expect(cert.revocationSource).toBe('MANUAL');
  });

  it('a complimentary enrolment is not affected by a refund of some other payment', async () => {
    const a = await getAdmin();
    const { learner, course, tx, piId } = await bought();
    await prisma.enrollment.update({ where: { userId_courseId: { userId: learner.id, courseId: course.id } }, data: { paymentStatus: 'COMPLIMENTARY', stripePaymentIntentId: null } });
    await refundThroughStripe(a, tx, piId);
    expect((await enrolmentOf(learner.id, course.id)).paymentStatus).toBe('COMPLIMENTARY');
    expect(await getCourseAccess(learner.id, course.id)).not.toBeNull();
  });
});

describe('a currency with no decimal places (JPY): amounts are not divided by 100', () => {
  afterEach(() => {
    process.env.PAYMENT_CURRENCY = 'USD';
  });

  it('the partial-refund email shows 500 and 1,000 left, not 5 and 1,495', async () => {
    process.env.PAYMENT_CURRENCY = 'JPY';
    const a = await getAdmin();
    const { learner, tx, piId } = await bought(1500);
    expect(tx.currency).toBe('JPY');
    expect(money(tx.amount)).toBe(1500);

    await refundThroughStripe(a, tx, piId, { amount: 500 });
    expect(stripeFake.calls.refundCreate[0].params.amount).toBe(500); // whole yen, not x100
    const after = await txOf(tx.id);
    expect(money(after.amountRefunded)).toBe(500);
    expect(after.status).toBe('COMPLETED');

    await mailCount(learner.email, 2);
    const mail = sentMail.filter((m) => m.to === learner.email).at(-1)!;
    const text = `${mail.subject} ${mail.html} ${mail.text}`;
    expect(text).toContain('¥500');
    expect(text).toContain('¥1,000');
    expect(text).not.toMatch(/¥5(?![\d,])/);
    expect(text).not.toContain('¥1,495');
  });

  it('the rest of the refund shows the right total, and a failed refund alert names the right amount', async () => {
    process.env.PAYMENT_CURRENCY = 'JPY';
    const a = await getAdmin();
    const finance = await createUser({ role: 'FINANCE' });
    stripeFake.newRefundStatus = 'failed';
    const { tx, piId } = await bought(1500);
    await refundThroughStripe(a, tx, piId, { amount: 700 });

    const logs = await settledLogs({ template: 'finance-alert', toEmail: finance.email, keyStartsWith: `finance-alert:${tx.id}:` }, 1);
    expect(logs).toHaveLength(1);
    const alert = sentMail.filter((m) => m.to === finance.email).find((m) => (m.html ?? '').includes(tx.orderRef))!;
    expect(`${alert.html} ${alert.text}`).toContain('¥700');
    expect(`${alert.html} ${alert.text}`).not.toMatch(/¥7(?![\d,])/);
  });
});
