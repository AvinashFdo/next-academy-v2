import { md } from '../markup';
import type { KvRow } from '../blocks';
import type { FinanceAlertData, TemplateDef } from '../types';

// 4.9 Finance alert (internal: every active Admin and Finance user, never a learner)
export const financeAlert: TemplateDef<FinanceAlertData> = {
  from: 'alerts',
  subject: (d) =>
    d.kind === 'mismatch'
      ? `[Needs review] Amount mismatch · ${d.orderRef}`
      : d.kind === 'duplicate'
        ? `[Needs review] Duplicate payment · ${d.orderRef}`
        : `[Action needed] Refund failed · ${d.orderRef}`,
  preheader: (d) =>
    d.kind === 'mismatch'
      ? `Stripe reports ${d.amountPaid} paid, but the course price was ${d.expectedAmount}.`
      : d.kind === 'duplicate'
        ? `${d.learnerName} paid twice for ${d.courseTitle}. The duplicate needs a refund.`
        : `Stripe couldn't refund ${d.refundAmount} to ${d.learnerName}'s card.`,
  why: () => md`You're receiving this because you're an Admin or Finance user on Altitude Learning Lab. Everyone with those roles gets these alerts.`,
  blocks: (d) => {
    const failed = d.kind === 'refund-failed';
    const rows: KvRow[] = [
      ['Order reference', d.orderRef],
      ['Learner', `${d.learnerName} · ${d.learnerEmail}`],
      ['Course', d.courseTitle],
      ...(d.kind === 'mismatch'
        ? ([['Expected', d.expectedAmount ?? ''], ['Paid', d.amountPaid ?? '']] as KvRow[])
        : d.kind === 'duplicate'
          ? ([['Amount', d.amountPaid ?? ''], ['Earlier order', d.relatedOrderRef ?? '']] as KvRow[])
          : ([['Refund amount', d.refundAmount ?? ''], ['Stripe reason', d.stripeFailureReason ?? 'Not given']] as KvRow[])),
      ['Payment intent', d.stripePaymentIntentId],
      [failed ? 'Failed at' : 'Flagged at', d.flaggedAt],
    ];
    return [
      { eyebrow: failed ? ['danger', 'REFUND FAILED'] : ['warn', 'NEEDS REVIEW'] },
      { h1: failed ? 'A refund failed' : 'A payment needs review' },
      {
        note:
          d.kind === 'mismatch'
            ? ['warn', md`**Amount mismatch.** Stripe reports ${d.amountPaid} paid, but the course price at checkout was ${d.expectedAmount}. Check the course price and any coupon set up in Stripe.`]
            : d.kind === 'duplicate'
              ? ['warn', md`**Duplicate payment.** ${d.learnerName} paid for ${d.courseTitle} twice. This payment came after order ${d.relatedOrderRef}. They're enrolled once. Refund the duplicate in Stripe.`]
              : ['danger', md`**Stripe couldn't complete the refund.** Reason: ${d.stripeFailureReason ?? 'not given'}. The learner hasn't been refunded yet.`],
      },
      { kv: rows },
      { btn: ['Open in admin', d.adminUrl] },
      {
        small: failed
          ? md`Try the refund again in Stripe, or contact the learner to arrange another way. The order stays in Needs review until it's resolved.`
          : md`Nothing has changed automatically. The order stays in Needs review until someone marks it as reviewed.`,
      },
    ];
  },
};
