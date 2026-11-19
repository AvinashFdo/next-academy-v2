import crypto from 'node:crypto';
import request from 'supertest';
import { expect } from 'vitest';
import app from '../../src/app';
import { buildEvent, signPayload, stripeFake } from '../setup/fakeStripe';
import { sentMail, settle, waitUntil } from '../setup/mail';
import { bearer, prisma, TAG, type TestUser } from './db';

export const api = () => request(app);

export const newEventId = () => `evt_${TAG}_${crypto.randomBytes(6).toString('hex')}`;

/** An event envelope with an id that this file's cleanup will remove. */
export const evt = (type: string, object: unknown, id?: string) => buildEvent(type, object, id ?? newEventId());

/**
 * POST a Stripe webhook the way Stripe does: the raw JSON body plus a Stripe-Signature header
 * made with the real signing algorithm. Pass `signature: null` to omit the header.
 */
export const postWebhook = (event: unknown, opts: { signature?: string | null; secret?: string; timestamp?: number } = {}) => {
  const payload = typeof event === 'string' ? event : JSON.stringify(event);
  let req = request(app).post('/api/payments/webhook').set('Content-Type', 'application/json');
  const signature = opts.signature === undefined ? signPayload(payload, opts.secret, opts.timestamp) : opts.signature;
  if (signature !== null) req = req.set('stripe-signature', signature);
  return req.send(payload);
};

export const checkout = (user: TestUser | null, courseId: unknown, extra: Record<string, unknown> = {}) => {
  const req = request(app).post('/api/payments/checkout-session');
  return (user ? req.set(bearer(user)) : req).send({ courseId, ...extra });
};

export const lastSession = () => {
  const all = [...stripeFake.sessions.values()];
  const last = all[all.length - 1];
  if (!last) throw new Error('no fake Stripe session was created');
  return last;
};

/** The session as Stripe sends it in checkout.session.completed once the customer has paid. */
export const completedEvent = (sessionId: string, pay: Parameters<typeof stripeFake.pay>[1] = {}, eventId?: string) =>
  evt('checkout.session.completed', stripeFake.pay(sessionId, pay), eventId);

export const paymentIntentOf = (event: { data: { object: unknown } }) => (event.data.object as { payment_intent: string }).payment_intent;

export const transactionForSession = (sessionId: string) => prisma.transaction.findFirstOrThrow({ where: { stripeCheckoutSessionId: sessionId } });

/** Checkout, payment and the signed webhook, all through the real code. Returns what a test needs next. */
export const purchase = async (user: TestUser, courseId: string, pay: Parameters<typeof stripeFake.pay>[1] = {}) => {
  const res = await checkout(user, courseId);
  expect(res.status, `checkout failed: ${JSON.stringify(res.body)}`).toBe(200);
  const session = lastSession();
  const event = completedEvent(session.id, pay);
  const webhook = await postWebhook(event);
  expect(webhook.status, `webhook failed: ${JSON.stringify(webhook.body)}`).toBe(200);
  return { session, event, webhook, piId: paymentIntentOf(event), tx: await transactionForSession(session.id) };
};

// ─── refunds ────────────────────────────────────────────────────────────────

export const refundEvent = (paymentIntentId: string, type: 'charge.refunded' | 'refund.created' | 'refund.updated' | 'refund.failed' = 'charge.refunded', eventId?: string) => {
  const refunds = stripeFake.refunds.filter((r) => r.payment_intent === paymentIntentId);
  const object = type === 'charge.refunded' ? { id: `ch_${TAG}`, object: 'charge', payment_intent: paymentIntentId } : refunds[refunds.length - 1];
  return evt(type, object, eventId);
};

export const adminRefund = (admin: TestUser, transactionId: string, body: Record<string, unknown> = {}) =>
  request(app).post(`/api/finance/transactions/${transactionId}/refund`).set(bearer(admin)).send(body);

/** The admin presses Refund and Stripe then tells us: the whole real path for one refund. */
export const refundThroughStripe = async (admin: TestUser, tx: { id: string }, piId: string, body: Record<string, unknown> = {}) => {
  const res = await adminRefund(admin, tx.id, body);
  expect(res.status, `refund failed: ${JSON.stringify(res.body)}`).toBe(202);
  const webhook = await postWebhook(refundEvent(piId));
  expect(webhook.status, `refund webhook failed: ${JSON.stringify(webhook.body)}`).toBe(200);
  return { res, webhook };
};

// ─── emails ─────────────────────────────────────────────────────────────────

export const emailLogs = (where: { template?: string; toEmail?: string; keyStartsWith?: string }) =>
  prisma.emailLog.findMany({
    where: {
      ...(where.template ? { template: where.template } : {}),
      ...(where.toEmail ? { toEmail: where.toEmail } : {}),
      ...(where.keyStartsWith ? { dedupeKey: { startsWith: where.keyStartsWith } } : {}),
    },
  });

/** Waits for queued emails to land, then for any extras that should not exist, then counts. */
export const mailCount = async (address: string, expected: number) => {
  await waitUntil(() => sentMail.filter((m) => m.to.toLowerCase() === address.toLowerCase()).length >= expected, `${expected} email(s) to ${address}`).catch(() => undefined);
  await settle();
  return sentMail.filter((m) => m.to.toLowerCase() === address.toLowerCase()).length;
};

export const createCertificate = (userId: string, courseId: string, extra: { revoked?: 'MANUAL' | 'REFUND' } = {}) =>
  prisma.certificate.create({
    data: {
      userId, courseId,
      certificateNumber: `${TAG.toUpperCase()}-${crypto.randomBytes(4).toString('hex')}`,
      recipientName: 'Test Learner', courseTitleSnapshot: 'Test course',
      ...(extra.revoked ? { revokedAt: new Date(), revokedReason: extra.revoked === 'REFUND' ? 'Payment refunded' : 'Admin revoked', revocationSource: extra.revoked } : {}),
    },
  });

/**
 * A second checkout attempt that exists at "Stripe" and in the database, created without going
 * through the API (which would refuse a learner who already owns the course). Used to simulate
 * two browser tabs both paying.
 */
export const manualPending = async (user: TestUser, course: { id: string; price: number }) => {
  const minor = Math.round(course.price * 100);
  const orderRef = `ALL-T${crypto.randomBytes(2).toString('hex').toUpperCase().slice(0, 3)}-${Math.floor(Math.random() * 9000 + 1000)}`;
  const created = await prisma.transaction.create({
    data: {
      userId: user.id, courseId: course.id, orderRef, stripeCheckoutSessionId: `pending_${orderRef}`,
      originalAmount: course.price, discountAmount: 0, amount: course.price, currency: 'USD', status: 'PENDING', receiptEmail: user.email,
    },
  });
  const session = await stripeFake.client.checkout.sessions.create({
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: minor, product_data: { name: 'x' } } }],
    metadata: { userId: user.id, courseId: course.id, transactionId: created.id },
  });
  const tx = await prisma.transaction.update({ where: { id: created.id }, data: { stripeCheckoutSessionId: session.id } });
  return { tx, session: stripeFake.sessions.get(session.id)! };
};

/**
 * Email log rows matching `where`: waits for at least `expected` to exist (emails are queued
 * after the response, behind any others still in flight), then lets stragglers land and returns
 * what is there, so a test can assert the exact number.
 */
export const settledLogs = async (where: { template?: string; toEmail?: string; keyStartsWith?: string }, expected: number) => {
  await waitUntil(async () => (await emailLogs(where)).length >= expected, `${expected} email log row(s) ${JSON.stringify(where)}`).catch(() => undefined);
  await settle(600);
  return emailLogs(where);
};
