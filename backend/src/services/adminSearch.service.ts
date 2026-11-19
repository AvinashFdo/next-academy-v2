import prisma from '../utils/prisma';
import { Prisma } from '../generated/prisma';
import { AppError } from '../utils/errors';

// ⌘K search (Phase 13): one endpoint for the admin palette. Case-insensitive
// substring match (ILIKE) on a few columns per group, 4 results each plus the
// total so the palette can offer "View all N". The data is small, so no
// trigram indexes yet; add them if this ever gets slow.

const PER_GROUP = 4;
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;

export type SearchScope = 'all' | 'courses' | 'learners' | 'transactions';
export type SearchRole = 'ADMIN' | 'FINANCE';

const ci = (q: string) => ({ contains: q, mode: 'insensitive' as const });

export const adminSearch = async (rawQuery: unknown, scope: SearchScope, role: SearchRole) => {
  const q = typeof rawQuery === 'string' ? rawQuery.trim().slice(0, MAX_QUERY) : '';
  if (q.length < MIN_QUERY) throw new AppError(`Type at least ${MIN_QUERY} characters to search.`, 400);

  // Finance gets transactions only, whatever the scope says.
  const wantCourses = role === 'ADMIN' && (scope === 'all' || scope === 'courses');
  const wantLearners = role === 'ADMIN' && (scope === 'all' || scope === 'learners');
  const wantTransactions = scope === 'all' || scope === 'transactions';

  const courseWhere: Prisma.CourseWhereInput = { OR: [{ title: ci(q) }, { slug: ci(q) }] };
  const learnerWhere: Prisma.UserWhereInput = { role: 'LEARNER', OR: [{ name: ci(q) }, { email: ci(q) }] };
  const transactionWhere: Prisma.TransactionWhereInput = {
    OR: [{ orderRef: ci(q) }, { receiptEmail: ci(q) }, { user: { name: ci(q) } }, { user: { email: ci(q) } }, { course: { title: ci(q) } }],
  };

  const [courses, courseTotal, learners, learnerTotal, transactions, transactionTotal] = await Promise.all([
    wantCourses
      ? prisma.course.findMany({
          where: courseWhere, orderBy: { updatedAt: 'desc' }, take: PER_GROUP,
          select: { id: true, title: true, slug: true, status: true, category: { select: { name: true } }, _count: { select: { modules: true, enrollments: true } } },
        })
      : [],
    wantCourses ? prisma.course.count({ where: courseWhere }) : 0,
    wantLearners
      ? prisma.user.findMany({
          where: learnerWhere, orderBy: { createdAt: 'desc' }, take: PER_GROUP,
          select: { id: true, name: true, email: true, status: true, _count: { select: { enrollments: true } } },
        })
      : [],
    wantLearners ? prisma.user.count({ where: learnerWhere }) : 0,
    wantTransactions
      ? prisma.transaction.findMany({
          where: transactionWhere, orderBy: { createdAt: 'desc' }, take: PER_GROUP,
          select: {
            id: true, orderRef: true, amount: true, currency: true, status: true, reviewReason: true, reviewedAt: true,
            user: { select: { name: true } }, course: { select: { title: true } },
          },
        })
      : [],
    wantTransactions ? prisma.transaction.count({ where: transactionWhere }) : 0,
  ]);

  return {
    courses: courses.map((c) => ({
      id: c.id, title: c.title, status: c.status, category: c.category?.name ?? null, modules: c._count.modules, learners: c._count.enrollments,
    })),
    learners: learners.map((u) => ({ id: u.id, name: u.name, email: u.email, status: u.status, courses: u._count.enrollments })),
    transactions: transactions.map((t) => ({
      id: t.id, orderRef: t.orderRef, amount: Number(t.amount), currency: t.currency, status: t.status,
      needsReview: t.reviewReason != null && t.reviewedAt == null, learner: t.user.name, course: t.course.title,
    })),
    totals: { courses: courseTotal, learners: learnerTotal, transactions: transactionTotal },
  };
};
