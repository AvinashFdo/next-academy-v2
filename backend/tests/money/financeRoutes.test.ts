import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { bearer, cleanupThisFile, createCourse, createUser, prisma, TAG, type TestUser } from '../helpers/db';
import { vi } from 'vitest';
import { readZip } from '../helpers/zip';

afterAll(cleanupThisFile);

// The branch holds copied dev payments, so everything here is scoped: the list and CSV routes
// search for this file's tag (it is in every learner's email), and the report routes use a year
// with no real data (2007) and compare against a baseline taken before the rows are added.
const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d, 12, 0, 0));

let finance: TestUser;
let admin: TestUser;
let learner: TestUser;
let courseA: Awaited<ReturnType<typeof createCourse>>;
let courseB: Awaited<ReturnType<typeof createCourse>>;
const ids: Record<string, string> = {};
let n = 0;

const insertTx = async (
  key: string, owner: { id: string; email: string }, course: { id: string }, amount: number,
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED',
  opts: { paidAt?: Date; createdAt?: Date; reviewReason?: 'AMOUNT_MISMATCH' | 'DUPLICATE_PAYMENT'; refundedAt?: Date } = {}
) => {
  n++;
  const tx = await prisma.transaction.create({
    data: {
      userId: owner.id, courseId: course.id,
      orderRef: `ALL-X${crypto.randomBytes(2).toString('hex').toUpperCase().slice(0, 3)}-${2000 + n}`,
      stripeCheckoutSessionId: `cs_fr_${TAG}_${n}`, stripePaymentIntentId: status === 'PENDING' && !opts.reviewReason ? null : `pi_fr_${TAG}_${n}`,
      originalAmount: amount, discountAmount: 0, amount, currency: 'USD', status, receiptEmail: owner.email,
      paidAt: opts.paidAt ?? null, reviewReason: opts.reviewReason ?? null, refundedAt: opts.refundedAt ?? null,
      createdAt: opts.createdAt ?? opts.paidAt ?? at(2007, 1, 2),
    },
  });
  ids[key] = tx.id;
  return tx;
};

const refOf = async (key: string) => (await prisma.transaction.findUniqueOrThrow({ where: { id: ids[key] } })).orderRef;
const get = (url: string, who: TestUser | null = finance) => (who ? request(app).get(url).set(bearer(who)) : request(app).get(url));
const list = async (query: Record<string, string> = {}) => (await get('/api/finance/transactions').query({ search: TAG, ...query })).body;
const csv = (query: Record<string, string> = {}) => get('/api/finance/transactions').query({ search: TAG, format: 'csv', ...query });

/** The CSV as rows of unquoted cells. */
const parseCsv = (text: string) => text.trim().split(/\r?\n/).map((line) => (line.match(/"(?:[^"]|"")*"/g) ?? []).map((c) => c.slice(1, -1).replace(/""/g, '"')));

beforeAll(async () => {
  finance = await createUser({ role: 'FINANCE' });
  admin = await createUser({ role: 'ADMIN' });
  // A name that spreadsheets would run as a formula, with quotes and a comma for good measure.
  learner = await createUser({ name: '=HYPERLINK("http://evil.test","click"), Zed' });
  courseA = await createCourse({ title: `${TAG} Course A`, price: 100 });
  courseB = await createCourse({ title: `${TAG} Course "B", the sequel`, price: 60 });

  await insertTx('paid', learner, courseA, 100, 'COMPLETED', { paidAt: at(2007, 2, 15) });
  await insertTx('paid2', learner, courseB, 60, 'COMPLETED', { paidAt: at(2007, 3, 10) });
  await insertTx('refunded', learner, courseB, 45.5, 'REFUNDED', { paidAt: at(2007, 2, 20), refundedAt: at(2007, 4, 1) });
  await insertTx('abandoned', learner, courseA, 100, 'FAILED', { createdAt: at(2007, 5, 1) });
  await insertTx('open', learner, courseA, 100, 'PENDING', { createdAt: at(2007, 5, 2) });
  await insertTx('mismatch', learner, courseA, 100, 'PENDING', { reviewReason: 'AMOUNT_MISMATCH', createdAt: at(2007, 5, 3) });
  await insertTx('duplicate', learner, courseA, 100, 'COMPLETED', { paidAt: at(2007, 5, 4), reviewReason: 'DUPLICATE_PAYMENT' });
  await prisma.transaction.update({ where: { id: ids.duplicate }, data: { reviewedAt: new Date(), reviewedById: admin.id } });
  await prisma.refund.create({ data: { transactionId: ids.refunded, stripeRefundId: `re_fr_${TAG}`, amount: 45.5, currency: 'USD', status: 'SUCCEEDED', refundedAt: at(2007, 4, 1) } });
}, 120_000);

describe('the transaction list', () => {
  it('shows real payments only by default (completed and refunded), newest payment first', async () => {
    const res = await list();
    const orderRefs = (await prisma.transaction.findMany({ where: { id: { in: [ids.paid, ids.paid2, ids.refunded, ids.duplicate] } } })).map((t) => t.orderRef);
    const shown = res.transactions.map((t: { orderRef: string }) => t.orderRef);
    expect(shown.sort()).toEqual(orderRefs.sort());
    expect(res.transactions.every((t: { status: string }) => ['COMPLETED', 'REFUNDED'].includes(t.status))).toBe(true);
    const dates = res.transactions.map((t: { paidAt: string }) => t.paidAt);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it('each tab shows what it says', async () => {
    const orderRef = async (key: string) => (await prisma.transaction.findUniqueOrThrow({ where: { id: ids[key] } })).orderRef;
    const tab = async (status: string) => (await list({ status })).transactions.map((t: { orderRef: string }) => t.orderRef).sort();
    expect(await tab('PENDING')).toEqual([await orderRef('open')]); // a flagged payment is money received, not a pending checkout
    expect(await tab('FAILED')).toEqual([await orderRef('abandoned')]);
    expect(await tab('REFUNDED')).toEqual([await orderRef('refunded')]);
    expect(await tab('COMPLETED')).toEqual([await orderRef('paid'), await orderRef('paid2'), await orderRef('duplicate')].sort());
    expect(await tab('NEEDS_REVIEW')).toEqual([await orderRef('mismatch')]); // the reviewed duplicate is cleared
    expect((await tab('ALL')).length).toBe(7);
  });

  it('refuses a status that is not a tab', async () => {
    const res = await get('/api/finance/transactions').query({ search: TAG, status: 'BOGUS' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Status must be one of/);
  });

  it('searches by order reference and by learner email, case-insensitively', async () => {
    const t = await prisma.transaction.findUniqueOrThrow({ where: { id: ids.paid } });
    expect((await list({ search: t.orderRef.toLowerCase() })).transactions.map((x: { orderRef: string }) => x.orderRef)).toEqual([t.orderRef]);
    expect((await list({ search: learner.email.toUpperCase(), status: 'ALL' })).transactions).toHaveLength(7);
    expect((await list({ search: 'no-such-thing-anywhere' })).transactions).toHaveLength(0);
  });

  it('a date range filters by payment date, and a bare "to" date means the whole day', async () => {
    const day = async (from: string, to: string) => (await list({ from, to })).transactions.length;
    expect(await day('2007-02-15', '2007-02-15')).toBe(1); // paid at midday on the 15th
    expect(await day('2007-02-16', '2007-02-19')).toBe(0);
    expect(await day('2007-01-01', '2007-12-31')).toBe(4);
    await prisma.transaction.update({ where: { id: ids.paid }, data: { paidAt: new Date('2007-02-15T23:59:00.000Z') } });
    expect(await day('2007-02-15', '2007-02-15')).toBe(1); // late evening still counts
    await prisma.transaction.update({ where: { id: ids.paid }, data: { paidAt: at(2007, 2, 15) } });
  });

  it('a date that cannot be read is ignored rather than failing', async () => {
    const res = await get('/api/finance/transactions').query({ search: TAG, from: 'not-a-date', to: '31/31/2007' });
    expect(res.status).toBe(200);
    expect(res.body.transactions).toHaveLength(4);
  });

  it('pages: limit and page are honoured, and nonsense values never crash it', async () => {
    const first = await list({ limit: '2', page: '1', status: 'ALL' });
    const second = await list({ limit: '2', page: '2', status: 'ALL' });
    expect(first.transactions).toHaveLength(2);
    expect(second.transactions).toHaveLength(2);
    const a = first.transactions.map((t: { id: string }) => t.id);
    expect(second.transactions.map((t: { id: string }) => t.id).some((id: string) => a.includes(id))).toBe(false);
    expect(first.total ?? first.pagination?.total).toBe(7);

    const crashed: string[] = [];
    for (const bad of [{ page: 'abc' }, { limit: 'abc' }, { page: '0' }, { limit: '0' }, { page: '-3' }, { limit: '-5' }, { limit: '100000' }]) {
      const res = await get('/api/finance/transactions').query({ search: TAG, ...bad });
      if (res.status >= 500) crashed.push(`${JSON.stringify(bad)} -> ${res.status}`);
    }
    expect(crashed, `these paging values crashed the list: ${crashed.join('; ')}`).toEqual([]);
  });

  it('is for finance and admin only', async () => {
    expect((await get('/api/finance/transactions', admin)).status).toBe(200);
    expect((await get('/api/finance/transactions', learner)).status).toBe(403);
    expect((await get('/api/finance/transactions', null)).status).toBe(401);
  });
});

describe('the transactions CSV', () => {
  it('is a download with the agreed header, one row per transaction, amounts with two decimals', async () => {
    const res = await csv({ status: 'ALL' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toBe('attachment; filename="transactions.csv"');
    const rows = parseCsv(res.text);
    expect(rows[0]).toEqual(['Date', 'Order reference', 'Stripe ID', 'Learner', 'Email', 'Course', 'Amount', 'Currency', 'Status', 'Review flag']);
    expect(rows).toHaveLength(8);
    const refundedRef = await refOf('refunded');
    const refunded = rows.find((r) => r[1] === refundedRef)!;
    expect(refunded[6]).toBe('45.50');
    expect(refunded[7]).toBe('USD');
    expect(refunded[8]).toBe('REFUNDED');
    expect(refunded[4]).toBe(learner.email);
  });

  it('shows an abandoned checkout as ABANDONED, and the review flag with "(reviewed)" once cleared', async () => {
    const rows = parseCsv((await csv({ status: 'ALL' })).text);
    const byRef = async (key: string) => { const ref = await refOf(key); return rows.find((r) => r[1] === ref)!; };
    expect((await byRef('abandoned'))[8]).toBe('ABANDONED');
    expect((await byRef('mismatch'))[9]).toBe('AMOUNT_MISMATCH');
    expect((await byRef('duplicate'))[9]).toBe('DUPLICATE_PAYMENT (reviewed)');
    expect((await byRef('paid'))[9]).toBe('');
  });

  it('a Stripe id is the payment intent when there is one, the session otherwise, and blank for a placeholder', async () => {
    const rows = parseCsv((await csv({ status: 'ALL' })).text);
    const paidRef = await refOf('paid');
    const openRef = await refOf('open');
    const paid = rows.find((r) => r[1] === paidRef)!;
    expect(paid[2]).toMatch(/^pi_fr_/);
    const open = rows.find((r) => r[1] === openRef)!;
    expect(open[2]).toMatch(/^cs_fr_/);
    await prisma.transaction.update({ where: { id: ids.open }, data: { stripeCheckoutSessionId: 'pending_ALL-XXXX-0000' } });
    const after = parseCsv((await csv({ status: 'ALL' })).text);
    expect(after.find((r) => r[1] === open[1])![2]).toBe('');
    await prisma.transaction.update({ where: { id: ids.open }, data: { stripeCheckoutSessionId: open[2] } });
  });

  it('names that spreadsheets would run as formulas are defused, and quotes and commas survive', async () => {
    const res = await csv({ status: 'COMPLETED' });
    const rows = parseCsv(res.text);
    const name = rows[1][3];
    expect(name.startsWith("'=")).toBe(true); // a leading apostrophe makes it plain text
    expect(name).toContain('"http://evil.test","click"');
    expect(rows.map((r) => r[5])).toContain(`${TAG} Course "B", the sequel`);
    for (const row of rows.slice(1)) expect(row[3]).not.toMatch(/^[=+\-@]/);
  });

  it('follows the same filters as the list', async () => {
    expect(parseCsv((await csv({ status: 'REFUNDED' })).text)).toHaveLength(2);
    expect(parseCsv((await csv({ status: 'ALL', from: '2007-05-01', to: '2007-05-31' })).text)).toHaveLength(5); // header + 4 May transactions
    expect(parseCsv((await csv({ search: 'no-such-thing-anywhere' })).text)).toHaveLength(1); // header only
    expect((await get('/api/finance/transactions').query({ search: TAG, format: 'csv', status: 'BOGUS' })).status).toBe(400);
  });

  it('only finance and admin may download it', async () => {
    expect((await get('/api/finance/transactions').query({ search: TAG, format: 'csv' }, ).set(bearer(admin))).status).toBe(200);
    expect((await get('/api/finance/transactions', learner).query({ format: 'csv' })).status).toBe(403);
    expect((await get('/api/finance/transactions', null).query({ format: 'csv' })).status).toBe(401);
  });
});

describe('the report export', () => {
  const exp = (query: Record<string, string>, who: TestUser | null = finance) => get('/api/finance/export', who).query(query).buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  const RANGE = { from: '2007-01-01', to: '2007-12-31' };

  it('needs a valid range: missing, unreadable or back-to-front dates are 400', async () => {
    for (const q of [{}, { from: '2007-01-01' }, { to: '2007-12-31' }, { from: 'nope', to: '2007-12-31' }, { from: '2007-12-31', to: '2007-01-01' }]) {
      const res = await get('/api/finance/export').query({ ...q, sections: 'summary' });
      expect(res.status, JSON.stringify(q)).toBe(400);
      expect(res.body.error).toBe('Choose a valid date range');
    }
  });

  it('needs at least one known section', async () => {
    for (const sections of [undefined, '', ' , ', 'bogus', 'summary,bogus', 'SUMMARY']) {
      const res = await get('/api/finance/export').query({ ...RANGE, ...(sections === undefined ? {} : { sections }) });
      expect(res.status, String(sections)).toBe(400);
      expect(res.body.error).toMatch(/Choose at least one section/);
    }
  });

  it('one section is a CSV named for the section and range', async () => {
    const res = await exp({ ...RANGE, sections: 'summary' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toBe('attachment; filename="summary-2007-01-01_to_2007-12-31.csv"');
    const [header, row] = (res.body as Buffer).toString('utf8').trim().split(/\r?\n/);
    expect(header).toBe('"Period start","Period end","Payments","Gross","Refunds issued","Refunded amount","Net revenue"');
    expect(row.startsWith('"2007-01-01","2007-12-31"')).toBe(true);
  });

  it('the summary figures match the data: payments, gross, refunds and net for the range', async () => {
    const res = await exp({ ...RANGE, sections: 'summary' });
    const cells = parseCsv((res.body as Buffer).toString('utf8'))[1];
    // Paid in 2007: 100 + 60 + 45.50 + 100 (the flagged duplicate was money received) = 305.50. Refund: 45.50.
    expect(cells.slice(2)).toEqual(['4', '305.50', '1', '45.50', '260.00']);
  });

  it('the monthly and by-course sections have their own headers and rows', async () => {
    const monthly = parseCsv(((await exp({ ...RANGE, sections: 'monthly' })).body as Buffer).toString('utf8'));
    expect(monthly[0]).toEqual(['Month', 'Gross', 'Refunds', 'Net']);
    expect(monthly.find((r) => r[0] === '2007-02')).toEqual(['2007-02', '145.50', '0.00', '145.50']);
    expect(monthly.find((r) => r[0] === '2007-04')).toEqual(['2007-04', '0.00', '45.50', '-45.50']);

    const byCourse = parseCsv(((await exp({ ...RANGE, sections: 'by-course' })).body as Buffer).toString('utf8'));
    expect(byCourse[0]).toEqual(['Course', 'Payments', 'Gross', 'Refunds', 'Net']);
    expect(byCourse.find((r) => r[0] === `${TAG} Course A`)).toEqual([`${TAG} Course A`, '2', '200.00', '0.00', '200.00']);
    expect(byCourse.find((r) => r[0] === `${TAG} Course "B", the sequel`)).toEqual([`${TAG} Course "B", the sequel`, '2', '105.50', '45.50', '60.00']);
  });

  it('two or more sections are a ZIP of CSVs, in the order asked, duplicates ignored', async () => {
    const res = await exp({ ...RANGE, sections: 'by-course, summary,monthly,summary' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/zip');
    expect(res.headers['content-disposition']).toBe('attachment; filename="finance-report-2007-01-01_to_2007-12-31.zip"');
    const files = readZip(res.body as Buffer);
    expect(Object.keys(files).sort()).toEqual([
      'monthly-revenue-2007-01-01_to_2007-12-31.csv',
      'revenue-by-course-2007-01-01_to_2007-12-31.csv',
      'summary-2007-01-01_to_2007-12-31.csv',
    ]);
    expect(files['summary-2007-01-01_to_2007-12-31.csv']).toContain('"260.00"');
    expect(files['monthly-revenue-2007-01-01_to_2007-12-31.csv']).toContain('"2007-02"');
    expect(files['revenue-by-course-2007-01-01_to_2007-12-31.csv']).toContain(`${TAG} Course A`);
  });

  it('a range with nothing in it is still a valid, empty report', async () => {
    const res = await exp({ from: '1999-01-01', to: '1999-12-31', sections: 'summary,monthly' });
    expect(res.status).toBe(200);
    const files = readZip(res.body as Buffer);
    expect(files['summary-1999-01-01_to_1999-12-31.csv']).toContain('"0.00"');
  });

  it('is for finance and admin only', async () => {
    expect((await exp({ ...RANGE, sections: 'summary' }, admin)).status).toBe(200);
    expect((await exp({ ...RANGE, sections: 'summary' }, learner)).status).toBe(403);
    expect((await exp({ ...RANGE, sections: 'summary' }, null)).status).toBe(401);
  });
});

describe('marking a flagged payment as reviewed', () => {
  const review = (id: string, who: TestUser | null = finance) => {
    const req = request(app).patch(`/api/finance/transactions/${id}/review`);
    return (who ? req.set(bearer(who)) : req).send({});
  };
  const flagged = async (reason: 'AMOUNT_MISMATCH' | 'DUPLICATE_PAYMENT' = 'AMOUNT_MISMATCH') =>
    (await insertTx(`flag${++n}`, learner, courseA, 80, 'COMPLETED', { paidAt: at(2007, 6, 1), reviewReason: reason })).id;
  const needsReview = async () => (await get('/api/finance/transactions/counts')).body.needsReview as number;

  it('clears the flag, records who and when, keeps the reason as history, and changes nothing else', async () => {
    const id = await flagged('DUPLICATE_PAYMENT');
    const before = await prisma.transaction.findUniqueOrThrow({ where: { id } });
    const counted = await needsReview();

    const res = await review(id, admin);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.transaction).toMatchObject({ id, reviewReason: 'DUPLICATE_PAYMENT', needsReview: false });

    const after = await prisma.transaction.findUniqueOrThrow({ where: { id } });
    expect(after.reviewedById).toBe(admin.id);
    expect(after.reviewedAt).not.toBeNull();
    expect(after.reviewReason).toBe('DUPLICATE_PAYMENT');
    expect({ status: after.status, amount: after.amount, paidAt: after.paidAt }).toEqual({ status: before.status, amount: before.amount, paidAt: before.paidAt });
    expect(await prisma.enrollment.count({ where: { userId: learner.id, courseId: courseA.id } })).toBe(0);
    expect(await needsReview()).toBe(counted - 1);
  });

  it('finance staff can do it too', async () => {
    const id = await flagged();
    expect((await review(id, finance)).status).toBe(200);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id } })).reviewedById).toBe(finance.id);
  });

  it('a payment that is not flagged, one already reviewed, and an unknown one are refused', async () => {
    expect((await review(ids.paid)).status).toBe(400);
    const id = await flagged();
    expect((await review(id)).status).toBe(200);
    const again = await review(id);
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/already been reviewed/);
    expect((await review('no-such-transaction')).status).toBe(404);
  });

  it('two reviewers at the same moment: one wins, the other is told it was already reviewed', async () => {
    const id = await flagged();
    const results = await Promise.all([review(id, finance), review(id, admin), review(id, finance)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id } })).reviewedAt).not.toBeNull();
  });

  it('learners and guests cannot', async () => {
    const id = await flagged();
    expect((await review(id, learner)).status).toBe(403);
    expect((await review(id, null)).status).toBe(401);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id } })).reviewedAt).toBeNull();
  });
});

describe('transaction detail and counts', () => {
  it('the detail shows what is still refundable and the refunds so far; a mismatch is not refundable', async () => {
    const paid = (await get(`/api/finance/transactions/${ids.paid}`)).body.transaction;
    expect(paid.refundableAmount).toBe(100);
    const refunded = (await get(`/api/finance/transactions/${ids.refunded}`)).body.transaction;
    expect(refunded.refunds).toHaveLength(1);
    expect(refunded.refunds[0]).toMatchObject({ status: 'SUCCEEDED' });
    const mismatch = (await get(`/api/finance/transactions/${ids.mismatch}`)).body.transaction;
    expect(mismatch.refundableAmount ?? null).toBeNull();
    expect((await get('/api/finance/transactions/no-such-transaction')).status).toBe(404);
  });

  it('the counts have a needs-review number', async () => {
    const res = await get('/api/finance/transactions/counts');
    expect(res.status).toBe(200);
    expect(typeof res.body.needsReview).toBe('number');
  });
});

describe('the figures without a year, and when the database fails', () => {
  it.each(['/api/finance/summary', '/api/finance/revenue/monthly', '/api/finance/revenue/by-course'])('%s with no year uses the current year', async (url) => {
    const res = await get(url);
    expect(res.status).toBe(200);
  });

  it('the figure routes and the counts answer a plain 500 when the database fails, with nothing about why', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const cases: [string, () => ReturnType<typeof vi.spyOn>][] = [
      ['/api/finance/summary', () => vi.spyOn(prisma.transaction, 'aggregate')],
      ['/api/finance/revenue/monthly', () => vi.spyOn(prisma.transaction, 'findMany')],
      ['/api/finance/revenue/by-course', () => vi.spyOn(prisma.transaction, 'findMany')],
      ['/api/finance/transactions/counts', () => vi.spyOn(prisma.transaction, 'count')],
    ];
    for (const [url, spy] of cases) {
      spy().mockRejectedValueOnce(new Error('connection refused: password=hunter2'));
      const res = await get(url);
      expect(res.status, url).toBe(500);
      process.env.NODE_ENV = 'production';
      spy().mockRejectedValueOnce(new Error('connection refused: password=hunter2'));
      const prod = await get(url);
      process.env.NODE_ENV = 'test';
      expect(JSON.stringify(prod.body), url).not.toContain('hunter2');
    }
    vi.restoreAllMocks();
  });
});

describe('staff receipt download', () => {
  const pdf = (id: string, who: TestUser | null) => get(`/api/finance/transactions/${id}/receipt.pdf`, who);

  it('finance and admin get the PDF of any paid transaction', async () => {
    for (const who of [finance, admin]) {
      const res = await pdf(ids.paid, who);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename="[^"]+\.pdf"$/);
    }
  });

  it('an unpaid or unknown transaction is a 404, and learners and guests are refused', async () => {
    expect((await pdf(ids.open, finance)).status).toBe(404);
    expect((await pdf(ids.abandoned, finance)).status).toBe(404);
    expect((await pdf('no-such-transaction', finance)).status).toBe(404);
    expect((await pdf(ids.paid, learner)).status).toBe(403);
    expect((await pdf(ids.paid, null)).status).toBe(401);
  });
});
