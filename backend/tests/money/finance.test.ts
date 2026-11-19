import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { getMonthlyRevenue, getReportData, getRevenueByCourse } from '../../src/services/finance.service';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, enrol, prisma, TAG, type TestUser } from '../helpers/db';
import { purchase, refundThroughStripe } from '../helpers/payments';

afterAll(cleanupThisFile);

// The branch holds copied dev data, so these tests never assert site-wide totals. They create
// their own payments in 2003 (a year with no real data), measure the figures for that year
// before and after, and assert the difference. Per-course figures are filtered to this file's
// own courses. Dates are mid-month and local, as the finance code uses local month boundaries.
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0);

let learner: TestUser;
let finance: TestUser;
let courseA: Awaited<ReturnType<typeof createCourse>>;
let courseB: Awaited<ReturnType<typeof createCourse>>;

type TxStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';
let n = 0;
const insertTx = async (
  course: { id: string }, amount: number, status: TxStatus,
  opts: { paidAt?: Date; reviewReason?: 'AMOUNT_MISMATCH' | 'DUPLICATE_PAYMENT'; createdAt?: Date } = {}
) => {
  n++;
  return prisma.transaction.create({
    data: {
      userId: learner.id, courseId: course.id,
      orderRef: `ALL-F${crypto.randomBytes(2).toString('hex').toUpperCase().slice(0, 3)}-${String(1000 + n)}`,
      stripeCheckoutSessionId: `cs_fin_${TAG}_${n}`, stripePaymentIntentId: status === 'PENDING' && !opts.reviewReason ? null : `pi_fin_${TAG}_${n}`,
      originalAmount: amount, discountAmount: 0, amount, currency: 'USD', status, receiptEmail: learner.email,
      paidAt: opts.paidAt ?? null, reviewReason: opts.reviewReason ?? null, createdAt: opts.createdAt ?? opts.paidAt ?? at(2003, 1, 2),
    },
  });
};

let m = 0;
const insertRefund = (transactionId: string, amount: number, status: 'SUCCEEDED' | 'PENDING' | 'FAILED' | 'CANCELED', refundedAt: Date) =>
  prisma.refund.create({
    data: { transactionId, stripeRefundId: `re_fin_${TAG}_${++m}`, amount, currency: 'USD', status, refundedAt },
  });

const FULL_YEAR = (year: number) => ({ from: new Date(year, 0, 1), to: new Date(year, 11, 31, 23, 59, 59) });
const report = (year: number) => getReportData(FULL_YEAR(year).from, FULL_YEAR(year).to, ['summary', 'monthly', 'by-course']);
const round = (x: number) => Math.round(x * 100) / 100;

let before2003: Awaited<ReturnType<typeof report>>;
let before2004: Awaited<ReturnType<typeof report>>;
let summaryBefore: Record<string, number>;

const financeGet = (url: string, who: TestUser | null = finance) => {
  const req = request(app).get(url);
  return who ? req.set(bearer(who)) : req;
};

beforeAll(async () => {
  learner = await createUser();
  finance = await createUser({ role: 'FINANCE' });
  courseA = await createCourse({ price: 100, title: `${TAG} Course A` });
  courseB = await createCourse({ price: 80, title: `${TAG} Course B` });

  before2003 = await report(2003);
  before2004 = await report(2004);
  summaryBefore = (await financeGet('/api/finance/summary?year=2003')).body;

  // Paid in February 2003.
  const t1 = await insertTx(courseA, 100, 'COMPLETED', { paidAt: at(2003, 2, 15) });
  const t2 = await insertTx(courseA, 50, 'COMPLETED', { paidAt: at(2003, 2, 20) });
  const t3 = await insertTx(courseB, 80, 'REFUNDED', { paidAt: at(2003, 2, 10) });
  const t8 = await insertTx(courseA, 25, 'COMPLETED', { paidAt: at(2003, 2, 25), reviewReason: 'DUPLICATE_PAYMENT' });
  const t4 = await insertTx(courseB, 60, 'COMPLETED', { paidAt: at(2003, 5, 5) });
  const t9 = await insertTx(courseA, 10, 'REFUNDED', { paidAt: at(2003, 12, 10) });
  void t1; void t8;

  // Refunds, by when Stripe made them.
  await insertRefund(t2.id, 20, 'SUCCEEDED', at(2003, 3, 15)); // partial, in March
  await insertRefund(t3.id, 80, 'SUCCEEDED', at(2003, 4, 10)); // full, in April (paid in February)
  await insertRefund(t4.id, 10, 'PENDING', at(2003, 5, 6)); // pending money counts
  await insertRefund(t4.id, 5, 'FAILED', at(2003, 5, 7)); // never moved money
  await insertRefund(t4.id, 5, 'CANCELED', at(2003, 5, 8)); // never moved money
  await insertRefund(t9.id, 10, 'SUCCEEDED', at(2004, 1, 20)); // paid in 2003, refunded in 2004

  // Things that are not revenue at all.
  const mismatched = await insertTx(courseB, 70, 'PENDING', { reviewReason: 'AMOUNT_MISMATCH', createdAt: at(2003, 6, 1) });
  await insertRefund(mismatched.id, 70, 'SUCCEEDED', at(2003, 6, 2)); // refund of a payment never counted
  await insertTx(courseA, 30, 'FAILED', { createdAt: at(2003, 7, 1) }); // abandoned checkout
  await insertTx(courseA, 40, 'PENDING', { createdAt: at(2003, 7, 2) }); // checkout still open
  await enrol(learner.id, courseA.id, 'COMPLIMENTARY'); // admin-granted: no transaction, no revenue
}, 120_000);

describe('gross, refunds and net come from paidAt and refundedAt', () => {
  it('2003: only real payments count as gross, only money-moving refunds subtract', async () => {
    const after = await report(2003);
    const d = (a: number, b: number) => round(a - b);
    // Gross: 100 + 50 + 80 + 25 (flagged duplicate, but money received) + 60 + 10 = 325.
    expect(d(after.summary!.gross, before2003.summary!.gross)).toBe(325);
    // Refunds: 20 + 80 + 10 pending = 110. Failed, canceled and the mismatched payment's refund are excluded.
    expect(d(after.summary!.refunds, before2003.summary!.refunds)).toBe(110);
    expect(d(after.summary!.net, before2003.summary!.net)).toBe(215);
    expect(after.summary!.paymentCount - before2003.summary!.paymentCount).toBe(6);
    expect(after.summary!.refundCount - before2003.summary!.refundCount).toBe(3);
  });

  it('a refund counts in the month it was made, not the month of the payment', async () => {
    const months = await getMonthlyRevenue(2003);
    const pick = (i: number) => months[i - 1];
    const baseline = (await Promise.resolve(before2003.monthly)) ?? [];
    const was = (key: string) => baseline.find((x) => x.month === key) ?? { gross: 0, refunds: 0, net: 0 };
    const key = (mo: number) => `2003-${String(mo).padStart(2, '0')}`;

    expect(round(pick(2).gross - was(key(2)).gross)).toBe(255); // 100 + 50 + 80 + 25
    expect(round(pick(2).refunds - was(key(2)).refunds)).toBe(0); // nothing refunded in February
    expect(round(pick(3).refunds - was(key(3)).refunds)).toBe(20);
    expect(round(pick(3).revenue - (was(key(3)).net))).toBe(-20);
    expect(round(pick(4).refunds - was(key(4)).refunds)).toBe(80); // the February payment, refunded in April
    expect(round(pick(5).gross - was(key(5)).gross)).toBe(60);
    expect(round(pick(5).refunds - was(key(5)).refunds)).toBe(10); // pending counts, failed and canceled do not
    expect(round(pick(6).refunds - was(key(6)).refunds)).toBe(0); // the mismatched payment's refund is not subtracted
    expect(round(pick(7).gross - was(key(7)).gross)).toBe(0); // abandoned and open checkouts are not revenue
    expect(round(pick(12).gross - was(key(12)).gross)).toBe(10);
  });

  it('a payment in 2003 refunded in 2004 reduces 2004, not 2003', async () => {
    const after2004 = await report(2004);
    expect(round(after2004.summary!.refunds - before2004.summary!.refunds)).toBe(10);
    expect(round(after2004.summary!.gross - before2004.summary!.gross)).toBe(0);
    expect(round(after2004.summary!.net - before2004.summary!.net)).toBe(-10);
  });

  it('per course: only this file\'s courses, gross minus refunds', async () => {
    const rows = (await getRevenueByCourse(2003)).filter((r) => r.courseId === courseA.id || r.courseId === courseB.id);
    const a = rows.find((r) => r.courseId === courseA.id)!;
    const b = rows.find((r) => r.courseId === courseB.id)!;
    // A: payments 100 + 50 + 25 + 10 = 185, refunds 20 -> 165 (4 payments). B: 80 + 60 = 140, refunds 80 + 10 = 90 -> 50 (2).
    expect(a).toMatchObject({ revenue: 165, count: 4 });
    expect(b).toMatchObject({ revenue: 50, count: 2 });

    const exported = (await report(2003)).byCourse!.filter((c) => c.course.startsWith(TAG));
    const ea = exported.find((c) => c.course === courseA.title)!;
    const eb = exported.find((c) => c.course === courseB.title)!;
    expect(ea).toMatchObject({ payments: 4, gross: 185, refunds: 20, net: 165 });
    expect(eb).toMatchObject({ payments: 2, gross: 140, refunds: 90, net: 50 });
  });

  it('the finance summary API agrees with the report for the year', async () => {
    const res = await financeGet('/api/finance/summary?year=2003');
    expect(res.status).toBe(200);
    const s = res.body;
    expect(round(s.grossRevenueYtd - summaryBefore.grossRevenueYtd)).toBe(325);
    expect(round(s.refundAmount - summaryBefore.refundAmount)).toBe(110);
    expect(round(s.revenueYtd - summaryBefore.revenueYtd)).toBe(215);
    expect(s.transactionCount - summaryBefore.transactionCount).toBe(6);
    expect(s.refundCount - summaryBefore.refundCount).toBe(3);
  });
});

describe('what never counts as revenue', () => {
  it('complimentary enrolments, abandoned or open checkouts and mismatched payments leave the totals alone', async () => {
    // Everything above is in the 2003 expectations; this proves the excluded ones in isolation.
    const quiet = await createCourse({ price: 10, title: `${TAG} Quiet` });
    const baseline = (await getRevenueByCourse(2003)).find((r) => r.courseId === quiet.id);
    expect(baseline).toBeUndefined();

    await enrol(learner.id, quiet.id, 'COMPLIMENTARY');
    await insertTx(quiet, 10, 'FAILED', { createdAt: at(2003, 8, 1) });
    await insertTx(quiet, 10, 'PENDING', { createdAt: at(2003, 8, 2) });
    const mismatch = await insertTx(quiet, 10, 'PENDING', { reviewReason: 'AMOUNT_MISMATCH', createdAt: at(2003, 8, 3) });
    await insertRefund(mismatch.id, 10, 'SUCCEEDED', at(2003, 8, 4));

    expect((await getRevenueByCourse(2003)).find((r) => r.courseId === quiet.id)).toBeUndefined();
    expect((await report(2003)).byCourse!.find((c) => c.course === quiet.title)).toBeUndefined();
  });
});

describe('the figures through the real purchase and refund flow', () => {
  it('a purchase adds its price to gross; a partial then full refund subtract in turn', async () => {
    const buyer = await createUser();
    const admin = await createUser({ role: 'ADMIN' });
    const course = await createCourse({ price: 49.99, title: `${TAG} Flow` });
    await addLessons(course.id);
    const today = new Date();
    const range = { from: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0), to: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59) };
    const mine = async () => (await getReportData(range.from, range.to, ['by-course'])).byCourse!.find((c) => c.course === course.title);

    expect(await mine()).toBeUndefined();
    const { tx, piId } = await purchase(buyer, course.id);
    expect(await mine()).toMatchObject({ payments: 1, gross: 49.99, refunds: 0, net: 49.99 });

    await refundThroughStripe(admin, tx, piId, { amount: 10 });
    expect(await mine()).toMatchObject({ gross: 49.99, refunds: 10, net: 39.99 });
    await refundThroughStripe(admin, tx, piId);
    expect(await mine()).toMatchObject({ gross: 49.99, refunds: 49.99, net: 0 });
  });
});

describe('the finance endpoints', () => {
  it('serve finance and admin, and nobody else', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    for (const url of ['/api/finance/summary?year=2003', '/api/finance/revenue/monthly?year=2003', '/api/finance/revenue/by-course?year=2003']) {
      expect((await financeGet(url, finance)).status, url).toBe(200);
      expect((await financeGet(url, admin)).status, url).toBe(200);
      expect((await financeGet(url, learner)).status, url).toBe(403);
      expect((await financeGet(url, null)).status, url).toBe(401);
    }
  });

  it('the CSV export carries the same figures', async () => {
    const res = await financeGet('/api/finance/export?from=2003-01-01&to=2003-12-31&sections=summary');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    const [header, row] = res.text.trim().split(/\r?\n/);
    expect(header).toContain('Net revenue');
    // Every cell is quoted (see utils/csv.ts), so strip the quotes before reading the number.
    const cells = row.split(',').map((c) => c.replace(/^"|"$/g, ''));
    const net = Number(cells[cells.length - 1]);
    expect(round(net - before2003.summary!.net)).toBe(215);
  });
});
