import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { stripeFake, signPayload } from '../setup/fakeStripe';
import { sentMail } from '../setup/mail';
import { addLessons, cleanupThisFile, createCourse, createUser, prisma, type TestUser } from '../helpers/db';
import {
  checkout, completedEvent, emailLogs, evt, lastSession, mailCount, manualPending, paymentIntentOf,
  postWebhook, purchase, settledLogs, transactionForSession,
} from '../helpers/payments';

afterAll(cleanupThisFile);
beforeEach(() => {
  // Failures are provoked on purpose below; keep their expected log lines out of the report.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

/** A learner with a started (unpaid) checkout. */
const started = async (price = 49.99) => {
  const learner = await createUser();
  const course = await createCourse({ price });
  await addLessons(course.id);
  expect((await checkout(learner, course.id)).status).toBe(200);
  const session = lastSession();
  return { learner, course, session, tx: await transactionForSession(session.id) };
};

const enrolments = (userId: string) => prisma.enrollment.findMany({ where: { userId } });
const eventRows = (id: string) => prisma.stripeEvent.count({ where: { id } });

describe('the signature is checked first', () => {
  it('rejects a request with no Stripe-Signature header', async () => {
    const { session } = await started();
    const event = completedEvent(session.id);
    const res = await postWebhook(event, { signature: null });
    expect(res.status).toBe(400);
    expect(await eventRows(event.id)).toBe(0);
  });

  it('rejects a signature made with the wrong secret', async () => {
    const { learner, session } = await started();
    const event = completedEvent(session.id);
    const res = await postWebhook(event, { secret: 'whsec_somebody_elses' });
    expect(res.status).toBe(400);
    expect(await enrolments(learner.id)).toHaveLength(0);
    expect(await eventRows(event.id)).toBe(0);
  });

  it('rejects a body changed after signing (for instance a lower amount)', async () => {
    const { learner, session } = await started();
    const event = completedEvent(session.id);
    const payload = JSON.stringify(event);
    const signature = signPayload(payload);
    const tampered = payload.replace('"payment_status":"paid"', '"payment_status":"paid" ').replace(String(session.amount_total), '1');
    const res = await postWebhook(tampered, { signature });
    expect(res.status).toBe(400);
    expect(await enrolments(learner.id)).toHaveLength(0);
  });

  it('rejects an old signature (replay outside the tolerance window)', async () => {
    const { learner, session } = await started();
    const event = completedEvent(session.id);
    const tenMinutesAgo = Math.floor(Date.now() / 1000) - 600;
    const res = await postWebhook(event, { timestamp: tenMinutesAgo });
    expect(res.status).toBe(400);
    expect(await enrolments(learner.id)).toHaveLength(0);
  });

  it('rejects garbage', async () => {
    expect((await postWebhook('not json at all', { signature: 'garbage' })).status).toBe(400);
    expect((await postWebhook('{}', { signature: 't=1,v1=00' })).status).toBe(400);
  });

  it('accepts the same event once it is correctly signed', async () => {
    const { session } = await started();
    expect((await postWebhook(completedEvent(session.id))).status).toBe(200);
  });
});

describe('a valid payment enrols exactly once', () => {
  it('completes the transaction, enrols the learner and records the card', async () => {
    const { learner, course, session } = await started(49.99);
    const event = completedEvent(session.id);
    const res = await postWebhook(event);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, result: 'processed' });

    const tx = await transactionForSession(session.id);
    expect(tx.status).toBe('COMPLETED');
    expect(tx.paidAt).not.toBeNull();
    expect(tx.stripePaymentIntentId).toBe(paymentIntentOf(event));
    expect(tx.cardBrand).toBe('visa');
    expect(tx.cardLast4).toBe('4242');
    expect(tx.reviewReason).toBeNull();

    const rows = await enrolments(learner.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ courseId: course.id, paymentStatus: 'PAID', stripePaymentIntentId: paymentIntentOf(event) });
    expect(await eventRows(event.id)).toBe(1);
  });

  it('sends the purchase receipt once', async () => {
    const { learner, tx } = await (async () => {
      const s = await started();
      await postWebhook(completedEvent(s.session.id));
      return { learner: s.learner, tx: await transactionForSession(s.session.id) };
    })();
    expect(await mailCount(learner.email, 1)).toBe(1);
    const logs = await emailLogs({ template: 'purchase-receipt', keyStartsWith: `purchase-receipt:${tx.id}` });
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe('SENT');
  });

  it('the success page never enrols, even once the payment is complete', async () => {
    const { learner, session } = await started();
    stripeFake.pay(session.id);
    expect(await enrolments(learner.id)).toHaveLength(0);
  });
});

describe('replays and duplicate events are idempotent', () => {
  it('delivering the same event again changes and sends nothing', async () => {
    const { learner, session } = await started();
    const event = completedEvent(session.id);
    expect((await postWebhook(event)).body.result).toBe('processed');
    expect(await mailCount(learner.email, 1)).toBe(1);

    const again = await postWebhook(event);
    expect(again.status).toBe(200);
    expect(again.body.result).toBe('duplicate');
    expect(await enrolments(learner.id)).toHaveLength(1);
    expect(await mailCount(learner.email, 1)).toBe(1);
    expect(await eventRows(event.id)).toBe(1);
  });

  it('a different event id for the same completed session is also a no-op', async () => {
    const { learner, session } = await started();
    await postWebhook(completedEvent(session.id));
    const second = completedEvent(session.id);
    const res = await postWebhook(second);
    expect(res.body.result).toBe('duplicate');
    expect(await enrolments(learner.id)).toHaveLength(1);
    // The receipt is queued after the response: wait for the first one, then prove there is no second.
    expect(await mailCount(learner.email, 1)).toBe(1);
    expect(await emailLogs({ template: 'purchase-receipt', toEmail: learner.email })).toHaveLength(1);
    // Recorded, so Stripe's retries of it are cheap.
    expect(await eventRows(second.id)).toBe(1);
  });

  it('three deliveries at the same moment make one enrolment and one receipt', async () => {
    const { learner, session } = await started();
    const event = completedEvent(session.id);
    const results = await Promise.all([postWebhook(event), postWebhook(event), postWebhook(event)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    const outcomes = results.map((r) => r.body.result).sort();
    expect(outcomes).toEqual(['duplicate', 'duplicate', 'processed']);
    expect(await enrolments(learner.id)).toHaveLength(1);
    expect(await mailCount(learner.email, 1)).toBe(1);
    expect(await prisma.stripeEvent.count({ where: { id: event.id } })).toBe(1);
  });

  it('events that are not ours to act on are acknowledged without effect', async () => {
    const res = await postWebhook(evt('customer.created', { id: 'cus_1' }));
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('ignored');
  });
});

describe('a payment that does not match what was recorded does not enrol', () => {
  const staff = async () => ({ admin: await createUser({ role: 'ADMIN' }), finance: await createUser({ role: 'FINANCE' }) });
  // Scoped to the one transaction: alerts queued by an earlier test can still be in flight.
  const alertsTo = async (person: TestUser, txId: string) => (await settledLogs({ template: 'finance-alert', toEmail: person.email, keyStartsWith: `finance-alert:${txId}:` }, 1)).length;

  it('a lower amount: flagged, still pending, not enrolled, staff alerted once', async () => {
    const { admin, finance } = await staff();
    const { learner, session } = await started(49.99);
    const event = completedEvent(session.id, { amount: 1000 });
    const res = await postWebhook(event);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('ignored');

    const tx = await transactionForSession(session.id);
    expect(tx.status).toBe('PENDING');
    expect(tx.reviewReason).toBe('AMOUNT_MISMATCH');
    expect(Number(tx.amountReceived)).toBe(10);
    expect(tx.currencyReceived).toBe('USD');
    expect(tx.paidAt).toBeNull();
    expect(await enrolments(learner.id)).toHaveLength(0);

    await mailCount(admin.email, 1);
    expect(await alertsTo(admin, tx.id)).toBe(1);
    expect(await alertsTo(finance, tx.id)).toBe(1);
    // The learner is never told about an internal flag, and gets no receipt.
    expect(sentMail.filter((m) => m.to === learner.email)).toHaveLength(0);

    // A replay does not alert again.
    await postWebhook(event);
    await mailCount(admin.email, 1);
    expect(await alertsTo(admin, tx.id)).toBe(1);
  });

  it('a different currency', async () => {
    const { learner, session } = await started();
    const res = await postWebhook(completedEvent(session.id, { currency: 'eur' }));
    expect(res.body.result).toBe('ignored');
    const tx = await transactionForSession(session.id);
    expect(tx.reviewReason).toBe('AMOUNT_MISMATCH');
    expect(tx.currencyReceived).toBe('EUR');
    expect(await enrolments(learner.id)).toHaveLength(0);
  });

  it('a higher amount is a mismatch too', async () => {
    const { learner, session } = await started(10);
    await postWebhook(completedEvent(session.id, { amount: 99900 }));
    expect((await transactionForSession(session.id)).reviewReason).toBe('AMOUNT_MISMATCH');
    expect(await enrolments(learner.id)).toHaveLength(0);
  });

  it('a PaymentIntent that does not match the session (amount, then status)', async () => {
    const a = await started();
    await postWebhook(completedEvent(a.session.id, { piAmount: 100 }));
    expect((await transactionForSession(a.session.id)).reviewReason).toBe('AMOUNT_MISMATCH');
    expect(await enrolments(a.learner.id)).toHaveLength(0);

    const b = await started();
    await postWebhook(completedEvent(b.session.id, { piStatus: 'requires_payment_method' }));
    expect((await transactionForSession(b.session.id)).reviewReason).toBe('AMOUNT_MISMATCH');
    expect(await enrolments(b.learner.id)).toHaveLength(0);
  });

  it('a session that is not paid', async () => {
    const { learner, session } = await started();
    const res = await postWebhook(completedEvent(session.id, { paymentStatus: 'unpaid' }));
    expect(res.body.result).toBe('ignored');
    expect((await transactionForSession(session.id)).status).toBe('PENDING');
    expect(await enrolments(learner.id)).toHaveLength(0);
  });

  it('metadata naming a different user or course', async () => {
    const { learner, session } = await started();
    const other = await createUser();
    const paid = stripeFake.pay(session.id);
    const forged = evt('checkout.session.completed', { ...paid, metadata: { ...paid.metadata, userId: other.id } });
    const res = await postWebhook(forged);
    expect(res.body.result).toBe('ignored');
    expect(await enrolments(learner.id)).toHaveLength(0);
    expect(await enrolments(other.id)).toHaveLength(0);
    expect((await transactionForSession(session.id)).status).toBe('PENDING');
  });

  it('a session we never created', async () => {
    const res = await postWebhook(evt('checkout.session.completed', {
      id: 'cs_test_unknown', object: 'checkout.session', payment_status: 'paid', amount_total: 100, currency: 'usd',
      payment_intent: 'pi_unknown', metadata: {},
    }));
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('ignored');
  });
});

describe('a second payment for a course already owned is flagged, not enrolled again', () => {
  it('keeps the one enrolment, flags DUPLICATE_PAYMENT and sends the learner no receipt', async () => {
    const finance = await createUser({ role: 'FINANCE' });
    const learner = await createUser();
    const course = await createCourse({ price: 30 });
    await addLessons(course.id);
    const first = await purchase(learner, course.id);
    expect(await mailCount(learner.email, 1)).toBe(1);

    const { tx: second, session } = await manualPending(learner, course);
    const res = await postWebhook(completedEvent(session.id));
    expect(res.body.result).toBe('processed');

    const flagged = await prisma.transaction.findUniqueOrThrow({ where: { id: second.id } });
    expect(flagged.status).toBe('COMPLETED');
    expect(flagged.reviewReason).toBe('DUPLICATE_PAYMENT');
    const rows = await enrolments(learner.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].stripePaymentIntentId).toBe(first.piId);

    // One receipt in total (the first), one alert per staff member.
    await mailCount(finance.email, 1);
    expect(await mailCount(learner.email, 1)).toBe(1);
    expect(await emailLogs({ template: 'purchase-receipt', toEmail: learner.email })).toHaveLength(1);
    expect(await settledLogs({ template: 'finance-alert', toEmail: finance.email, keyStartsWith: `finance-alert:${second.id}:` }, 1)).toHaveLength(1);
  });
});

describe('a failure part-way through rolls everything back and answers 500', () => {
  it('a database error inside the transaction: no event row, no enrolment, no receipt, and a retry works', async () => {
    const { learner, session, tx } = await started();
    const event = completedEvent(session.id);
    const pi = paymentIntentOf(event);

    // Another transaction already holds this PaymentIntent id, so completing ours violates
    // the unique index half-way through the database transaction.
    const squatter = await createUser();
    const squatterCourse = await createCourse();
    await prisma.transaction.create({
      data: {
        userId: squatter.id, courseId: squatterCourse.id, orderRef: `ALL-TSQ-${Math.floor(Math.random() * 9000 + 1000)}`,
        stripeCheckoutSessionId: `cs_test_squatter_${Date.now()}`, stripePaymentIntentId: pi,
        originalAmount: 1, discountAmount: 0, amount: 1, currency: 'USD', status: 'COMPLETED', receiptEmail: squatter.email, paidAt: new Date(),
      },
    });

    const res = await postWebhook(event);
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Webhook processing failed');

    const after = await prisma.transaction.findUniqueOrThrow({ where: { id: tx.id } });
    expect(after.status).toBe('PENDING');
    expect(after.paidAt).toBeNull();
    expect(await enrolments(learner.id)).toHaveLength(0);
    expect(await eventRows(event.id)).toBe(0);
    expect(await mailCount(learner.email, 0)).toBe(0);

    // The conflict goes away; Stripe's retry of the very same event now succeeds.
    await prisma.transaction.updateMany({ where: { stripePaymentIntentId: pi, id: { not: tx.id } }, data: { stripePaymentIntentId: null } });
    const retry = await postWebhook(event);
    expect(retry.status).toBe(200);
    expect(retry.body.result).toBe('processed');
    expect(await enrolments(learner.id)).toHaveLength(1);
    expect(await mailCount(learner.email, 1)).toBe(1);
  });

  it('Stripe being unreachable while confirming the payment: nothing written, 500, retry works', async () => {
    const { learner, session } = await started();
    const event = completedEvent(session.id);
    stripeFake.failNext.paymentIntentRetrieve = new Error('network down');
    const res = await postWebhook(event);
    expect(res.status).toBe(500);
    expect(await enrolments(learner.id)).toHaveLength(0);
    expect(await eventRows(event.id)).toBe(0);
    expect((await postWebhook(event)).body.result).toBe('processed');
    expect(await enrolments(learner.id)).toHaveLength(1);
  });
});

describe('an expired checkout', () => {
  it('marks only an unpaid attempt as failed, and replays are no-ops', async () => {
    const { session } = await started();
    const event = evt('checkout.session.expired', { id: session.id, object: 'checkout.session' });
    expect((await postWebhook(event)).body.result).toBe('processed');
    expect((await transactionForSession(session.id)).status).toBe('FAILED');
    expect((await postWebhook(event)).body.result).toBe('duplicate');
  });

  it('never touches a completed payment', async () => {
    const learner = await createUser();
    const course = await createCourse();
    const { session, tx } = await purchase(learner, course.id);
    await postWebhook(evt('checkout.session.expired', { id: session.id, object: 'checkout.session' }));
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: tx.id } })).status).toBe('COMPLETED');
    expect(await enrolments(learner.id)).toHaveLength(1);
  });

  it('never touches a flagged payment (the money arrived)', async () => {
    const { session } = await started();
    await postWebhook(completedEvent(session.id, { amount: 5 }));
    await postWebhook(evt('checkout.session.expired', { id: session.id, object: 'checkout.session' }));
    const tx = await transactionForSession(session.id);
    expect(tx.status).toBe('PENDING');
    expect(tx.reviewReason).toBe('AMOUNT_MISMATCH');
  });
});
