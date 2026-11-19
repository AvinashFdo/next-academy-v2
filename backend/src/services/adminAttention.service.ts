import prisma from '../utils/prisma';
import { Prisma } from '../generated/prisma';

// "Needs attention" (Phase 13): live counts and the newest few items, shown in the bell
// and on the dashboard. There is no notifications table: each group is a query over the
// real data, so an item disappears by itself once it is dealt with.

/** A review waits when it is new (PENDING) or the learner edited it after publication. */
export const reviewWaitingWhere: Prisma.ReviewWhereInput = { OR: [{ status: 'PENDING' }, { pendingAt: { not: null } }] };
export const paymentsToCheckWhere: Prisma.TransactionWhereInput = { reviewReason: { not: null }, reviewedAt: null };
export const failedCertificatesWhere: Prisma.CertificateWhereInput = { renderError: { not: null }, revokedAt: null };

const ITEMS = 3;
const CACHE_MS = 30_000;

export type AttentionRole = 'ADMIN' | 'FINANCE';

const excerpt = (text: string | null | undefined) => {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  return t.length > 60 ? `${t.slice(0, 60).trimEnd()}…` : t;
};

const load = async (role: AttentionRole) => {
  const payments = async () => {
    const [count, rows] = await Promise.all([
      prisma.transaction.count({ where: paymentsToCheckWhere }),
      prisma.transaction.findMany({
        where: paymentsToCheckWhere, orderBy: { createdAt: 'desc' }, take: ITEMS,
        select: { id: true, orderRef: true, reviewReason: true, createdAt: true, user: { select: { name: true } }, course: { select: { title: true } } },
      }),
    ]);
    return {
      count,
      items: rows.map((t) => ({ id: t.id, orderRef: t.orderRef, reason: t.reviewReason, learner: t.user.name, course: t.course.title, at: t.createdAt })),
    };
  };

  if (role === 'FINANCE') {
    const p = await payments();
    return { total: p.count, groups: { payments: p } };
  }

  const [reviewCount, reviewRows, p, certCount, certRows, draftCount, draftRows] = await Promise.all([
    prisma.review.count({ where: reviewWaitingWhere }),
    prisma.review.findMany({
      where: reviewWaitingWhere, orderBy: [{ pendingAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }], take: ITEMS,
      select: {
        id: true, rating: true, comment: true, pendingRating: true, pendingComment: true, pendingAt: true, createdAt: true,
        user: { select: { name: true } }, course: { select: { title: true } },
      },
    }),
    payments(),
    prisma.certificate.count({ where: failedCertificatesWhere }),
    prisma.certificate.findMany({
      where: failedCertificatesWhere, orderBy: { renderAttentionAt: 'desc' }, take: ITEMS,
      select: { id: true, certificateNumber: true, recipientName: true, courseTitleSnapshot: true, renderAttentionAt: true, issuedAt: true },
    }),
    prisma.course.count({ where: { status: 'DRAFT' } }),
    prisma.course.findMany({ where: { status: 'DRAFT' }, orderBy: { updatedAt: 'desc' }, take: ITEMS, select: { id: true, title: true, updatedAt: true } }),
  ]);

  const reviews = {
    count: reviewCount,
    items: reviewRows.map((r) => {
      const edited = r.pendingAt != null;
      return {
        id: r.id,
        edited,
        learner: r.user.name,
        course: r.course.title,
        rating: edited ? r.pendingRating ?? r.rating : r.rating,
        excerpt: excerpt(edited ? r.pendingComment : r.comment),
        at: r.pendingAt ?? r.createdAt,
      };
    }),
  };
  const certificates = {
    count: certCount,
    items: certRows.map((c) => ({ id: c.id, certificateNumber: c.certificateNumber, learner: c.recipientName, course: c.courseTitleSnapshot, at: c.renderAttentionAt ?? c.issuedAt })),
  };
  const drafts = { count: draftCount, items: draftRows.map((c) => ({ id: c.id, title: c.title, at: c.updatedAt })) };

  return { total: reviewCount + p.count + certCount + draftCount, groups: { reviews, payments: p, certificates, drafts } };
};

const cache = new Map<AttentionRole, { at: number; value: Awaited<ReturnType<typeof load>> }>();

/** Called after any successful write, so the next read is live (the cache is only a guard against polling). */
export const invalidateAttention = () => cache.clear();

export const getAttention = async (role: AttentionRole, fresh = false) => {
  const hit = cache.get(role);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = await load(role);
  cache.set(role, { at: Date.now(), value });
  return value;
};
