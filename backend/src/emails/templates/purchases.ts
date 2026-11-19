import { md } from '../markup';
import type { Block, KvRow } from '../blocks';
import type { EnrolmentConfirmationData, PurchaseReceiptData, RefundConfirmationData, TemplateDef } from '../types';

// "Visa ending 4242"; just "Card" when Stripe gave us no last four.
const cardLabel = (d: { cardBrand?: string | null; cardLast4?: string | null }): string =>
  d.cardLast4 ? `${d.cardBrand || 'Card'} ending ${d.cardLast4}` : d.cardBrand || 'Card';

// 4.4 Purchase receipt + enrolment
export const purchaseReceipt: TemplateDef<PurchaseReceiptData> = {
  subject: (d) => `Your receipt for ${d.courseTitle}`,
  preheader: (d) => `You're enrolled. ${d.amountPaid} paid · order ${d.orderRef}.`,
  why: (d) => md`You're receiving this because you bought a course on Altitude Learning Lab using ${d.email}.`,
  blocks: (d) => {
    const rows: KvRow[] = [
      ['Order reference', d.orderRef],
      ['Date', d.paidAt],
      ['Paid with', cardLabel(d)],
      ...(d.discount ? ([['Price', d.originalAmount], [`Discount (${d.discount.label})`, d.discount.amount]] as KvRow[]) : []),
      ['Total paid', d.amountPaid, 'total'],
    ];
    return [
      { eyebrow: ['success', 'PAYMENT RECEIVED'] },
      { h1: "You're enrolled!" },
      { p: md`Hi ${d.firstName}, thanks for your order. **${d.courseTitle}** is ready whenever you are.` },
      { course: { title: d.courseTitle, meta: d.courseMeta, img: d.courseImageUrl } },
      { btn: ['Start learning', d.learnUrl] },
      { h2: 'Receipt' },
      { kv: rows },
      { link: ['View or download your receipt', d.receiptUrl] },
      { small: md`Payment processed securely by Stripe. Keep this email for your records.` },
    ];
  },
};

// 4.5 Enrolment confirmation (free and complimentary)
export const enrolmentConfirmation: TemplateDef<EnrolmentConfirmationData> = {
  subject: (d) => `You're enrolled in ${d.courseTitle}`,
  preheader: (d) =>
    d.source === 'free' ? "It's free and ready whenever you are." : "You've been given complimentary access. There's nothing to pay.",
  why: (d) =>
    d.source === 'free'
      ? md`You're receiving this because you enrolled in a course on Altitude Learning Lab using ${d.email}.`
      : md`You're receiving this because the Altitude Learning Lab team enrolled ${d.email} in a course.`,
  blocks: (d) => [
    { eyebrow: d.source === 'free' ? ['info', 'FREE COURSE'] : ['lilac', 'COMPLIMENTARY ACCESS'] },
    { h1: `Welcome to ${d.courseTitle}` },
    {
      p:
        d.source === 'free'
          ? md`Hi ${d.firstName}, you're enrolled in this free course. Start whenever you like.`
          : md`Hi ${d.firstName}, the Altitude team has given you complimentary access to this course. There's nothing to pay.`,
    },
    { course: { title: d.courseTitle, meta: d.courseMeta, img: d.courseImageUrl } },
    { btn: ['Start learning', d.learnUrl] },
    { small: md`You'll find it any time in **My learning**. Your progress saves as you go.` },
  ],
};

// 4.6 Refund confirmation
export const refundConfirmation: TemplateDef<RefundConfirmationData> = {
  subject: (d) =>
    d.kind === 'duplicate'
      ? `Refund for your duplicate payment: ${d.courseTitle}`
      : d.kind === 'full'
        ? `Your refund for ${d.courseTitle}`
        : `Partial refund for ${d.courseTitle}`,
  preheader: (d) =>
    d.kind === 'full'
      ? `${d.refundAmount} is on its way back to your card. Your course access has ended.`
      : d.kind === 'duplicate'
        ? `You were charged twice. ${d.refundAmount} is on its way back to your card. Your access is unaffected.`
        : `${d.refundAmount} is on its way back to your card. You keep full access to the course.`,
  why: (d) => md`You're receiving this because a refund was issued for an order placed with ${d.email}.`,
  blocks: (d) => {
    if (d.kind === 'duplicate') {
      return [
        { eyebrow: ['info', 'DUPLICATE PAYMENT REFUNDED'] },
        { h1: "We've refunded your duplicate payment" },
        { p: md`Hi ${d.firstName}, you were charged twice for **${d.courseTitle}**. We've refunded the extra charge of **${d.refundAmount}**.` },
        {
          kv: [
            ['Order reference', d.orderRef],
            ['Charge refunded', d.originalAmount],
            ['Refunded', d.refundAmount, 'total'],
            ['Refunded to', cardLabel(d)],
            ['Refund date', d.refundedAt],
          ],
        },
        { note: ['success', md`**Your access is unaffected.** You're still enrolled in ${d.courseTitle}, with all your progress.`] },
        { small: md`Refunds usually take 5 to 10 working days to appear on your statement, depending on your bank.` },
        ...(d.learnUrl
          ? ([{ btn: ['Continue learning', d.learnUrl] }, { link: ['View receipt', d.receiptUrl] }] as Block[])
          : ([{ btn: ['View receipt', d.receiptUrl] }] as Block[])),
      ];
    }
    const full = d.kind === 'full';
    const rows: KvRow[] = [
      ['Order reference', d.orderRef],
      ['Original payment', d.originalAmount],
      full ? ['Refunded', d.refundAmount, 'total'] : ['Refunded', d.refundAmount],
      ...(!full && d.remainingAmount ? ([['You paid', d.remainingAmount, 'total']] as KvRow[]) : []),
      ['Refunded to', cardLabel(d)],
      ['Refund date', d.refundedAt],
    ];
    const blocks: Block[] = [
      { eyebrow: ['info', full ? 'REFUND ISSUED' : 'PARTIAL REFUND'] },
      { h1: full ? "We've refunded your order" : "We've issued a partial refund" },
      { p: md`Hi ${d.firstName}, we've refunded **${d.refundAmount}** for **${d.courseTitle}**.` },
      { kv: rows },
      {
        note: full
          ? ['warn', md`**Your access to ${d.courseTitle} has ended.** Your progress is saved, so it'll still be there if you enrol again.`]
          : ['success', md`**You keep full access** to ${d.courseTitle}, including your progress.`],
      },
      { small: md`Refunds usually take 5 to 10 working days to appear on your statement, depending on your bank.` },
    ];
    if (full || !d.learnUrl) blocks.push({ btn: ['View receipt', d.receiptUrl] });
    else blocks.push({ btn: ['Continue learning', d.learnUrl] }, { link: ['View receipt', d.receiptUrl] });
    return blocks;
  },
};
