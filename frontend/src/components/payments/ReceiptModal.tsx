'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import Link from 'next/link';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import api, { apiGet, apiPost, getApiErrorMessage } from '@/lib/api';
import { formatPrice, getImageUrl } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import Logo from '@/components/common/Logo';
import StatusPill from '@/components/common/StatusPill';

export interface PaymentDetail {
  id: string;
  orderRef: string;
  status: 'COMPLETED' | 'REFUNDED';
  amount: number;
  originalAmount: number;
  discountAmount: number;
  currency: string;
  paidAt: string | null;
  refundedAt: string | null;
  amountRefunded: number;
  cardBrand: string | null;
  cardLast4: string | null;
  receiptEmail: string;
  course: { id: string; title: string; slug: string; thumbnail: string | null; category: string };
  billedTo: { name: string; email: string };
}

const longDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)) : '—';

interface ReceiptModalProps {
  paymentId: string;
  onClose: () => void;
}

// Receipt for one purchase (mockup 6b): Esc, backdrop and ✕ all close it, and
// Tab is trapped inside like the guest-enrol modal. Full-height sheet on mobile.
export default function ReceiptModal({ paymentId, onClose }: ReceiptModalProps) {
  const [payment, setPayment] = useState<PaymentDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    apiGet<{ payment: PaymentDetail }>(`/api/payments/me/${paymentId}`)
      .then((res) => { if (active) setPayment(res.data.payment); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [paymentId]);

  // Esc to close, Tab trapped, page behind doesn't scroll.
  useEffect(() => {
    const getFocusable = () =>
      Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []);
    getFocusable()[0]?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = getFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  // The PDF endpoint needs the bearer token, so it is fetched as a blob
  // through the shared axios instance rather than linked to directly.
  const handleDownload = async () => {
    if (!payment) return;
    setDownloading(true);
    try {
      const res = await api.get(`/api/payments/me/${payment.id}/receipt.pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `receipt-${payment.orderRef}.pdf`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not download the receipt. Please try again.', { duration: 6000 });
    } finally {
      setDownloading(false);
    }
  };

  // "Email me a copy": sent to the learner's own address.
  const [emailing, setEmailing] = useState(false);
  const handleEmailCopy = async () => {
    if (!payment) return;
    setEmailing(true);
    try {
      await apiPost(`/api/payments/me/${payment.id}/email-receipt`);
      toast.success('We have emailed you a copy of this receipt.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not send the email. Please try again.'), { duration: 6000 });
    } finally {
      setEmailing(false);
    }
  };

  const refunded = payment?.status === 'REFUNDED';
  const thumb = getImageUrl(payment?.course.thumbnail ?? null);
  const brand = payment?.cardBrand ? payment.cardBrand.charAt(0).toUpperCase() + payment.cardBrand.slice(1) : null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-stretch sm:items-center justify-center sm:p-5">
      <div
        className="absolute inset-0"
        style={{ background: 'rgba(22,27,38,.55)', backdropFilter: 'blur(3px)' }}
        onClick={onClose}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Receipt"
        className="relative w-full sm:max-w-[520px] h-full sm:h-auto sm:max-h-[92vh] overflow-y-auto bg-white sm:rounded-[28px] shadow-[0_40px_80px_-30px_rgba(10,20,45,.55)] px-[clamp(18px,4vw,30px)] pt-[26px] pb-6 text-left"
      >
        <div className="flex justify-between items-center gap-3">
          <Logo variant="horizontal" className="h-8" />
          <Button
            type="button"
            variant="outline-light"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close"
            className="touch-target rounded-full border bg-white text-muted"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {!payment && !failed && (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-accent" />
          </div>
        )}

        {failed && (
          <p className="py-14 text-center text-body">We couldn&apos;t load this receipt. Please close this and try again.</p>
        )}

        {payment && (
          <>
            <div className="flex items-center gap-2.5 mt-5 flex-wrap">
              <h2 className="text-[26px] tracking-[-0.03em] font-extrabold">Receipt</h2>
              <StatusPill status={refunded ? 'REFUNDED' : 'PAID'} />
            </div>
            <div className="text-sm text-subtle mt-1">
              Order {payment.orderRef} · {longDate(payment.paidAt)}
            </div>

            {refunded && (
              <div className="mt-3.5 bg-header rounded-xl px-3.5 py-[11px] text-sm text-body">
                Refunded in full on {longDate(payment.refundedAt)}. It can take 5–10 working days to reach your account.
              </div>
            )}

            {!refunded && payment.amountRefunded > 0 && (
              <div className="mt-3.5 bg-header rounded-xl px-3.5 py-[11px] text-sm text-body">
                Partially refunded {formatPrice(payment.amountRefunded, { cents: true })}. It can take 5–10 working days to reach your account.
              </div>
            )}

            <div className="mt-[18px] grid gap-3 text-sm" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
              <div>
                <div className="text-[11px] font-bold tracking-[.1em] text-subtle">BILLED TO</div>
                <div className="font-bold mt-1">{payment.billedTo.name}</div>
                <div className="text-muted break-words">{payment.billedTo.email}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold tracking-[.1em] text-subtle">PAYMENT METHOD</div>
                {payment.cardLast4 && (
                  <div className="font-bold mt-1">{brand ? `${brand} ` : 'Card '}ending {payment.cardLast4}</div>
                )}
                <div className={payment.cardLast4 ? 'text-muted' : 'font-bold mt-1'}>Processed by Stripe</div>
              </div>
            </div>

            <div className="mt-[18px] border border-[#E4EAF2] rounded-[18px] px-4 py-3.5">
              <div className="flex gap-3 items-center">
                <div className="relative w-14 h-[42px] rounded-[9px] overflow-hidden bg-tint-strong shrink-0">
                  {thumb && <Image src={thumb} alt="" fill sizes="56px" className="object-cover" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[15px]">{payment.course.title}</div>
                  <div className="text-xs text-subtle">
                    Lifetime access{payment.course.category ? ` · ${payment.course.category}` : ''}
                  </div>
                </div>
                <span className="font-bold tabular-nums">{formatPrice(payment.originalAmount, { cents: true })}</span>
              </div>
              <div className="border-t border-[#EEF2F8] mt-3 pt-3 flex flex-col gap-2 text-sm text-body">
                {payment.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span className="text-success-text font-bold tabular-nums">−{formatPrice(payment.discountAmount, { cents: true })}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline text-ink">
                  <span className="font-extrabold text-[15px]">{refunded ? 'Total refunded' : 'Total paid'}</span>
                  <span className="font-extrabold text-[22px] tabular-nums">{formatPrice(payment.amount, { cents: true })}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 mt-5">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleDownload}
                disabled={downloading}
                className="flex-1 basis-[180px]"
              >
                {downloading && <Loader2 className="h-4 w-4 animate-spin" />}
                Download PDF
              </Button>
              <Button
                type="button"
                variant="outline-light"
                size="md"
                onClick={handleEmailCopy}
                disabled={emailing}
                className="flex-1 basis-[180px] bg-white"
              >
                {emailing && <Loader2 className="h-4 w-4 animate-spin" />}
                Email me a copy
              </Button>
            </div>

            <div className="text-[13px] text-subtle mt-3.5 text-center">
              Questions about this order?{' '}
              <Link href="/contact" className="font-bold text-accent hover:text-accent-hover" onClick={onClose}>
                Contact support
              </Link>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
