import prisma from '../utils/prisma';
import { Prisma, TransactionStatus } from '../generated/prisma';
import { toNumber } from '../utils/money';
import { AppError } from '../utils/errors';

// Money rules used by every finance figure (summary, charts, admin dashboard):
//  • A payment counts in the period it was PAID (paidAt), never when its
//    checkout was merely started (createdAt) — checkout rows are created for
//    every attempt, including abandoned ones.
//  • A refund counts in the period it was REFUNDED (refundedAt).
//  • Gross = payments received in the period. Refunds = refunds issued in the
//    period. Net revenue (the headline) = gross − refunds.
//  • COMPLIMENTARY (admin-granted) enrolments have no Transaction at all, so
//    they never appear here.
// A REFUNDED transaction was still a payment, so gross includes it; the refund
// itself is subtracted in the month it happened.
const PAID_STATUSES: TransactionStatus[] = ['COMPLETED', 'REFUNDED'];

// ─── Shared: gross / refunds / net for a date range ───────────────────────────

export const getRevenueBetween = async (from: Date, to?: Date) => {
  const range = { gte: from, ...(to && { lt: to }) };

  const [payments, refunds] = await Promise.all([
    prisma.transaction.aggregate({
      where: { status: { in: PAID_STATUSES }, paidAt: range },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.transaction.aggregate({
      where: { status: 'REFUNDED', refundedAt: range },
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
    prisma.transaction.findMany({
      where: { status: 'REFUNDED', refundedAt: { gte: start, lt: end } },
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
    prisma.transaction.findMany({
      where: { status: 'REFUNDED', refundedAt: { gte: start, lt: end } },
      select: { amount: true, course: { select: { id: true, title: true } } },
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
  for (const t of refunds) entry(t.course).revenue -= toNumber(t.amount);

  return [...byCourse.values()]
    .map((e) => ({ ...e, revenue: Math.round(e.revenue * 100) / 100 }))
    .sort((a, b) => b.revenue - a.revenue);
};

// ─── Transactions list, filterable + paginated ─────────────────────────────────

interface TransactionFilters {
  status?: TransactionStatus;
  search?: string;
  from?: Date;
  to?: Date;
  page?: number;
  limit?: number;
}

const TRANSACTION_STATUSES: TransactionStatus[] = ['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'];

// With no status, the list shows real payments only (COMPLETED + REFUNDED).
// Pending and failed rows are checkout attempts, not payments; ask for them
// explicitly. The date range filters on the payment date (paidAt), or on the
// attempt date (createdAt) for the unpaid statuses, which have no paidAt.
const buildTransactionWhere = (filters: TransactionFilters): Prisma.TransactionWhereInput => {
  const { status, search, from, to } = filters;
  if (status && !TRANSACTION_STATUSES.includes(status)) {
    throw new AppError(`Status must be one of: ${TRANSACTION_STATUSES.join(', ')}`, 400);
  }

  const where: Prisma.TransactionWhereInput = { status: status ?? { in: PAID_STATUSES } };

  if (from || to) {
    const range = { ...(from && { gte: from }), ...(to && { lte: to }) };
    if (status === 'PENDING' || status === 'FAILED') where.createdAt = range;
    else where.paidAt = range;
  }

  if (search) {
    where.OR = [
      { user: { name: { contains: search, mode: 'insensitive' } } },
      { user: { email: { contains: search, mode: 'insensitive' } } },
      { course: { title: { contains: search, mode: 'insensitive' } } },
      { orderRef: { contains: search, mode: 'insensitive' } },
      { stripePaymentIntentId: { contains: search, mode: 'insensitive' } },
      { stripeCheckoutSessionId: { contains: search, mode: 'insensitive' } },
    ];
  }
  return where;
};

const orderFor = (status?: TransactionStatus): Prisma.TransactionOrderByWithRelationInput =>
  status === 'PENDING' || status === 'FAILED' ? { createdAt: 'desc' } : { paidAt: 'desc' };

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
    createdAt: t.createdAt,
    user: t.user,
    course: t.course,
  }));

  return { transactions: rows, total, page, limit, totalPages: Math.ceil(total / limit) };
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
    status: t.status,
  }));
};
