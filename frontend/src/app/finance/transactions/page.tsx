'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeftRight,
  Check,
  Clock,
  ExternalLink,
  Download,
  Hourglass,
  Loader2,
  TriangleAlert,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, getApiErrorMessage } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import { Input } from '@/components/ui/input';
import { downloadFile } from '@/lib/download';
import { PRESET_LABELS, formatRangeValue, valueForPreset } from '@/lib/dateRange';
import { formatPrice } from '@/lib/utils';
import { useDateRangeParams } from '@/hooks/useDateRangeParams';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import DateRangePicker from '@/components/common/DateRangePicker';
import Drawer from '@/components/common/Drawer';
import EmptyState from '@/components/common/EmptyState';
import SearchInput from '@/components/common/SearchInput';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import StatusPill, { type StatusPillStatus } from '@/components/common/StatusPill';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type TransactionStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';
type ReviewReason = 'AMOUNT_MISMATCH' | 'DUPLICATE_PAYMENT' | 'REFUND_FAILED';
type RefundStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED';
// ALL means every status. FAILED is stored for an expired checkout and is shown as "Abandoned".
type Tab = 'ALL' | 'COMPLETED' | 'PENDING' | 'REFUNDED' | 'FAILED' | 'NEEDS_REVIEW';

interface TransactionRow {
  id: string;
  orderRef: string;
  stripeId: string | null;
  status: TransactionStatus;
  amount: number;
  currency: string;
  paidAt: string | null;
  refundedAt: string | null;
  amountRefunded: number;
  createdAt: string;
  reviewReason: ReviewReason | null;
  needsReview: boolean;
  user: { id: string; name: string; email: string };
  course: { id: string; title: string };
}

interface TransactionsResponse {
  transactions: TransactionRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface TransactionDetail extends TransactionRow {
  originalAmount: number;
  discountAmount: number;
  amountReceived: number | null;
  currencyReceived: string | null;
  stripePaymentIntentId: string | null;
  stripeCheckoutSessionId: string | null;
  stripeDashboardUrl: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  /** What can still be refunded; null when the Refund button does not apply. */
  refundableAmount: number | null;
  refunds: { id: string; amount: number; status: RefundStatus; reason: string | null; refundedAt: string | null; createdAt: string; initiatedBy: { id: string; name: string } | null }[];
  reviewedAt: string | null;
  reviewedBy: { id: string; name: string } | null;
  relatedOrderRef: string | null;
}

const TABS: { value: Tab; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'REFUNDED', label: 'Refunded' },
  { value: 'FAILED', label: 'Abandoned' },
  { value: 'NEEDS_REVIEW', label: 'Needs review' },
];

const EMPTY: Record<Tab, { icon: LucideIcon; tile: string; title: string; description: string }> = {
  ALL: { icon: ArrowLeftRight, tile: 'bg-tint-strong', title: 'No transactions in this period', description: 'Nothing was bought between these dates. Try a wider date range.' },
  COMPLETED: { icon: Check, tile: 'bg-mint', title: 'No completed payments', description: 'Paid orders in the selected dates will show here.' },
  PENDING: { icon: Clock, tile: 'bg-butter', title: 'Nothing pending', description: 'Payments waiting for Stripe to confirm appear here. Most confirm within a few seconds.' },
  REFUNDED: { icon: Undo2, tile: 'bg-[#EEF2F8]', title: 'No refunds', description: 'Refunded orders in the selected dates will show here.' },
  FAILED: { icon: Hourglass, tile: 'bg-lavender', title: 'No abandoned checkouts', description: 'Learners who opened Stripe Checkout but didn’t pay within 24 hours appear here.' },
  NEEDS_REVIEW: { icon: TriangleAlert, tile: 'bg-butter', title: 'Nothing needs review', description: 'We flag a payment when the amount doesn’t match the course price, or a learner pays twice for the same course.' },
};

const PAGE_SIZE = 20;

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

const longDateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

// What the status pill shows. FAILED means a checkout that expired or was never
// paid (not a card failure), so it reads as a neutral "Abandoned". A mismatched
// payment stays PENDING in the database (money arrived, nobody enrolled), so it
// is labelled for what it is.
const pillFor = (t: Pick<TransactionRow, 'status' | 'reviewReason'>): StatusPillStatus => {
  if (t.status === 'FAILED') return 'ABANDONED';
  if (t.status === 'PENDING' && t.reviewReason === 'AMOUNT_MISMATCH') return 'NOT_ENROLLED';
  return t.status;
};

const reviewLabel = (reason: ReviewReason | null) =>
  reason === 'AMOUNT_MISMATCH' ? 'Amount mismatch' : reason === 'REFUND_FAILED' ? 'Refund failed' : 'Duplicate payment';

function ReviewPill() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sun px-2.5 py-1 text-xs font-bold text-[#5C3D00]">
      <TriangleAlert className="size-3" aria-hidden="true" />
      Needs review
    </span>
  );
}

const COLUMNS: DataTableColumn<TransactionRow>[] = [
  {
    key: 'date',
    header: 'Date',
    widthClassName: 'w-28',
    // A fully refunded order is dated by its refund, like the Refunded tab and the revenue figures.
    render: (t) => <span className="text-sm text-subtle whitespace-nowrap">{shortDate((t.status === 'REFUNDED' ? t.refundedAt : null) ?? t.paidAt ?? t.createdAt)}</span>,
  },
  {
    key: 'order',
    header: 'Order',
    widthClassName: 'w-36',
    render: (t) => <span className="font-mono text-xs text-body whitespace-nowrap">{t.orderRef}</span>,
  },
  {
    key: 'learner',
    header: 'Learner',
    render: (t) => (
      <div className="min-w-0">
        <div className="text-sm font-bold text-ink truncate">{t.user.name}</div>
        <div className="text-xs text-subtle truncate">{t.user.email}</div>
      </div>
    ),
  },
  {
    key: 'course',
    header: 'Course',
    render: (t) => <span className="text-sm text-body line-clamp-2">{t.course.title}</span>,
  },
  {
    key: 'amount',
    header: 'Amount',
    widthClassName: 'w-28',
    align: 'right',
    render: (t) => (
      <span className={cn('text-sm font-bold tabular-nums', t.needsReview && t.reviewReason === 'AMOUNT_MISMATCH' && 'text-warning-text')}>
        {formatPrice(t.amount, { cents: true })}
        {t.status === 'COMPLETED' && t.amountRefunded > 0 && (
          <span className="block text-[11px] font-semibold text-subtle">−{formatPrice(t.amountRefunded, { cents: true })} refunded</span>
        )}
      </span>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    widthClassName: 'w-52',
    render: (t) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill status={pillFor(t)} />
        {t.needsReview && <ReviewPill />}
      </div>
    ),
  },
];

// ─── Drawer ───────────────────────────────────────────────────────────────────

const money = (amount: number, currency: string) =>
  currency === 'USD' ? formatPrice(amount, { cents: true }) : `${amount.toFixed(2)} ${currency}`;

function statusNote(t: TransactionDetail): string {
  if (t.reviewReason === 'AMOUNT_MISMATCH') return 'Payment received. Learner not enrolled.';
  if (t.reviewReason === 'DUPLICATE_PAYMENT') return 'Paid. The learner was already enrolled, so no second enrolment was made.';
  if (t.status === 'COMPLETED' && t.amountRefunded > 0) return `Paid and enrolled. ${money(t.amountRefunded, t.currency)} refunded so far.`;
  if (t.status === 'COMPLETED') return 'Paid and enrolled';
  if (t.status === 'PENDING') return 'Waiting for Stripe to confirm';
  if (t.status === 'REFUNDED') return t.refundedAt ? `Refunded on ${shortDate(t.refundedAt)}` : 'Refunded';
  return 'Checkout opened, not paid. The session expired.';
}

function CopyRow({ label, value }: { label: string; value: string | null }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error('Could not copy to the clipboard.');
    }
  };

  return (
    <div className="flex items-center gap-2.5 border-b border-[#EEF2F8] px-3.5 py-[11px]">
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold text-faint">{label}</div>
        <div className="mt-0.5 truncate font-mono text-[13px] text-ink">{value ?? '—'}</div>
      </div>
      {value && (
        <Button
          type="button"
          variant="outline-light"
          size="sm"
          onClick={copy}
          className={cn('min-w-[66px] shrink-0', copied && 'bg-mint text-success-text')}
          aria-label={`Copy ${label.toLowerCase()}`}
        >
          {copied ? '✓ Copied' : 'Copy'}
        </Button>
      )}
    </div>
  );
}

function StripeLink({ url, className }: { url: string | null; className?: string }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(buttonVariants({ variant: 'outline-light', size: 'sm' }), className)}
    >
      Open in Stripe
      <ExternalLink aria-hidden="true" />
    </a>
  );
}

function ReviewBanner({ t, onReview, reviewing }: { t: TransactionDetail; onReview: () => void; reviewing: boolean }) {
  const mismatch = t.reviewReason === 'AMOUNT_MISMATCH';
  const received =
    t.amountReceived !== null ? money(t.amountReceived, t.currencyReceived ?? t.currency) : 'a different amount';
  return (
    <div className="rounded-[14px] border border-[#F5D9A8] bg-warning-bg px-4 py-3.5">
      <div className="flex items-center gap-2 text-sm font-extrabold text-[#5C3D00]">
        <span className="grid size-[22px] place-items-center rounded-[7px] bg-sun">
          <TriangleAlert className="size-3" aria-hidden="true" />
        </span>
        Needs review · {reviewLabel(t.reviewReason)}
      </div>
      <p className="mt-1.5 text-[13px] leading-[1.55] text-[#5C3D00] text-pretty">
        {mismatch
          ? `Stripe reports ${received} received, but the price at checkout was ${money(t.amount, t.currency)}. Payment received, learner not enrolled. Refund in Stripe or enrol manually.`
          : t.reviewReason === 'REFUND_FAILED'
            ? 'A refund for this payment failed at Stripe, so the customer has not been paid back. Access and the certificate were restored. Check the refund in Stripe and try again if needed, then mark this as reviewed.'
          : `${t.user.name} paid twice for this course${t.relatedOrderRef ? `: this payment duplicates order ${t.relatedOrderRef}` : ''}. They were enrolled once. Refund the duplicate in Stripe, then mark this as reviewed.`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="dark" size="sm" onClick={onReview} disabled={reviewing}>
          {reviewing && <Loader2 className="animate-spin" aria-hidden="true" />}
          Mark as reviewed
        </Button>
        <StripeLink url={t.stripeDashboardUrl} className="border-[#E9C98E] text-[#5C3D00]" />
      </div>
    </div>
  );
}

function TransactionDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<TransactionDetail | null>(null);
  const [error, setError] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [justReviewed, setJustReviewed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const { isAdmin } = useAuth();
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);
  // True from the moment Stripe accepts the request until our record catches up (the webhook).
  const [refundRequested, setRefundRequested] = useState(false);
  // Keep showing the last opened transaction while the drawer animates out.
  const [shownId, setShownId] = useState<string | null>(null);
  if (id && id !== shownId) {
    setShownId(id);
    setDetail(null);
    setError(false);
    setJustReviewed(false);
    setRefundRequested(false);
  }

  useEffect(() => {
    if (!id) return;
    let active = true;
    apiGet<{ transaction: TransactionDetail }>(`/api/finance/transactions/${id}`)
      .then((res) => active && setDetail(res.data.transaction))
      .catch(() => active && setError(true));
    return () => { active = false; };
  }, [id]);

  const review = async () => {
    if (!detail) return;
    setReviewing(true);
    try {
      const res = await apiPatch<{ transaction: TransactionDetail }>(`/api/finance/transactions/${detail.id}/review`);
      setDetail(res.data.transaction);
      setJustReviewed(true);
      onChanged();
    } catch {
      toast.error('Could not mark this as reviewed. Please try again.', { duration: 6000 });
    } finally {
      setReviewing(false);
    }
  };

  const openRefund = () => {
    if (!detail || detail.refundableAmount === null) return;
    setRefundAmount(detail.refundableAmount.toFixed(2));
    setRefundReason('');
    setRefundOpen(true);
  };

  const amountNumber = Number(refundAmount);
  const refundValid =
    !!detail && detail.refundableAmount !== null && Number.isFinite(amountNumber) && amountNumber > 0 && amountNumber <= detail.refundableAmount + 0.0001;
  const isFullRefund = !!detail && detail.refundableAmount !== null && Math.abs(amountNumber - detail.refundableAmount) < 0.005;

  const submitRefund = async () => {
    if (!detail || !refundValid) return;
    setRefunding(true);
    try {
      await apiPost(`/api/finance/transactions/${detail.id}/refund`, {
        amount: Math.round(amountNumber * 100) / 100,
        ...(refundReason ? { reason: refundReason } : {}),
      });
      setRefundOpen(false);
      setRefundRequested(true);
      toast.success('Refund requested. This page updates when Stripe confirms it.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not request the refund. Please try again.'), { duration: 6000 });
    } finally {
      setRefunding(false);
    }
  };

  // Our records change when Stripe's webhook arrives, not when the button is
  // pressed: check back every few seconds for up to a minute.
  const refundSignature = detail ? `${detail.status}|${detail.amountRefunded}|${detail.refunds.length}` : '';
  useEffect(() => {
    if (!refundRequested || !id) return;
    let active = true;
    let tries = 0;
    const startSignature = refundSignature;
    const timer = setInterval(async () => {
      tries++;
      try {
        const res = await apiGet<{ transaction: TransactionDetail }>(`/api/finance/transactions/${id}`);
        const t = res.data.transaction;
        if (!active) return;
        if (`${t.status}|${t.amountRefunded}|${t.refunds.length}` !== startSignature) {
          setDetail(t);
          setRefundRequested(false);
          onChanged();
        }
      } catch {
        // keep trying
      }
      if (tries >= 20 && active) setRefundRequested(false);
    }, 3000);
    return () => { active = false; clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refundRequested, id]);

  const downloadReceipt = async () => {
    if (!detail) return;
    setDownloading(true);
    try {
      await downloadFile(`/api/finance/transactions/${detail.id}/receipt.pdf`, `receipt-${detail.orderRef}.pdf`);
    } catch {
      toast.error('Could not download the receipt. Please try again.', { duration: 6000 });
    } finally {
      setDownloading(false);
    }
  };

  const paid = detail && (detail.status === 'COMPLETED' || detail.status === 'REFUNDED');
  const amountPaid = detail ? (detail.status === 'COMPLETED' || detail.status === 'REFUNDED' ? detail.amount : detail.amountReceived ?? 0) : 0;
  const mismatch = !!detail && detail.amountReceived !== null;

  return (
    <Drawer
      open={!!id}
      onOpenChange={(open) => !open && onClose()}
      eyebrow="Order"
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono">{detail?.orderRef ?? '…'}</span>
          {detail && <StatusPill status={pillFor(detail)} />}
        </span>
      }
      description="Transaction details"
      footer={
        <>
          <Button type="button" variant="primary" onClick={downloadReceipt} disabled={!paid || downloading} className="w-full">
            {downloading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
            Download receipt
          </Button>
          {detail && !paid && <p className="-mt-1 text-center text-xs text-faint">A receipt is available once payment completes.</p>}
          {detail && (
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline-light"
                className="shrink-0"
                disabled={!isAdmin || detail.refundableAmount === null || detail.refundableAmount <= 0 || refundRequested}
                onClick={openRefund}
              >
                {refundRequested && <Loader2 className="animate-spin" aria-hidden="true" />}
                {refundRequested ? 'Refund requested' : 'Refund'}
              </Button>
              <span className="text-[13px] text-subtle">
                {refundRequested ? (
                  <>Waiting for Stripe to confirm.</>
                ) : detail.reviewReason === 'AMOUNT_MISMATCH' ? (
                  <><b className="text-body">Refund in Stripe.</b> This payment did not match the price.</>
                ) : detail.refundableAmount === null ? (
                  detail.status === 'REFUNDED' ? 'Fully refunded.' : 'Only completed payments can be refunded.'
                ) : detail.refundableAmount <= 0 ? (
                  'Fully refunded.'
                ) : !isAdmin ? (
                  <><b className="text-body">Ask an admin</b> to issue refunds.</>
                ) : (
                  <>Up to {money(detail.refundableAmount, detail.currency)} can be refunded.</>
                )}
              </span>
            </div>
          )}
        </>
      }
    >
      {error && <p className="py-10 text-center text-sm text-muted">We couldn’t load this transaction.</p>}
      {!detail && !error && (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-off" />)}
        </div>
      )}
      {detail && (
        <>
          {detail.needsReview && <ReviewBanner t={detail} onReview={review} reviewing={reviewing} />}
          {justReviewed && (
            <div className="rounded-[14px] bg-mint px-3.5 py-3 text-[13px] font-semibold text-[#1F5A3B]">
              ✓ Marked as reviewed{detail.reviewedBy ? ` by ${detail.reviewedBy.name}` : ''} just now
            </div>
          )}
          {!detail.needsReview && !justReviewed && detail.reviewReason && detail.reviewedAt && (
            <div className="rounded-[14px] bg-off px-3.5 py-3 text-[13px] text-muted">
              {reviewLabel(detail.reviewReason)} · reviewed
              {detail.reviewedBy ? ` by ${detail.reviewedBy.name}` : ''} on {shortDate(detail.reviewedAt)}
            </div>
          )}

          <div className="rounded-2xl bg-off p-4">
            <div className="text-[13px] font-bold text-muted">Amount paid</div>
            <div className="mt-0.5 text-[32px] font-extrabold tracking-[-0.02em] text-ink">
              {money(amountPaid, mismatch ? detail.currencyReceived ?? detail.currency : detail.currency)}
            </div>
            <div className="mt-3.5 flex flex-col gap-2 border-t border-border pt-3 text-sm">
              <div className="flex justify-between"><span className="text-muted">Original price</span><span>{formatPrice(detail.originalAmount, { cents: true })}</span></div>
              <div className="flex justify-between">
                <span className="text-muted">
                  Discount{' '}
                  {detail.discountAmount > 0 && detail.originalAmount > 0 && (
                    <span className="text-faint">{Math.round((detail.discountAmount / detail.originalAmount) * 100)}% off</span>
                  )}
                </span>
                <span>{detail.discountAmount > 0 ? `−${formatPrice(detail.discountAmount, { cents: true })}` : '—'}</span>
              </div>
              {mismatch && (
                <div className="flex justify-between font-bold text-warning-text">
                  <span>Expected</span><span>{formatPrice(detail.amount, { cents: true })}</span>
                </div>
              )}
              <div className="flex justify-between font-extrabold">
                <span>Amount paid</span>
                <span>{money(amountPaid, mismatch ? detail.currencyReceived ?? detail.currency : detail.currency)}</span>
              </div>
            </div>
          </div>

          {detail.refunds.length > 0 && (
            <div className="rounded-2xl border border-border">
              <div className="border-b border-[#EEF2F8] px-3.5 py-2.5 text-[13px] font-bold text-ink">Refunds</div>
              <ul className="divide-y divide-[#EEF2F8]">
                {detail.refunds.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="font-bold text-ink">{money(r.amount, detail.currency)}</div>
                      <div className="truncate text-xs text-subtle">
                        {shortDate(r.refundedAt ?? r.createdAt)}
                        {r.initiatedBy ? ` · by ${r.initiatedBy.name}` : ' · in Stripe'}
                        {r.reason ? ` · ${r.reason.replace(/_/g, ' ')}` : ''}
                      </div>
                    </div>
                    <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-bold', r.status === 'FAILED' || r.status === 'CANCELED' ? 'bg-danger-bg text-danger' : r.status === 'PENDING' ? 'bg-warning-bg text-warning-text' : 'bg-[#EEF2F8] text-muted')}>
                      {r.status === 'SUCCEEDED' ? 'Refunded' : r.status === 'PENDING' ? 'Pending' : r.status === 'FAILED' ? 'Failed' : 'Cancelled'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-2xl border border-border">
            <CopyRow label="Order reference" value={detail.orderRef} />
            <CopyRow label="Stripe payment intent" value={detail.stripePaymentIntentId} />
            <CopyRow label="Stripe checkout session" value={detail.stripeCheckoutSessionId} />
            {!detail.needsReview && detail.stripeDashboardUrl && (
              <div className="border-b border-[#EEF2F8] px-3.5 py-2.5">
                <StripeLink url={detail.stripeDashboardUrl} />
              </div>
            )}
            <dl className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-3 p-3.5 text-sm">
              <dt className="text-subtle">Learner</dt>
              <dd className="min-w-0">
                <div className="truncate font-bold text-ink">{detail.user.name}</div>
                <div className="truncate text-xs text-subtle">{detail.user.email}</div>
              </dd>
              <dt className="text-subtle">Course</dt>
              <dd className="font-bold text-ink">{detail.course.title}</dd>
              <dt className="text-subtle">Card</dt>
              <dd className="flex items-center gap-2">
                {detail.cardLast4 ? (
                  <>
                    {detail.cardBrand && (
                      <span className="rounded-[5px] bg-ink px-1.5 py-[3px] text-[10px] font-extrabold uppercase tracking-[.06em] text-white">
                        {detail.cardBrand}
                      </span>
                    )}
                    <span className="font-semibold">•••• {detail.cardLast4}</span>
                  </>
                ) : (
                  <span className="text-faint">—</span>
                )}
              </dd>
              <dt className="text-subtle">Paid on</dt>
              <dd className={cn('font-semibold', !detail.paidAt && 'text-faint')}>
                {detail.paidAt ? longDateTime(detail.paidAt) : 'Not paid'}
              </dd>
              <dt className="text-subtle">Status</dt>
              <dd className="text-[13px] text-body">{statusNote(detail)}</dd>
            </dl>
          </div>
        </>
      )}
      {detail && detail.refundableAmount !== null && (
        <ConfirmDialog
          open={refundOpen}
          onOpenChange={setRefundOpen}
          title="Refund this payment"
          description={`${detail.user.name} paid ${money(detail.amount, detail.currency)} for ${detail.course.title}.`}
          confirmLabel={refunding ? 'Requesting…' : 'Refund'}
          tone="danger"
          isLoading={refunding}
          confirmDisabled={!refundValid}
          onConfirm={submitRefund}
        >
          <div>
            <label htmlFor="refund-amount" className="mb-1.5 block text-[13px] font-bold text-ink">Amount (USD)</label>
            <Input
              id="refund-amount"
              inputMode="decimal"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              aria-invalid={!refundValid}
            />
            <p className={cn('mt-1.5 text-xs', refundValid ? 'text-subtle' : 'text-danger')}>
              {refundValid ? `Up to ${money(detail.refundableAmount, detail.currency)} can still be refunded.` : `Enter an amount between 0.01 and ${detail.refundableAmount.toFixed(2)}.`}
            </p>
          </div>
          <div>
            <label htmlFor="refund-reason" className="mb-1.5 block text-[13px] font-bold text-ink">Reason (optional)</label>
            <select
              id="refund-reason"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className="h-10 w-full rounded-[11px] border border-border-strong bg-white px-3 text-sm text-ink"
            >
              <option value="">No reason given</option>
              <option value="requested_by_customer">Requested by the customer</option>
              <option value="duplicate">Duplicate payment</option>
              <option value="fraudulent">Fraudulent</option>
            </select>
          </div>
          <p className="rounded-[12px] bg-off px-3.5 py-3 text-[13px] leading-[1.55] text-body">
            {isFullRefund
              ? 'This refunds everything still refundable, so the payment will be fully refunded. The learner loses access to the course and their certificate is revoked. They can buy it again later.'
              : 'This is a partial refund. The learner keeps access and their certificate.'}
          </p>
        </ConfirmDialog>
      )}
    </Drawer>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function TransactionsView() {
  const [range, setRange] = useDateRangeParams('month');
  const [tab, setTab] = useState<Tab>('COMPLETED');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [needsReviewCount, setNeedsReviewCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  // A link from a finance alert email (?order=ALL-ORD-…) opens that order's drawer.
  const orderParam = useSearchParams().get('order');
  useEffect(() => {
    if (!orderParam) return;
    let active = true;
    apiGet<TransactionsResponse>(`/api/finance/transactions?status=ALL&search=${encodeURIComponent(orderParam)}&limit=1`)
      .then((res) => {
        const match = res.data.transactions[0];
        if (active && match) setOpenId(match.id);
      })
      .catch(() => { /* the list still works without it */ });
    return () => { active = false; };
  }, [orderParam]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams({ status: tab, from: range.from, to: range.to });
    if (debouncedSearch) params.set('search', debouncedSearch);
    return params;
  }, [tab, range.from, range.to, debouncedSearch]);

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = buildParams();
        params.set('page', String(page));
        params.set('limit', String(PAGE_SIZE));
        const [list, counts] = await Promise.all([
          apiGet<TransactionsResponse>(`/api/finance/transactions?${params}`),
          apiGet<{ needsReview: number }>('/api/finance/transactions/counts'),
        ]);
        if (!active) return;
        setRows(list.data.transactions);
        setTotal(list.data.total);
        setTotalPages(list.data.totalPages || 1);
        setNeedsReviewCount(counts.data.needsReview);
      } catch {
        if (active) setError('We couldn’t load the transactions.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, [buildParams, page, fetchKey]);

  const exportCsv = async () => {
    setIsExporting(true);
    try {
      const params = buildParams();
      params.set('format', 'csv');
      await downloadFile(`/api/finance/transactions?${params}`, 'transactions.csv');
    } catch {
      toast.error('Could not export the transactions. Please try again.', { duration: 6000 });
    } finally {
      setIsExporting(false);
    }
  };

  const unpaidTab = tab === 'PENDING' || tab === 'FAILED';
  const fromRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const toRow = Math.min(page * PAGE_SIZE, total);
  const empty = EMPTY[tab];

  const emptyState = debouncedSearch ? (
    <EmptyState
      icon={empty.icon}
      tileClassName={empty.tile}
      title="No transactions match your search"
      description="Check the spelling, or try a learner’s email or an order reference."
      note={`${PRESET_LABELS[range.preset]} · ${formatRangeValue(range)}`}
    />
  ) : (
    <EmptyState
      icon={empty.icon}
      tileClassName={empty.tile}
      title={empty.title}
      description={empty.description}
      note={`${PRESET_LABELS[range.preset]} · ${formatRangeValue(range)}`}
      action={
        tab === 'ALL' && range.preset !== 'year'
          ? { label: 'Show this year', variant: 'outline', onClick: () => { setRange(valueForPreset('year')); setPage(1); } }
          : undefined
      }
    />
  );

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Transactions</h1>
          <p className="text-sm text-subtle mt-1">
            {isLoading && rows.length === 0
              ? 'Loading…'
              : `${total.toLocaleString('en-GB')} ${unpaidTab ? 'checkout attempt' : 'transaction'}${total !== 1 ? 's' : ''}`}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={exportCsv} disabled={isExporting || total === 0}>
          {isExporting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
          Export CSV
        </Button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <SegmentedTabs
          aria-label="Transaction status"
          options={TABS.map((t) =>
            t.value === 'NEEDS_REVIEW' && needsReviewCount > 0 ? { ...t, count: needsReviewCount, tone: 'warning' as const } : t
          )}
          value={tab}
          onChange={(v) => { setTab(v); setPage(1); }}
        />
        <SearchInput
          aria-label="Search transactions"
          placeholder="Search learner, course, order or Stripe ID…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-60 flex-1"
        />
        <DateRangePicker value={range} onChange={(next) => { setRange(next); setPage(1); }} />
      </div>

      {unpaidTab && (
        <p className="mt-3 text-[13px] text-subtle">
          {tab === 'PENDING'
            ? 'Checkouts that have been started but not paid yet. They don’t count towards revenue.'
            : 'Checkouts that expired or were left unpaid. No money was taken, and they don’t count towards revenue.'}
        </p>
      )}

      <div className="mt-4">
        {error ? (
          <div className="rounded-2xl border border-border bg-white py-14 text-center">
            <p className="text-sm text-muted">{error}</p>
            <Button type="button" variant="outline-light" className="mt-3" onClick={() => setFetchKey((k) => k + 1)}>
              Try again
            </Button>
          </div>
        ) : (
          <DataTable
            columns={COLUMNS}
            rows={rows}
            rowKey={(t) => t.id}
            isLoading={isLoading}
            minWidth={960}
            onRowClick={(t) => setOpenId(t.id)}
            rowClassName={(t) =>
              cn(t.needsReview && 'shadow-[inset_3px_0_0_var(--color-star)]', openId === t.id && 'bg-tint hover:bg-tint')
            }
            emptyState={emptyState}
          />
        )}

        {!isLoading && !error && total > 0 && (
          <div className="flex items-center justify-between px-1 py-3.5">
            <span className="text-[13px] text-subtle">
              Showing {fromRow}–{toRow} of {total}
            </span>
            <div className="flex gap-1.5">
              <Button type="button" variant="outline-light" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
                Previous
              </Button>
              <Button type="button" variant="outline-light" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <TransactionDrawer
        id={openId}
        onClose={() => setOpenId(null)}
        onChanged={() => setFetchKey((k) => k + 1)}
      />
    </div>
  );
}

// useSearchParams (the date range lives in the URL) needs a Suspense boundary.
export default function TransactionsPage() {
  return (
    <Suspense fallback={null}>
      <TransactionsView />
    </Suspense>
  );
}
