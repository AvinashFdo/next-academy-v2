import prisma from '../utils/prisma';
import { fromMinorUnits, toMinorUnits, toNumber } from '../utils/money';
import { queueTemplate, sendTemplate, type SendResult } from '../emails/send';
import { appUrl } from '../emails/config';
import { capitaliseBrand, firstNameOf, formatDate, formatDiscount, formatMoney } from '../emails/format';

// Builders for the purchase-related emails. They read what they need from the
// database and send through the logged sender, so they must be called AFTER the
// transaction that caused the email has committed.

const learnUrl = (courseId: string) => `${appUrl()}/learner/courses/${courseId}/learn`;
// The receipt PDF needs a signed-in session, so the email links to the purchase
// history, which opens the receipt.
const receiptUrl = (transactionId: string) => `${appUrl()}/learner/profile?tab=purchases&receipt=${transactionId}`;

/** Absolute URL of a course thumbnail, or null (mail clients cannot read relative ones). */
const courseImageUrl = (thumbnail: string | null): string | null => {
  if (!thumbnail) return null;
  if (/^https?:\/\//i.test(thumbnail)) return thumbnail;
  const base =
    process.env.PUBLIC_API_URL || (process.env.NODE_ENV !== 'production' ? `http://localhost:${process.env.PORT || 5000}` : '');
  return base ? `${base.replace(/\/+$/, '')}${thumbnail.startsWith('/') ? '' : '/'}${thumbnail}` : null;
};

const courseBlock = async (course: { id: string; type: string; thumbnail: string | null; title: string }) => {
  const lessons = await prisma.lesson.count({ where: { courseId: course.id } });
  const count = `${lessons} lesson${lessons === 1 ? '' : 's'}`;
  return {
    courseTitle: course.title,
    courseMeta: course.type === 'FREE' ? `Free · ${count}` : `Lifetime access · ${count}`,
    courseImageUrl: courseImageUrl(course.thumbnail),
    learnUrl: learnUrl(course.id),
  };
};

const transactionWithRelations = (transactionId: string) =>
  prisma.transaction.findUnique({
    where: { id: transactionId },
    include: { user: { select: { id: true, name: true, email: true } }, course: { select: { id: true, title: true, type: true, thumbnail: true } } },
  });

type TransactionForEmail = NonNullable<Awaited<ReturnType<typeof transactionWithRelations>>>;

const receiptData = async (tx: TransactionForEmail) => {
  const original = toNumber(tx.originalAmount);
  const discount = toNumber(tx.discountAmount);
  return {
    firstName: firstNameOf(tx.user.name),
    email: tx.user.email,
    ...(await courseBlock(tx.course)),
    orderRef: tx.orderRef,
    paidAt: formatDate(tx.paidAt ?? tx.createdAt),
    originalAmount: formatMoney(original, tx.currency),
    discount: discount > 0 ? { amount: formatDiscount(discount, tx.currency), label: `${Math.round((discount / original) * 100)}% off` } : null,
    amountPaid: formatMoney(toNumber(tx.amount), tx.currency),
    cardBrand: capitaliseBrand(tx.cardBrand),
    cardLast4: tx.cardLast4,
    receiptUrl: receiptUrl(tx.id),
  };
};

/** After the checkout webhook has enrolled the learner. Once per purchase. */
export const queuePurchaseReceipt = async (transactionId: string): Promise<void> => {
  try {
    const tx = await transactionWithRelations(transactionId);
    if (!tx || tx.status !== 'COMPLETED') return;
    queueTemplate('purchase-receipt', tx.user.email, await receiptData(tx), { dedupeKey: `purchase-receipt:${tx.id}` });
  } catch (err) {
    console.error('[email] could not prepare the purchase receipt:', err);
  }
};

/** "Email me a copy" (the learner's own request, so no dedupe). Null when the receipt does not exist or is not theirs. */
export const sendReceiptCopy = async (userId: string, transactionId: string): Promise<SendResult | null> => {
  const tx = await transactionWithRelations(transactionId);
  if (!tx || tx.userId !== userId || (tx.status !== 'COMPLETED' && tx.status !== 'REFUNDED')) return null;
  return sendTemplate('purchase-receipt', tx.user.email, await receiptData(tx));
};

/** Free enrolment, or an admin giving access (complimentary). */
export const queueEnrolmentConfirmation = async (userId: string, courseId: string, source: 'free' | 'complimentary'): Promise<void> => {
  try {
    const [user, course] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
      prisma.course.findUnique({ where: { id: courseId }, select: { id: true, title: true, type: true, thumbnail: true } }),
    ]);
    if (!user || !course) return;
    queueTemplate('enrolment-confirmation', user.email, {
      firstName: firstNameOf(user.name),
      email: user.email,
      ...(await courseBlock(course)),
      source,
    });
  } catch (err) {
    console.error('[email] could not prepare the enrolment confirmation:', err);
  }
};

export interface RefundNotice {
  stripeRefundId: string;
  transactionId: string;
  /** This refund, in minor units. */
  amountMinor: number;
  /** Everything refunded up to and including this refund, in minor units. */
  cumulativeMinor: number;
  /** When Stripe created the refund. */
  createdAt: Date;
  /** The refund ended the learner's access (a full refund of the payment that gave it). */
  endedAccess: boolean;
}

/** One email per Stripe refund, the first time its ledger row is SUCCEEDED. */
export const queueRefundConfirmation = async (notice: RefundNotice): Promise<void> => {
  try {
    const tx = await transactionWithRelations(notice.transactionId);
    if (!tx) return;
    const currency = tx.currency;
    // Minor units to an amount using the currency's own decimals (2 for USD, 0 for JPY), the same
    // helpers checkout uses, never a fixed 100.
    const minor = (n: number) => fromMinorUnits(n, currency).toNumber();
    const paid = toNumber(tx.amount);
    const remaining = minor(toMinorUnits(tx.amount, currency) - notice.cumulativeMinor);
    // A refund of a payment that was flagged as a duplicate gets its own wording:
    // they were charged twice and their access is unaffected.
    const duplicate = tx.reviewReason === 'DUPLICATE_PAYMENT';
    const full = !duplicate && notice.endedAccess;
    queueTemplate(
      'refund-confirmation',
      tx.user.email,
      {
        firstName: firstNameOf(tx.user.name),
        email: tx.user.email,
        kind: duplicate ? 'duplicate' : full ? 'full' : 'partial',
        courseTitle: tx.course.title,
        orderRef: tx.orderRef,
        refundedAt: formatDate(notice.createdAt),
        originalAmount: formatMoney(paid, currency),
        refundAmount: formatMoney(minor(notice.amountMinor), currency),
        remainingAmount: !full && !duplicate && remaining > 0 ? formatMoney(remaining, currency) : null,
        cardBrand: capitaliseBrand(tx.cardBrand),
        cardLast4: tx.cardLast4,
        receiptUrl: receiptUrl(tx.id),
        learnUrl: full ? null : learnUrl(tx.course.id),
      },
      { dedupeKey: `refund-confirmation:${notice.stripeRefundId}` }
    );
  } catch (err) {
    console.error('[email] could not prepare the refund confirmation:', err);
  }
};
