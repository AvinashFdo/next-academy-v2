import type Stripe from 'stripe';
import { errors as StripeErrors } from 'stripe';
import { AppError } from '../utils/errors';
import prisma from '../utils/prisma';
import { Prisma, RefundStatus } from '../generated/prisma';
import { getStripe } from '../utils/stripe';
import { fromMinorUnits, toMinorUnits } from '../utils/money';
import { isDuplicateEvent, recordEventOnly, type WebhookResult } from './stripeEvents';
import { queueRefundConfirmation, type RefundNotice } from './purchaseEmails';
import { queueFinanceAlert } from './financeAlerts';

// ─── Refund rules (Phase 9b) ──────────────────────────────────────────────────
// 1. Our database is changed ONLY by this webhook, never by the admin's Refund
//    button (which just asks Stripe) and never by the browser. A refund made in
//    the Stripe dashboard takes exactly the same path.
// 2. charge.refunded, refund.created, refund.updated and refund.failed all run
//    the same sync: take the payment intent from the event, read ALL of its
//    refunds from Stripe, and make our refunds ledger match. Because it re-reads
//    the current state, event order does not matter and a replay is harmless.
// 3. The stripe_events marker, the ledger, the transaction, the enrolment and
//    the certificate change in ONE database transaction (all or nothing; a
//    failure is a 500 so Stripe retries).
// 4. Only a refund of the FULL amount takes access away. A partial refund is
//    recorded and shown but changes neither access nor the certificate.
// 5. A refund only touches the enrolment that this very payment bought. A
//    refund of a duplicate payment, or of an old purchase after a re-purchase,
//    never removes access that a different payment gave.

export const REFUND_REVOCATION_REASON = 'Payment refunded';

// If a refund event arrives for a payment we cannot find, a very recent event
// may simply have beaten the checkout webhook: answer 500 so Stripe retries.
const RETRY_WINDOW_MS = 10 * 60 * 1000;

const mapStatus = (status: string | null): RefundStatus => {
  switch (status) {
    case 'succeeded':
      return 'SUCCEEDED';
    case 'failed':
      return 'FAILED';
    case 'canceled':
      return 'CANCELED';
    default:
      // pending, requires_action
      return 'PENDING';
  }
};

// Counts towards "money going back to the customer": succeeded and pending.
const COUNTED: RefundStatus[] = ['SUCCEEDED', 'PENDING'];

const paymentIntentIdOf = (obj: Stripe.Charge | Stripe.Refund): string | null => {
  const pi = obj.payment_intent;
  if (!pi) return null;
  return typeof pi === 'string' ? pi : pi.id;
};

export const processRefundEvent = async (event: Stripe.Event): Promise<WebhookResult> => {
  if (await prisma.stripeEvent.findUnique({ where: { id: event.id }, select: { id: true } })) return 'duplicate';

  const object = event.data.object as unknown as Stripe.Charge | Stripe.Refund;
  const paymentIntentId = paymentIntentIdOf(object);
  if (!paymentIntentId) {
    console.warn('[webhook] refund event without a payment intent — nothing applied', { eventId: event.id, type: event.type });
    await recordEventOnly(event);
    return 'ignored';
  }

  const tx = await prisma.transaction.findUnique({ where: { stripePaymentIntentId: paymentIntentId } });
  if (!tx) {
    if (Date.now() - event.created * 1000 < RETRY_WINDOW_MS) {
      // Possibly ahead of checkout.session.completed — let Stripe retry.
      throw new Error(`Refund event ${event.id} for payment intent ${paymentIntentId} has no transaction yet`);
    }
    console.warn('[webhook] refund event does not match any recorded transaction — nothing applied', {
      eventId: event.id, type: event.type, paymentIntentId,
    });
    await recordEventOnly(event);
    return 'ignored';
  }

  // Read the current state of every refund of this payment from Stripe (before
  // the DB transaction: if Stripe cannot be reached this throws, nothing is
  // written, and Stripe retries).
  const stripe = getStripe();
  const refunds: Stripe.Refund[] = [];
  for await (const r of stripe.refunds.list({ payment_intent: paymentIntentId, limit: 100 })) refunds.push(r);

  // Which admin pressed the button (we put their id in the refund's metadata).
  const requestedBy = refunds.map((r) => r.metadata?.requestedBy).filter((v): v is string => !!v);
  const knownAdmins = requestedBy.length
    ? new Set((await prisma.user.findMany({ where: { id: { in: requestedBy } }, select: { id: true } })).map((u) => u.id))
    : new Set<string>();

  // Refund emails are collected in the transaction and sent only after it commits.
  let notices: RefundNotice[] = [];
  let failures: { stripeRefundId: string; amountMinor: number; reason: string | null }[] = [];
  try {
    await prisma.$transaction(async (db) => {
      notices = [];
      failures = [];
      // 1. Idempotency marker, in the same transaction as everything below.
      await db.stripeEvent.create({ data: { id: event.id, type: event.type } });

      // 2. Ledger: one row per Stripe refund.
      const existing = new Map(
        (await db.refund.findMany({ where: { transactionId: tx.id }, select: { stripeRefundId: true, status: true } })).map((r) => [
          r.stripeRefundId,
          r.status,
        ])
      );
      let newlyFailed = false;
      const newlySucceeded: Stripe.Refund[] = [];
      const newlyFailedRefunds: Stripe.Refund[] = [];
      for (const r of refunds) {
        const status = mapStatus(r.status);
        // A confirmation goes out the first time a refund is SUCCEEDED (not while it is still pending).
        if (status === 'SUCCEEDED' && existing.get(r.id) !== 'SUCCEEDED') newlySucceeded.push(r);
        const initiatedById = r.metadata?.requestedBy && knownAdmins.has(r.metadata.requestedBy) ? r.metadata.requestedBy : null;
        if (status === 'FAILED' && existing.get(r.id) !== 'FAILED') {
          newlyFailed = true;
          newlyFailedRefunds.push(r);
        }
        await db.refund.upsert({
          where: { stripeRefundId: r.id },
          create: {
            transactionId: tx.id,
            stripeRefundId: r.id,
            amount: fromMinorUnits(r.amount, r.currency.toUpperCase()),
            currency: r.currency.toUpperCase(),
            status,
            reason: r.reason ?? null,
            initiatedById,
            refundedAt: new Date(r.created * 1000),
          },
          update: { status, reason: r.reason ?? null },
        });
      }

      // 3. Totals, from the ledger as it now stands.
      const counted = refunds.filter((r) => COUNTED.includes(mapStatus(r.status)));
      const refundedMinor = counted.reduce((sum, r) => sum + r.amount, 0);
      const lastRefundAt = counted.length ? new Date(Math.max(...counted.map((r) => r.created)) * 1000) : null;
      const data: Prisma.TransactionUpdateInput = { amountRefunded: fromMinorUnits(refundedMinor, tx.currency) };

      // A payment that never completed (e.g. an amount mismatch) is recorded in
      // the ledger but its status, enrolment and certificate are left alone.
      const wasPaid = tx.status === 'COMPLETED' || tx.status === 'REFUNDED';
      const fullyRefunded = wasPaid && refundedMinor >= toMinorUnits(tx.amount, tx.currency);

      let revokeAccess = false;
      let restoreAccess = false;
      if (fullyRefunded && tx.status !== 'REFUNDED') {
        data.status = 'REFUNDED';
        data.refundedAt = lastRefundAt;
        revokeAccess = true;
      } else if (!fullyRefunded && tx.status === 'REFUNDED') {
        // A refund that had counted as complete failed or was cancelled.
        data.status = 'COMPLETED';
        data.refundedAt = null;
        restoreAccess = true;
      } else if (fullyRefunded && lastRefundAt) {
        data.refundedAt = lastRefundAt;
      }
      if (newlyFailed && wasPaid) {
        for (const r of newlyFailedRefunds) failures.push({ stripeRefundId: r.id, amountMinor: r.amount, reason: r.failure_reason ?? null });
        // Someone has to pay the customer back another way.
        data.reviewReason = 'REFUND_FAILED';
        data.reviewedAt = null;
        data.reviewedBy = { disconnect: true };
      }
      await db.transaction.update({ where: { id: tx.id }, data });

      // Learner notices (only for a payment that had really been paid).
      if (wasPaid && newlySucceeded.length) {
        const holder = await db.enrollment.findUnique({
          where: { userId_courseId: { userId: tx.userId, courseId: tx.courseId } },
          select: { stripePaymentIntentId: true },
        });
        const givesAccess = holder?.stripePaymentIntentId === paymentIntentId;
        const succeeded = refunds
          .filter((r) => COUNTED.includes(mapStatus(r.status)))
          .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
        for (const r of newlySucceeded) {
          const cumulativeMinor = succeeded
            .filter((x) => x.created < r.created || (x.created === r.created && x.id.localeCompare(r.id) <= 0))
            .reduce((sum, x) => sum + x.amount, 0);
          notices.push({
            stripeRefundId: r.id,
            transactionId: tx.id,
            amountMinor: r.amount,
            cumulativeMinor,
            createdAt: new Date(r.created * 1000),
            // "Your access has ended" only when this refund completed a full refund of the payment that gave the access.
            endedAccess: givesAccess && cumulativeMinor >= toMinorUnits(tx.amount, tx.currency),
          });
        }
      }

      // 4. Access and certificate, only for the enrolment this payment bought.
      if (revokeAccess || restoreAccess) {
        const enrolment = await db.enrollment.findUnique({
          where: { userId_courseId: { userId: tx.userId, courseId: tx.courseId } },
          select: { id: true, paymentStatus: true, stripePaymentIntentId: true },
        });
        const ownsAccess = !!enrolment && enrolment.stripePaymentIntentId === paymentIntentId;

        if (ownsAccess && revokeAccess && enrolment!.paymentStatus === 'PAID') {
          await db.enrollment.update({ where: { id: enrolment!.id }, data: { paymentStatus: 'REFUNDED' } });
          await db.certificate.updateMany({
            where: { userId: tx.userId, courseId: tx.courseId, revokedAt: null },
            data: { revokedAt: new Date(), revokedReason: REFUND_REVOCATION_REASON, revokedById: null, revocationSource: 'REFUND' },
          });
        }
        if (ownsAccess && restoreAccess && enrolment!.paymentStatus === 'REFUNDED') {
          await db.enrollment.update({ where: { id: enrolment!.id }, data: { paymentStatus: 'PAID' } });
          await restoreRefundRevokedCertificates(db, tx.userId, tx.courseId);
        }
      }
    });
    // Committed: now (and only for the delivery that wrote the event row) tell the learner.
    for (const notice of notices) void queueRefundConfirmation(notice);
    for (const failure of failures) void queueFinanceAlert(tx.id, { kind: 'refund-failed', ...failure });
    return 'processed';
  } catch (err) {
    if (await isDuplicateEvent(err, event.id)) return 'duplicate';
    throw err;
  }
};

// Only certificates revoked BECAUSE of a refund come back automatically; an
// admin's own (MANUAL) revocation is never undone by a payment.
export const restoreRefundRevokedCertificates = (db: Prisma.TransactionClient, userId: string, courseId: string) =>
  db.certificate.updateMany({
    where: { userId, courseId, revocationSource: 'REFUND' },
    data: { revokedAt: null, revokedReason: null, revokedById: null, revocationSource: null },
  });

// ─── Admin "Refund" button ────────────────────────────────────────────────────
// Only asks Stripe to refund. It writes NOTHING to our database: the refund
// webhook (above) is the single place that records a refund, so a refund made
// here and one made in the Stripe dashboard behave identically.
export const REFUND_REASONS = ['requested_by_customer', 'duplicate', 'fraudulent'] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];

export const requestRefund = async (
  transactionId: string,
  adminId: string,
  input: { amount?: number; reason?: string }
) => {
  const tx = await prisma.transaction.findUnique({ where: { id: transactionId } });
  if (!tx) throw new AppError('Transaction not found', 404);
  if (tx.reviewReason === 'AMOUNT_MISMATCH' || !tx.stripePaymentIntentId) {
    throw new AppError('This payment cannot be refunded here. Refund it from the Stripe dashboard.', 400);
  }
  if (tx.status !== 'COMPLETED') {
    throw new AppError(
      tx.status === 'REFUNDED' ? 'This payment has already been fully refunded.' : 'Only a completed payment can be refunded.',
      400
    );
  }

  let reason: RefundReason | undefined;
  if (input.reason !== undefined && input.reason !== '') {
    if (!REFUND_REASONS.includes(input.reason as RefundReason)) {
      throw new AppError(`Reason must be one of: ${REFUND_REASONS.join(', ')}`, 400);
    }
    reason = input.reason as RefundReason;
  }

  const paidMinor = toMinorUnits(tx.amount, tx.currency);
  const refundedMinor = toMinorUnits(tx.amountRefunded, tx.currency);
  const remainingMinor = paidMinor - refundedMinor;
  if (remainingMinor <= 0) throw new AppError('Nothing is left to refund on this payment.', 400);

  let amountMinor = remainingMinor;
  if (input.amount !== undefined && input.amount !== null) {
    if (typeof input.amount !== 'number' || !Number.isFinite(input.amount) || input.amount <= 0) {
      throw new AppError('Refund amount must be greater than zero.', 400);
    }
    amountMinor = toMinorUnits(input.amount, tx.currency);
    if (amountMinor < 1) throw new AppError('Refund amount must be greater than zero.', 400);
    if (amountMinor > remainingMinor) {
      throw new AppError(`Refund amount cannot be more than the ${fromMinorUnits(remainingMinor, tx.currency).toFixed(2)} still refundable.`, 400);
    }
  }

  // Same click (or a double click before the webhook lands) = same key, so
  // Stripe makes at most one refund. The ledger row count keeps a retry after a
  // failed refund from being answered with the old, failed one.
  const ledgerCount = await prisma.refund.count({ where: { transactionId: tx.id } });
  const idempotencyKey = `refund_${tx.id}_${amountMinor}_${refundedMinor}_${ledgerCount}`;

  try {
    const refund = await getStripe().refunds.create(
      {
        payment_intent: tx.stripePaymentIntentId,
        amount: amountMinor,
        ...(reason ? { reason } : {}),
        metadata: { requestedBy: adminId, transactionId: tx.id },
      },
      { idempotencyKey }
    );
    return { refundId: refund.id, status: refund.status, amount: fromMinorUnits(amountMinor, tx.currency).toNumber() };
  } catch (err) {
    if (err instanceof StripeErrors.StripeError) {
      console.error('[refund] Stripe refused the refund', { transactionId: tx.id, code: err.code, message: err.message });
      throw new AppError(`Stripe could not refund this payment: ${err.message}`, 400);
    }
    throw err;
  }
};
