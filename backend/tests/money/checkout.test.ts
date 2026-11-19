import request from 'supertest';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { stripeFake } from '../setup/fakeStripe';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, enrol, prisma } from '../helpers/db';
import { checkout, lastSession, purchase } from '../helpers/payments';

afterAll(cleanupThisFile);
afterEach(() => {
  process.env.PAYMENT_CURRENCY = 'USD';
});

const sessionParams = () => stripeFake.calls.sessionCreate[0].params;
const lineItem = () => sessionParams().line_items![0].price_data!;

describe('checkout charges the database price', () => {
  it('uses the discounted price in minor units and records the discount', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 49.99, compareAtPrice: 99.99 });

    const res = await checkout(learner, course.id);
    expect(res.status).toBe(200);
    expect(res.body.url).toContain('checkout.stripe.test');

    expect(lineItem().unit_amount).toBe(4999);
    expect(lineItem().currency).toBe('usd');
    expect(sessionParams().mode).toBe('payment');

    const tx = await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id, courseId: course.id } });
    expect(tx.status).toBe('PENDING');
    expect(Number(tx.amount)).toBe(49.99);
    expect(Number(tx.originalAmount)).toBe(99.99);
    expect(Number(tx.discountAmount)).toBe(50);
    expect(tx.currency).toBe('USD');
    expect(tx.receiptEmail).toBe(learner.email);
    expect(tx.stripeCheckoutSessionId).toBe(lastSession().id);
  });

  it('with no compare-at price the original equals the amount and there is no discount', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 20 });
    await checkout(learner, course.id);
    const tx = await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id } });
    expect(Number(tx.originalAmount)).toBe(20);
    expect(Number(tx.discountAmount)).toBe(0);
  });

  it('a compare-at price below the price is not treated as a discount', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 30, compareAtPrice: 10 });
    await checkout(learner, course.id);
    expect(lineItem().unit_amount).toBe(3000);
    const tx = await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id } });
    expect(Number(tx.discountAmount)).toBe(0);
  });

  it.each([
    [19.99, 1999],
    [4.35, 435], // 4.35 * 100 = 434.99999999999994 in floating point
    [0.29, 29], // 0.29 * 100 = 28.999999999999996
    [1.15, 115], // 1.15 * 100 = 114.99999999999999
    [0.07, 7], // 0.07 * 100 = 7.000000000000001
    [1234.5, 123450],
  ])('turns the price %s into %s minor units exactly', async (price, minor) => {
    const learner = await createUser();
    const course = await createCourse({ price });
    const res = await checkout(learner, course.id);
    expect(res.status).toBe(200);
    expect(lineItem().unit_amount).toBe(minor);
  });

  it('uses the configured currency and its decimal places', async () => {
    const gbp = await createUser();
    const course = await createCourse({ price: 25 });
    process.env.PAYMENT_CURRENCY = 'GBP';
    expect((await checkout(gbp, course.id)).status).toBe(200);
    expect(lineItem().currency).toBe('gbp');
    expect(lineItem().unit_amount).toBe(2500);
    expect((await prisma.transaction.findFirstOrThrow({ where: { userId: gbp.id } })).currency).toBe('GBP');

    // A zero-decimal currency charges the whole number, not x100.
    stripeFake.reset();
    const jpy = await createUser();
    const yen = await createCourse({ price: 1500 });
    process.env.PAYMENT_CURRENCY = 'JPY';
    expect((await checkout(jpy, yen.id)).status).toBe(200);
    expect(lineItem().currency).toBe('jpy');
    expect(lineItem().unit_amount).toBe(1500);
  });

  it('ignores any price, amount or currency the client sends', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 49.99 });
    const res = await checkout(learner, course.id, {
      price: 1, amount: 1, unit_amount: 1, amountTotal: 1, currency: 'eur', discount: 100,
      line_items: [{ price_data: { unit_amount: 1, currency: 'eur' } }],
    });
    expect(res.status).toBe(200);
    expect(lineItem().unit_amount).toBe(4999);
    expect(lineItem().currency).toBe('usd');
    expect(stripeFake.calls.sessionCreate).toHaveLength(1);
  });

  it('puts the user, course and transaction in the session metadata and never trusts a client user id', async () => {
    const learner = await createUser();
    const other = await createUser();
    const course = await createCourse();
    await checkout(learner, course.id, { userId: other.id });
    const tx = await prisma.transaction.findFirstOrThrow({ where: { courseId: course.id } });
    expect(tx.userId).toBe(learner.id);
    expect(sessionParams().metadata).toEqual({ userId: learner.id, courseId: course.id, transactionId: tx.id });
    expect(sessionParams().client_reference_id).toBe(learner.id);
  });
});

describe('checkout rejects what must not be bought', () => {
  const rejected = async (user: Awaited<ReturnType<typeof createUser>> | null, courseId: unknown, status: number) => {
    const res = await checkout(user, courseId);
    expect(res.status).toBe(status);
    expect(stripeFake.calls.sessionCreate).toHaveLength(0);
    return res;
  };

  it('a free course', async () => {
    const learner = await createUser();
    const free = await createCourse({ type: 'FREE' });
    await rejected(learner, free.id, 400);
  });

  it('a paid course priced at zero', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 0 });
    // createCourse keeps PAID courses' price as given
    expect(course.type).toBe('PAID');
    await rejected(learner, course.id, 400);
  });

  it.each(['DRAFT', 'UNPUBLISHED', 'ARCHIVED'] as const)('a %s course', async (status) => {
    const learner = await createUser();
    const course = await createCourse({ status });
    await rejected(learner, course.id, 400);
  });

  it('a course that does not exist, or no course id', async () => {
    const learner = await createUser();
    await rejected(learner, 'does-not-exist', 400);
    await rejected(learner, undefined, 400);
    await rejected(learner, 12345, 400);
  });

  it.each(['PAID', 'FREE', 'COMPLIMENTARY'] as const)('a course the learner already has (%s)', async (paymentStatus) => {
    const learner = await createUser();
    const course = await createCourse();
    await enrol(learner.id, course.id, paymentStatus);
    const res = await rejected(learner, course.id, 409);
    expect(res.body.code).toBe('ALREADY_ENROLLED');
  });

  it('staff accounts, and guests', async () => {
    const course = await createCourse();
    await rejected(await createUser({ role: 'ADMIN' }), course.id, 403);
    await rejected(await createUser({ role: 'FINANCE' }), course.id, 403);
    await rejected(null, course.id, 401);
  });

  it('allows buying again after a refund', async () => {
    const learner = await createUser();
    const course = await createCourse();
    await enrol(learner.id, course.id, 'REFUNDED');
    expect((await checkout(learner, course.id)).status).toBe(200);
  });

  it('does not enrol anyone: only the webhook enrols', async () => {
    const learner = await createUser();
    const course = await createCourse();
    await checkout(learner, course.id);
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(0);
    // Even a session that is paid at Stripe changes nothing here until the webhook arrives.
    stripeFake.pay(lastSession().id);
    const status = await request(app).get(`/api/payments/session/${lastSession().id}`).set(bearer(learner));
    expect(status.body.status).toBe('pending');
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(0);
  });
});

describe('an open session is reused only when it still matches', () => {
  it('returns the same session for the same price, creating nothing new', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 40 });
    const first = await checkout(learner, course.id);
    const second = await checkout(learner, course.id);
    expect(second.body.url).toBe(first.body.url);
    expect(stripeFake.calls.sessionCreate).toHaveLength(1);
    expect(await prisma.transaction.count({ where: { userId: learner.id } })).toBe(1);
  });

  it('expires and replaces the session when the price has changed', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 40 });
    const first = await checkout(learner, course.id);
    const oldSession = lastSession().id;

    await prisma.course.update({ where: { id: course.id }, data: { price: 55 } });
    const second = await checkout(learner, course.id);

    expect(second.body.url).not.toBe(first.body.url);
    expect(stripeFake.calls.sessionCreate).toHaveLength(2);
    expect(stripeFake.calls.sessionCreate[1].params.line_items![0].price_data!.unit_amount).toBe(5500);
    expect(stripeFake.calls.sessionExpire).toContain(oldSession);
    const txs = await prisma.transaction.findMany({ where: { userId: learner.id }, orderBy: { createdAt: 'asc' } });
    expect(txs.map((t) => t.status)).toEqual(['FAILED', 'PENDING']);
    expect(Number(txs[1].amount)).toBe(55);
  });

  it('replaces the session when the currency has changed', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 40 });
    await checkout(learner, course.id);
    process.env.PAYMENT_CURRENCY = 'GBP';
    await checkout(learner, course.id);
    expect(stripeFake.calls.sessionCreate).toHaveLength(2);
    expect(stripeFake.calls.sessionCreate[1].params.line_items![0].price_data!.currency).toBe('gbp');
  });

  it('does not reuse a session Stripe says is no longer open', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 40 });
    await checkout(learner, course.id);
    stripeFake.sessions.get(lastSession().id)!.status = 'expired';
    await checkout(learner, course.id);
    expect(stripeFake.calls.sessionCreate).toHaveLength(2);
  });

  it('treats a session unknown to Stripe as dead and starts again', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 40 });
    await checkout(learner, course.id);
    stripeFake.sessions.clear();
    expect((await checkout(learner, course.id)).status).toBe(200);
    expect(stripeFake.calls.sessionCreate).toHaveLength(2);
  });

  it('marks the attempt failed and answers 502 when Stripe cannot create the session', async () => {
    const learner = await createUser();
    const course = await createCourse();
    stripeFake.failNext.sessionCreate = new Error('Stripe is down');
    const res = await checkout(learner, course.id);
    expect(res.status).toBe(502);
    expect((await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id } })).status).toBe('FAILED');
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(0);
    // And the learner can simply try again.
    expect((await checkout(learner, course.id)).status).toBe(200);
  });
});

describe('after a purchase', () => {
  it('the price the learner paid is kept even if the course price changes later', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 60 });
    await addLessons(course.id);
    const { tx } = await purchase(learner, course.id);
    await prisma.course.update({ where: { id: course.id }, data: { price: 5 } });
    const after = await prisma.transaction.findUniqueOrThrow({ where: { id: tx.id } });
    expect(Number(after.amount)).toBe(60);
  });
});
