import prisma from '../utils/prisma';
import { fromMinorUnits, toNumber } from '../utils/money';
import { sendTemplate } from '../emails/send';
import { appUrl } from '../emails/config';
import { firstNameOf, formatDateTime, formatMoney } from '../emails/format';

// Internal alerts for payments that need a human: an amount mismatch, a duplicate
// payment, or a refund Stripe could not complete. They go to every ACTIVE Admin
// and Finance user (one email each) and, if FINANCE_ALERT_EMAIL is set, to that
// shared address as well. Never to a learner. Each alert goes out once per
// transaction and reason (per refund for a failed refund) via the dedupe key.
// Call after the database transaction that raised the flag has committed.

const recipients = async (): Promise<{ name: string; email: string }[]> => {
  const staff = await prisma.user.findMany({
    where: { role: { in: ['ADMIN', 'FINANCE'] }, status: 'ACTIVE' },
    select: { name: true, email: true },
  });
  const extra = process.env.FINANCE_ALERT_EMAIL?.trim();
  if (extra && !staff.some((s) => s.email.toLowerCase() === extra.toLowerCase())) staff.push({ name: '', email: extra });
  return staff;
};

type Alert =
  | { kind: 'mismatch' }
  | { kind: 'duplicate' }
  | { kind: 'refund-failed'; stripeRefundId: string; amountMinor: number; reason: string | null };

export const queueFinanceAlert = async (transactionId: string, alert: Alert): Promise<void> => {
  try {
    const tx = await prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { user: { select: { name: true, email: true } }, course: { select: { title: true } } },
    });
    if (!tx) return;

    const currency = tx.currency;
    let relatedOrderRef: string | null = null;
    if (alert.kind === 'duplicate') {
      const earlier = await prisma.transaction.findFirst({
        where: { userId: tx.userId, courseId: tx.courseId, status: { in: ['COMPLETED', 'REFUNDED'] }, id: { not: tx.id } },
        orderBy: { paidAt: 'asc' },
        select: { orderRef: true },
      });
      relatedOrderRef = earlier?.orderRef ?? null;
    }

    const reasonKey = alert.kind === 'mismatch' ? 'AMOUNT_MISMATCH' : alert.kind === 'duplicate' ? 'DUPLICATE_PAYMENT' : `REFUND_FAILED:${alert.stripeRefundId}`;
    const base = {
      kind: alert.kind,
      orderRef: tx.orderRef,
      learnerName: tx.user.name,
      learnerEmail: tx.user.email,
      courseTitle: tx.course.title,
      expectedAmount: formatMoney(toNumber(tx.amount), currency),
      amountPaid:
        alert.kind === 'mismatch'
          ? tx.amountReceived === null ? 'a different amount' : formatMoney(toNumber(tx.amountReceived), tx.currencyReceived ?? currency)
          : formatMoney(toNumber(tx.amount), currency),
      relatedOrderRef,
      refundAmount: alert.kind === 'refund-failed' ? formatMoney(fromMinorUnits(alert.amountMinor, currency).toNumber(), currency) : null,
      stripeFailureReason: alert.kind === 'refund-failed' ? alert.reason : null,
      stripePaymentIntentId: tx.stripePaymentIntentId ?? 'not recorded',
      flaggedAt: formatDateTime(new Date()),
      adminUrl: `${appUrl()}/finance/transactions?order=${encodeURIComponent(tx.orderRef)}`,
    } as const;

    for (const person of await recipients()) {
      // Awaited one by one: a handful of staff, and each is logged and retried on its own.
      await sendTemplate(
        'finance-alert',
        person.email,
        { ...base, firstName: firstNameOf(person.name), email: person.email },
        { dedupeKey: `finance-alert:${tx.id}:${reasonKey}:${person.email.toLowerCase()}` }
      );
    }
  } catch (err) {
    console.error('[email] could not send the finance alert:', err);
  }
};
