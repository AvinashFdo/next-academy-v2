import prisma from '../utils/prisma';
import { Prisma, RefundStatus, TransactionStatus } from '../generated/prisma';
import { toNumber } from '../utils/money';
import { AppError } from '../utils/errors';

// Money rules used by every finance figure (summary, charts, admin dashboard):
//  • A payment counts in the period it was PAID (paidAt), never when its
//    checkout was merely started (createdAt) — checkout rows are created for
//    every attempt, including abandoned ones.
//  • A refund counts in the period Stripe created it (the refunds ledger's
//    refundedAt), whether it was full or partial. Only succeeded and pending
//    refunds count; failed and cancelled ones never moved money.
//  • A refund of a payment that was never counted as revenue (an amount
//    mismatch, an unpaid checkout) stays in the ledger but is not subtracted.
//  • Gross = payments received in the period. Refunds = refunds issued in the
//    period. Net revenue (the headline) = gross − refunds.
//  • COMPLIMENTARY (admin-granted) enrolments have no Transaction at all, so
//    they never appear here.
// A REFUNDED transaction was still a payment, so gross includes it; the refund
// itself is subtracted in the month it happened.
const PAID_STATUSES: TransactionStatus[] = ['COMPLETED', 'REFUNDED'];

// The refunds that reduce revenue in a date range (one ledger row per Stripe refund).
const COUNTED_REFUNDS: RefundStatus[] = ['SUCCEEDED', 'PENDING'];
const revenueRefunds = (range: { gte?: Date; lt?: Date; lte?: Date }): Prisma.RefundWhereInput => ({
  status: { in: COUNTED_REFUNDS },
  refundedAt: range,
  transaction: { status: { in: PAID_STATUSES } },
});

// ─── Shared: gross / refunds / net for a date range ───────────────────────────

export const getRevenueBetween = async (from: Date, to?: Date) => {
  const range = { gte: from, ...(to && { lt: to }) };

  const [payments, refunds] = await Promise.all([
    prisma.transaction.aggregate({
      where: { status: { in: PAID_STATUSES }, paidAt: range },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.refund.aggregate({
      where: revenueRefunds(range),
      _sum: { amount: true },
      _count: true,
    }),
  ]);

  const gross = toNumber(payments._sum.amount);
  const refunded = toNumber(refunds._sum.amount);
  return {
    gross,
    refunds: refunded,
    net: Math.round((gross - refunded) * 100) / 100,
    paymentCount: payments._count,
    refundCount: refunds._count,
  };
};

// ─── Summary: net / gross / refunds this month and year, year-on-year ────────

export const getFinanceSummary = async (year?: number) => {
  const targetYear = year ?? new Date().getFullYear();
  const now = new Date();
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [month, ytd, prevYtd] = await Promise.all([
    getRevenueBetween(startOfThisMonth),
    getRevenueBetween(new Date(targetYear, 0, 1), new Date(targetYear + 1, 0, 1)),
    getRevenueBetween(new Date(targetYear - 1, 0, 1), new Date(targetYear, 0, 1)),
  ]);

  const yoyChangePercent = prevYtd.net > 0 ? Math.round(((ytd.net - prevYtd.net) / prevYtd.net) * 100) : null;

  return {
    // Headline figures are net of refunds.
    revenueThisMonth: month.net,
    revenueYtd: ytd.net,
    revenuePrevYtd: prevYtd.net,
    yoyChangePercent,
    // Gross and refunds, shown as separate KPIs.
    grossRevenueThisMonth: month.gross,
    grossRevenueYtd: ytd.gross,
    refundAmountThisMonth: month.refunds,
    refundAmount: ytd.refunds,
    refundCount: ytd.refundCount,
    // Payments received in the year.
    transactionCount: ytd.paymentCount,
  };
};

// ─── Monthly revenue for a given year ──────────────────────────────────────────

export const getMonthlyRevenue = async (year?: number) => {
  const targetYear = year ?? new Date().getFullYear();
  const start = new Date(targetYear, 0, 1);
  const end = new Date(targetYear + 1, 0, 1);

  const [payments, refunds] = await Promise.all([
    prisma.transaction.findMany({
      where: { status: { in: PAID_STATUSES }, paidAt: { gte: start, lt: end } },
      select: { amount: true, paidAt: true },
    }),
    prisma.refund.findMany({
      where: revenueRefunds({ gte: start, lt: end }),
      select: { amount: true, refundedAt: true },
    }),
  ]);

  const months = Array.from({ length: 12 }).map((_, i) => ({ month: i + 1, gross: 0, refunds: 0, revenue: 0 }));
  for (const t of payments) months[t.paidAt!.getMonth()].gross += toNumber(t.amount);
  for (const t of refunds) months[t.refundedAt!.getMonth()].refunds += toNumber(t.amount);
  for (const m of months) {
    m.gross = Math.round(m.gross * 100) / 100;
    m.refunds = Math.round(m.refunds * 100) / 100;
    m.revenue = Math.round((m.gross - m.refunds) * 100) / 100; // net
  }

  return months;
};

// ─── Revenue by course for a given year (net of refunds) ──────────────────────

export const getRevenueByCourse = async (year?: number) => {
  const targetYear = year ?? new Date().getFullYear();
  const start = new Date(targetYear, 0, 1);
  const end = new Date(targetYear + 1, 0, 1);

  const [payments, refunds] = await Promise.all([
    prisma.transaction.findMany({
      where: { status: { in: PAID_STATUSES }, paidAt: { gte: start, lt: end } },
      select: { amount: true, course: { select: { id: true, title: true } } },
    }),
    prisma.refund.findMany({
      where: revenueRefunds({ gte: start, lt: end }),
      select: { amount: true, transaction: { select: { course: { select: { id: true, title: true } } } } },
    }),
  ]);

  const byCourse = new Map<string, { courseId: string; courseTitle: string; revenue: number; count: number }>();
  const entry = (course: { id: string; title: string }) => {
    let e = byCourse.get(course.id);
    if (!e) {
      e = { courseId: course.id, courseTitle: course.title, revenue: 0, count: 0 };
      byCourse.set(course.id, e);
    }
    return e;
  };
  for (const t of payments) {
    const e = entry(t.course);
    e.revenue += toNumber(t.amount);
    e.count += 1;
  }
  for (const r of refunds) entry(r.transaction.course).revenue -= toNumber(r.amount);

  return [...byCourse.values()]
    .map((e) => ({ ...e, revenue: Math.round(e.revenue * 100) / 100 }))
    .sort((a, b) => b.revenue - a.revenue);
};

// ─── Transactions list, filterable + paginated ─────────────────────────────────

// A tab is a stored status, "ALL" (every status) or "NEEDS_REVIEW" (flagged and
// not yet reviewed). With no tab the list shows real payments only.
export type TransactionTab = TransactionStatus | 'ALL' | 'NEEDS_REVIEW';

interface TransactionFilters {
  status?: TransactionTab;
  search?: string;
  from?: Date;
  to?: Date;
  page?: number;
  limit?: number;
}

const TRANSACTION_TABS: TransactionTab[] = ['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED', 'ALL', 'NEEDS_REVIEW'];

// The date range filters on the payment date (paidAt). Unpaid checkout attempts
// have no paidAt, so they use the attempt date (createdAt) instead.
const dateClause = (tab: TransactionTab | undefined, range: { gte?: Date; lte?: Date }): Prisma.TransactionWhereInput => {
  if (tab === 'PENDING' || tab === 'FAILED') return { createdAt: range };
  // The Refunded tab is dated by when the refund happened, like the revenue figures.
  if (tab === 'REFUNDED') return { refundedAt: range };
  if (tab === 'ALL' || tab === 'NEEDS_REVIEW') return { OR: [{ paidAt: range }, { paidAt: null, createdAt: range }] };
  return { paidAt: range };
};

const buildTransactionWhere = (filters: TransactionFilters): Prisma.TransactionWhereInput => {
  const { status, search, from, to } = filters;
  if (status && !TRANSACTION_TABS.includes(status)) {
    throw new AppError(`Status must be one of: ${TRANSACTION_TABS.join(', ')}`, 400);
  }

  const and: Prisma.TransactionWhereInput[] = [];

  if (status === 'ALL') {
    // every status
  } else if (status === 'NEEDS_REVIEW') {
    and.push({ reviewReason: { not: null }, reviewedAt: null });
  } else if (status === 'PENDING') {
    // A flagged payment is money received, not a pending checkout.
    and.push({ status: 'PENDING', reviewReason: null });
  } else {
    and.push({ status: status ?? { in: PAID_STATUSES } });
  }

  if (from || to) and.push(dateClause(status, { ...(from && { gte: from }), ...(to && { lte: to }) }));

  if (search) {
    and.push({
      OR: [
        { user: { name: { contains: search, mode: 'insensitive' } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { course: { title: { contains: search, mode: 'insensitive' } } },
        { orderRef: { contains: search, mode: 'insensitive' } },
        { stripePaymentIntentId: { contains: search, mode: 'insensitive' } },
        { stripeCheckoutSessionId: { contains: search, mode: 'insensitive' } },
      ],
    });
  }
  return { AND: and };
};

const orderFor = (status?: TransactionTab): Prisma.TransactionOrderByWithRelationInput[] =>
  status === 'PENDING' || status === 'FAILED'
    ? [{ createdAt: 'desc' }]
    : status === 'REFUNDED'
    ? [{ refundedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }]
    : [{ paidAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }];

// The id a finance user would look up in the Stripe dashboard: the payment
// intent once there is one, otherwise the checkout session. Rows still holding
// the "pending_<orderRef>" placeholder have no Stripe id yet.
const stripeIdFor = (t: { stripePaymentIntentId: string | null; stripeCheckoutSessionId: string }): string | null =>
  t.stripePaymentIntentId ?? (t.stripeCheckoutSessionId.startsWith('pending_') ? null : t.stripeCheckoutSessionId);

export const getTransactions = async (filters: TransactionFilters = {}) => {
  const { status, page = 1, limit = 20 } = filters;
  const where = buildTransactionWhere(filters);

  const [transactions, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true } },
      },
      orderBy: orderFor(status),
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.transaction.count({ where }),
  ]);

  // Explicit fields only (no receipt email or card details), and numbers
  // rather than Decimal strings.
  const rows = transactions.map((t) => ({
    id: t.id,
    orderRef: t.orderRef,
    stripeId: stripeIdFor(t),
    status: t.status,
    amount: toNumber(t.amount),
    originalAmount: toNumber(t.originalAmount),
    discountAmount: toNumber(t.discountAmount),
    currency: t.currency,
    paidAt: t.paidAt,
    refundedAt: t.refundedAt,
    amountRefunded: toNumber(t.amountRefunded),
    createdAt: t.createdAt,
    reviewReason: t.reviewReason,
    needsReview: !!t.reviewReason && !t.reviewedAt,
    user: t.user,
    course: t.course,
  }));

  return { transactions: rows, total, page, limit, totalPages: Math.ceil(total / limit) };
};

// Unreviewed flagged payments, regardless of the date range, so the badge on the
// Needs review tab never hides something that needs attention.
export const getTransactionCounts = async () => ({
  needsReview: await prisma.transaction.count({ where: { reviewReason: { not: null }, reviewedAt: null } }),
});

// Link to the payment in the Stripe dashboard: the test-mode path when the
// secret key is a test key, the live path otherwise. Null when Stripe has no id
// for this transaction yet.
const stripeDashboardUrl = (t: { stripePaymentIntentId: string | null; stripeCheckoutSessionId: string }): string | null => {
  const base = `https://dashboard.stripe.com${process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ? '/test' : ''}`;
  if (t.stripePaymentIntentId) return `${base}/payments/${encodeURIComponent(t.stripePaymentIntentId)}`;
  if (!t.stripeCheckoutSessionId.startsWith('pending_')) return `${base}/checkout/sessions/${encodeURIComponent(t.stripeCheckoutSessionId)}`;
  return null;
};

export const getTransactionDetail = async (id: string) => {
  const t = await prisma.transaction.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true } },
      course: { select: { id: true, title: true } },
      reviewedBy: { select: { id: true, name: true } },
      refunds: { orderBy: { createdAt: 'asc' }, include: { initiatedBy: { select: { id: true, name: true } } } },
    },
  });
  if (!t) throw new AppError('Transaction not found', 404);
  const refundable = Math.max(toNumber(t.amount) - toNumber(t.amountRefunded), 0);

  // For a duplicate payment, the order that enrolled the learner first.
  const firstOrder =
    t.reviewReason === 'DUPLICATE_PAYMENT'
      ? await prisma.transaction.findFirst({
          where: { userId: t.userId, courseId: t.courseId, status: { in: PAID_STATUSES }, id: { not: t.id } },
          orderBy: { paidAt: 'asc' },
          select: { orderRef: true },
        })
      : null;

  return {
    id: t.id,
    orderRef: t.orderRef,
    status: t.status,
    amount: toNumber(t.amount),
    originalAmount: toNumber(t.originalAmount),
    discountAmount: toNumber(t.discountAmount),
    currency: t.currency,
    // What Stripe reported, only when it differed from the expected amount.
    amountReceived: t.amountReceived === null ? null : toNumber(t.amountReceived),
    currencyReceived: t.currencyReceived,
    stripePaymentIntentId: t.stripePaymentIntentId,
    stripeCheckoutSessionId: t.stripeCheckoutSessionId.startsWith('pending_') ? null : t.stripeCheckoutSessionId,
    stripeDashboardUrl: stripeDashboardUrl(t),
    cardBrand: t.cardBrand,
    cardLast4: t.cardLast4,
    paidAt: t.paidAt,
    refundedAt: t.refundedAt,
    amountRefunded: toNumber(t.amountRefunded),
    // What an admin can still refund; null when the Refund button does not apply
    // (not completed, no payment intent, or an amount-mismatch row).
    refundableAmount:
      t.status === 'COMPLETED' && !!t.stripePaymentIntentId && t.reviewReason !== 'AMOUNT_MISMATCH' ? refundable : null,
    refunds: t.refunds.map((r) => ({
      id: r.id,
      amount: toNumber(r.amount),
      status: r.status,
      reason: r.reason,
      refundedAt: r.refundedAt,
      createdAt: r.createdAt,
      initiatedBy: r.initiatedBy,
    })),
    createdAt: t.createdAt,
    reviewReason: t.reviewReason,
    needsReview: !!t.reviewReason && !t.reviewedAt,
    reviewedAt: t.reviewedAt,
    reviewedBy: t.reviewedBy,
    relatedOrderRef: firstOrder?.orderRef ?? null,
    user: t.user,
    course: t.course,
  };
};

// Clears the flag only: it does not enrol, refund or change the payment. The
// reason is kept as history, with who reviewed it and when.
export const markTransactionReviewed = async (id: string, reviewerId: string) => {
  const t = await prisma.transaction.findUnique({ where: { id }, select: { reviewReason: true } });
  if (!t) throw new AppError('Transaction not found', 404);
  if (!t.reviewReason) throw new AppError('This transaction is not flagged for review', 400);
  // Conditional update so two reviewers cannot both "win".
  const result = await prisma.transaction.updateMany({
    where: { id, reviewReason: { not: null }, reviewedAt: null },
    data: { reviewedAt: new Date(), reviewedById: reviewerId },
  });
  if (result.count === 0) throw new AppError('This transaction has already been reviewed', 409);
  return getTransactionDetail(id);
};

export const getTransactionsForExport = async (filters: Omit<TransactionFilters, 'page' | 'limit'> = {}) => {
  const transactions = await prisma.transaction.findMany({
    where: buildTransactionWhere(filters),
    include: {
      user: { select: { name: true, email: true } },
      course: { select: { title: true } },
    },
    orderBy: orderFor(filters.status),
  });

  return transactions.map((t) => ({
    date: t.paidAt ?? t.createdAt,
    orderRef: t.orderRef,
    stripeId: stripeIdFor(t),
    learner: t.user.name,
    email: t.user.email,
    course: t.course.title,
    amount: toNumber(t.amount),
    currency: t.currency,
    // FAILED is shown as "Abandoned" everywhere in the product.
    status: t.status === 'FAILED' ? 'ABANDONED' : t.status,
    review: t.reviewReason ? (t.reviewedAt ? `${t.reviewReason} (reviewed)` : t.reviewReason) : '',
  }));
};

// ─── Report export: any date range, same rules as the overview ─────────────────

export type ReportSection = 'summary' | 'monthly' | 'by-course';

const round2 = (n: number) => Math.round(n * 100) / 100;

// "from" and "to" are both inclusive, as picked in the date range picker.
export const getReportData = async (from: Date, to: Date, sections: ReportSection[]) => {
  const range = { gte: from, lte: to };
  const needLines = sections.includes('monthly') || sections.includes('by-course');

  const [summary, payments, refunds] = await Promise.all([
    sections.includes('summary')
      ? Promise.all([
          prisma.transaction.aggregate({ where: { status: { in: PAID_STATUSES }, paidAt: range }, _sum: { amount: true }, _count: true }),
          prisma.refund.aggregate({ where: revenueRefunds(range), _sum: { amount: true }, _count: true }),
        ])
      : Promise.resolve(null),
    needLines
      ? prisma.transaction.findMany({
          where: { status: { in: PAID_STATUSES }, paidAt: range },
          select: { amount: true, paidAt: true, course: { select: { id: true, title: true } } },
        })
      : Promise.resolve([]),
    needLines
      ? prisma.refund.findMany({
          where: revenueRefunds(range),
          select: { amount: true, refundedAt: true, transaction: { select: { course: { select: { id: true, title: true } } } } },
        })
      : Promise.resolve([]),
  ]);

  const out: {
    summary?: { gross: number; refunds: number; net: number; paymentCount: number; refundCount: number };
    monthly?: { month: string; gross: number; refunds: number; net: number }[];
    byCourse?: { course: string; payments: number; gross: number; refunds: number; net: number }[];
  } = {};

  if (summary) {
    const gross = toNumber(summary[0]._sum.amount);
    const refunded = toNumber(summary[1]._sum.amount);
    out.summary = { gross, refunds: refunded, net: round2(gross - refunded), paymentCount: summary[0]._count, refundCount: summary[1]._count };
  }

  if (sections.includes('monthly')) {
    const byMonth = new Map<string, { gross: number; refunds: number }>();
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const cell = (k: string) => byMonth.get(k) ?? byMonth.set(k, { gross: 0, refunds: 0 }).get(k)!;
    for (const t of payments) cell(key(t.paidAt!)).gross += toNumber(t.amount);
    for (const r of refunds) cell(key(r.refundedAt)).refunds += toNumber(r.amount);
    out.monthly = [...byMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, gross: round2(v.gross), refunds: round2(v.refunds), net: round2(v.gross - v.refunds) }));
  }

  if (sections.includes('by-course')) {
    const byCourse = new Map<string, { course: string; payments: number; gross: number; refunds: number }>();
    const cell = (c: { id: string; title: string }) =>
      byCourse.get(c.id) ?? byCourse.set(c.id, { course: c.title, payments: 0, gross: 0, refunds: 0 }).get(c.id)!;
    for (const t of payments) { const e = cell(t.course); e.payments += 1; e.gross += toNumber(t.amount); }
    for (const r of refunds) cell(r.transaction.course).refunds += toNumber(r.amount);
    out.byCourse = [...byCourse.values()]
      .map((e) => ({ ...e, gross: round2(e.gross), refunds: round2(e.refunds), net: round2(e.gross - e.refunds) }))
      .sort((a, b) => b.net - a.net);
  }

  return out;
};
