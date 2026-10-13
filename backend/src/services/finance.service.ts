import prisma from '../utils/prisma';
import { Prisma, TransactionStatus } from '../generated/prisma';
import { toNumber } from '../utils/money';

// ─── Summary: revenue this month / YTD / YoY, transaction count, refunds ─────

export const getFinanceSummary = async (year?: number) => {
  const targetYear = year ?? new Date().getFullYear();
  const now = new Date();
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfYear = new Date(targetYear, 0, 1);
  const endOfYear = new Date(targetYear + 1, 0, 1);
  const startOfPrevYear = new Date(targetYear - 1, 0, 1);
  const endOfPrevYear = new Date(targetYear, 0, 1);

  const [
    revenueThisMonth, revenueYtd, revenuePrevYtd,
    transactionCount, refundCount, refundAmount,
  ] = await Promise.all([
    prisma.transaction.aggregate({
      where: { status: 'COMPLETED', createdAt: { gte: startOfThisMonth } },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { status: 'COMPLETED', createdAt: { gte: startOfYear, lt: endOfYear } },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { status: 'COMPLETED', createdAt: { gte: startOfPrevYear, lt: endOfPrevYear } },
      _sum: { amount: true },
    }),
    prisma.transaction.count({ where: { status: 'COMPLETED', createdAt: { gte: startOfYear, lt: endOfYear } } }),
    prisma.transaction.count({ where: { status: 'REFUNDED', createdAt: { gte: startOfYear, lt: endOfYear } } }),
    prisma.transaction.aggregate({
      where: { status: 'REFUNDED', createdAt: { gte: startOfYear, lt: endOfYear } },
      _sum: { amount: true },
    }),
  ]);

  const ytd = toNumber(revenueYtd._sum.amount);
  const prevYtd = toNumber(revenuePrevYtd._sum.amount);
  const yoyChangePercent = prevYtd > 0 ? Math.round(((ytd - prevYtd) / prevYtd) * 100) : null;

  return {
    revenueThisMonth: toNumber(revenueThisMonth._sum.amount),
    revenueYtd: ytd,
    revenuePrevYtd: prevYtd,
    yoyChangePercent,
    transactionCount,
    refundCount,
    refundAmount: toNumber(refundAmount._sum.amount),
  };
};

// ─── Monthly revenue for a given year ──────────────────────────────────────────

export const getMonthlyRevenue = async (year?: number) => {
  const targetYear = year ?? new Date().getFullYear();
  const start = new Date(targetYear, 0, 1);
  const end = new Date(targetYear + 1, 0, 1);

  const transactions = await prisma.transaction.findMany({
    where: { status: 'COMPLETED', createdAt: { gte: start, lt: end } },
    select: { amount: true, createdAt: true },
  });

  const months = Array.from({ length: 12 }).map((_, i) => ({ month: i + 1, revenue: 0 }));
  for (const t of transactions) {
    months[t.createdAt.getMonth()].revenue += toNumber(t.amount);
  }

  return months;
};

// ─── Revenue by course for a given year ────────────────────────────────────────

export const getRevenueByCourse = async (year?: number) => {
  const targetYear = year ?? new Date().getFullYear();
  const start = new Date(targetYear, 0, 1);
  const end = new Date(targetYear + 1, 0, 1);

  const transactions = await prisma.transaction.findMany({
    where: { status: 'COMPLETED', createdAt: { gte: start, lt: end } },
    select: { amount: true, course: { select: { id: true, title: true } } },
  });

  const byCourse = new Map<string, { courseId: string; courseTitle: string; revenue: number; count: number }>();
  for (const t of transactions) {
    const existing = byCourse.get(t.course.id);
    if (existing) {
      existing.revenue += toNumber(t.amount);
      existing.count += 1;
    } else {
      byCourse.set(t.course.id, { courseId: t.course.id, courseTitle: t.course.title, revenue: toNumber(t.amount), count: 1 });
    }
  }

  return [...byCourse.values()].sort((a, b) => b.revenue - a.revenue);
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

export const getTransactions = async (filters: TransactionFilters = {}) => {
  const { status, search, from, to, page = 1, limit = 20 } = filters;

  const where: Prisma.TransactionWhereInput = {};
  if (status) where.status = status;
  if (from || to) {
    where.createdAt = { ...(from && { gte: from }), ...(to && { lte: to }) };
  }
  if (search) {
    where.OR = [
      { user: { name: { contains: search, mode: 'insensitive' } } },
      { user: { email: { contains: search, mode: 'insensitive' } } },
      { course: { title: { contains: search, mode: 'insensitive' } } },
      { stripePaymentIntentId: { contains: search, mode: 'insensitive' } },
    ];
  }

  const skip = (page - 1) * limit;

  const [transactions, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.transaction.count({ where }),
  ]);

  // Decimal columns would serialise as strings — hand the frontend numbers.
  const rows = transactions.map((t) => ({
    ...t,
    amount: toNumber(t.amount),
    originalAmount: toNumber(t.originalAmount),
    discountAmount: toNumber(t.discountAmount),
  }));

  return { transactions: rows, total, page, limit, totalPages: Math.ceil(total / limit) };
};

export const getTransactionsForExport = async (filters: Omit<TransactionFilters, 'page' | 'limit'> = {}) => {
  const { status, search, from, to } = filters;

  const where: Prisma.TransactionWhereInput = {};
  if (status) where.status = status;
  if (from || to) {
    where.createdAt = { ...(from && { gte: from }), ...(to && { lte: to }) };
  }
  if (search) {
    where.OR = [
      { user: { name: { contains: search, mode: 'insensitive' } } },
      { user: { email: { contains: search, mode: 'insensitive' } } },
      { course: { title: { contains: search, mode: 'insensitive' } } },
    ];
  }

  return prisma.transaction.findMany({
    where,
    include: {
      user: { select: { name: true, email: true } },
      course: { select: { title: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
};
