'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { formatPrice, getImageUrl, formatDate } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
import StatusPill from '@/components/common/StatusPill';
import ReceiptModal from './ReceiptModal';

import { RowsSkeleton } from '@/components/common/PageSkeleton';
import ErrorMessage from '@/components/common/ErrorMessage';
interface PaymentRow {
  id: string;
  orderRef: string;
  status: 'COMPLETED' | 'REFUNDED';
  amount: number;
  amountRefunded: number;
  currency: string;
  paidAt: string | null;
  course: { id: string; title: string; slug: string; thumbnail: string | null };
}


// A partial refund leaves the order "Paid"; this line says how much came back.
function PartialRefundNote({ row }: { row: PaymentRow }) {
  if (row.status !== 'COMPLETED' || row.amountRefunded <= 0) return null;
  return (
    <span className="block text-[11px] font-semibold text-subtle">Partially refunded {formatPrice(row.amountRefunded, { cents: true })}</span>
  );
}

const COLUMNS = 'minmax(240px,1fr) 120px 100px 110px 130px';

function CourseCell({ row }: { row: PaymentRow }) {
  const thumb = getImageUrl(row.course.thumbnail);
  return (
    <div className="flex gap-3 items-center min-w-0">
      <div className="relative w-16 h-12 rounded-[10px] overflow-hidden bg-tint-strong shrink-0">
        {thumb ? (
          <Image src={thumb} alt="" fill sizes="64px" className="object-cover" />
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <BookOpen className="h-4 w-4 text-accent-soft" />
          </div>
        )}
      </div>
      <div className="min-w-0">
        <div className="text-[15px] font-bold truncate">{row.course.title}</div>
        <div className="text-xs text-faint">{row.orderRef}</div>
      </div>
    </div>
  );
}

// Profile → "Purchase history" tab. Reads GET /api/payments/me, which returns
// only real purchases (paid or refunded), newest first.
export default function PurchaseHistory({ initialReceiptId }: { initialReceiptId?: string | null }) {
  const [payments, setPayments] = useState<PaymentRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // A link from an email (?receipt=<id>) opens that receipt straight away.
  const [openId, setOpenId] = useState<string | null>(initialReceiptId ?? null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiGet<{ payments: PaymentRow[] }>('/api/payments/me');
        if (active) setPayments(res.data.payments);
      } catch {
        if (active) setLoadFailed(true);
      }
    })();
    return () => { active = false; };
  }, [attempt]);

  const closeReceipt = useCallback(() => setOpenId(null), []);

  return (
    <>
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <h2 className="text-[22px] font-extrabold">Purchase history</h2>
        {payments && payments.length > 0 && (
          <span className="text-[13px] text-subtle">{payments.length} order{payments.length !== 1 ? 's' : ''}</span>
        )}
      </div>

      {loadFailed ? (
        <ErrorMessage
          message="We couldn’t load your purchase history."
          onRetry={() => {
            setLoadFailed(false);
            setPayments(null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : payments === null ? (
        <RowsSkeleton />
      ) : payments.length === 0 ? (
        <div className="mt-4 py-10 text-center">
          <div className="font-bold text-lg">No purchases yet</div>
          <p className="text-body mt-1">When you buy a course, your receipts will appear here.</p>
          <Link
            href="/catalog"
            className={`${buttonVariants({ variant: 'primary', size: 'md' })} mt-4`}
          >
            Browse courses
          </Link>
        </div>
      ) : (
        <>
          {/* Desktop / tablet table */}
          <div className="hidden md:block mt-[18px] border border-border rounded-2xl overflow-hidden overflow-x-auto">
            <div
              className="grid gap-3 px-4 py-2.5 bg-off text-[11px] font-bold tracking-[.08em] text-faint min-w-[700px]"
              style={{ gridTemplateColumns: COLUMNS }}
            >
              <span>COURSE</span>
              <span>DATE</span>
              <span>AMOUNT</span>
              <span>STATUS</span>
              <span />
            </div>
            {payments.map((p) => (
              <div
                key={p.id}
                className="grid gap-3 px-4 py-3 border-t border-hairline text-sm items-center min-w-[700px] hover:bg-row-hover transition-colors"
                style={{ gridTemplateColumns: COLUMNS }}
              >
                <CourseCell row={p} />
                <span className="text-subtle">{formatDate(p.paidAt)}</span>
                <span className="font-bold tabular-nums">{formatPrice(p.amount, { cents: true })}</span>
                <span>
                  <StatusPill status={p.status === 'REFUNDED' ? 'REFUNDED' : 'PAID'} />
                  <PartialRefundNote row={p} />
                </span>
                <Button
                  type="button"
                  variant="outline-light"
                  size="sm"
                  onClick={() => setOpenId(p.id)}
                  className="bg-white"
                >
                  View receipt
                </Button>
              </div>
            ))}
          </div>

          {/* Mobile cards */}
          <div className="md:hidden mt-[18px] flex flex-col gap-3">
            {payments.map((p) => (
              <div key={p.id} className="border border-border rounded-2xl p-3.5 bg-white">
                <CourseCell row={p} />
                <div className="flex items-center gap-2.5 mt-3 text-sm flex-wrap">
                  <span className="text-subtle">{formatDate(p.paidAt)}</span>
                  <span aria-hidden="true" className="text-faint">·</span>
                  <span className="font-bold tabular-nums">{formatPrice(p.amount, { cents: true })}</span>
                  <StatusPill status={p.status === 'REFUNDED' ? 'REFUNDED' : 'PAID'} className="ml-auto" />
                </div>
                <PartialRefundNote row={p} />
                <Button
                  type="button"
                  variant="outline-light"
                  size="md"
                  onClick={() => setOpenId(p.id)}
                  className="mt-3 w-full bg-white"
                >
                  View receipt
                </Button>
              </div>
            ))}
          </div>
        </>
      )}

      {openId && <ReceiptModal paymentId={openId} onClose={closeReceipt} />}
    </>
  );
}
