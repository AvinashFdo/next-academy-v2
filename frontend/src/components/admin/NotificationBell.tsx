'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Check, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import ErrorMessage from '@/components/common/ErrorMessage';
import { apiGet } from '@/lib/api';
import { cn } from '@/lib/utils';

// The bell (Phase 13). These are live counts of things waiting for someone, not messages:
// no read or unread, and an item disappears once it is dealt with. Refreshes on load,
// when the window regains focus, and every 60 seconds.

interface Group<T> { count: number; items: T[] }
interface Attention {
  total: number;
  groups: {
    reviews?: Group<{ id: string; edited: boolean; learner: string; course: string; rating: number; excerpt: string; at: string }>;
    payments?: Group<{ id: string; orderRef: string; reason: string | null; learner: string; course: string; at: string }>;
    certificates?: Group<{ id: string; certificateNumber: string; learner: string; course: string; at: string }>;
    drafts?: Group<{ id: string; title: string; at: string }>;
  };
}

const REASONS: Record<string, string> = {
  AMOUNT_MISMATCH: 'Amount mismatch',
  DUPLICATE_PAYMENT: 'Duplicate payment',
  REFUND_FAILED: 'Refund failed',
};

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${Math.max(1, mins)}m`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h`;
  return `${Math.round(mins / 1440)}d`;
}

function Stars({ n }: { n: number }) {
  return <span aria-label={`${n} out of 5`} className="text-star">{'★'.repeat(n)}<span className="text-[#CBD5E3]">{'★'.repeat(5 - n)}</span></span>;
}

function GroupBlock({ title, count, href, linkLabel, onNavigate, children }: {
  title: string; count: number; href: string; linkLabel: string; onNavigate: () => void; children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="py-2">
      <div className="flex items-center gap-2 px-4 pb-1 pt-2">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-faint">{title}</h3>
        <span className="rounded-full bg-chip px-2 text-[11px] font-bold leading-5 text-muted">{count}</span>
        <Link href={href} onClick={onNavigate} className="ml-auto text-[13px] font-bold text-accent hover:text-accent-hover">{linkLabel}</Link>
      </div>
      <ul>{children}</ul>
    </section>
  );
}

function Row({ href, onNavigate, title, detail, at }: { href: string; onNavigate: () => void; title: React.ReactNode; detail: React.ReactNode; at: string }) {
  return (
    <li>
      <Link href={href} onClick={onNavigate} className="flex items-start gap-3 px-4 py-2.5 outline-none hover:bg-row-hover focus-visible:bg-row-hover">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-ink">{title}</span>
          <span className="block truncate text-[13px] text-subtle">{detail}</span>
        </span>
        <span className="shrink-0 pt-0.5 text-xs text-faint">{ago(at)}</span>
      </Link>
    </li>
  );
}

export default function NotificationBell() {
  const [data, setData] = useState<Attention | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);

  const pathname = usePathname();

  // `fresh` skips the server's 30 second cache; used after a write and on route change.
  const load = useCallback(async (fresh = false) => {
    try {
      const res = await apiGet<Attention>(`/api/admin/attention${fresh ? '?fresh=1' : ''}`);
      setData(res.data);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const timer = setInterval(() => void load(), 60_000);
    const onFocus = () => void load();
    // After a write: wait a beat so several writes in a row become one request.
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const onChanged = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void load(true), 150);
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('attention:changed', onChanged);
    window.addEventListener('reviews:changed', onChanged);
    return () => {
      clearInterval(timer);
      clearTimeout(debounce);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('attention:changed', onChanged);
      window.removeEventListener('reviews:changed', onChanged);
    };
  }, [load]);

  // Moving to another page can follow a change made elsewhere.
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (firstPath.current === pathname) return;
    firstPath.current = pathname;
    void load(true);
  }, [pathname, load]);

  const total = data?.total ?? 0;
  const close = () => setOpen(false);
  const g = data?.groups;
  const label = total === 0 ? 'Notifications, nothing needs attention' : `Notifications, ${total} item${total === 1 ? '' : 's'} need${total === 1 ? 's' : ''} attention`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline-light" size="icon" aria-label={label} className="relative bg-white" />}>
        <Bell className="size-4" aria-hidden="true" />
        {total > 0 && (
          <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-extrabold leading-none text-white ring-2 ring-off">
            {total > 9 ? '9+' : total}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="flex max-h-[600px] w-[min(420px,calc(100vw-16px))] flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 border-b border-hairline px-4 py-3">
          <h2 className="text-base font-extrabold">Needs attention</h2>
          {total > 0 && <span className="rounded-full bg-danger-bg px-2 text-xs font-bold leading-5 text-danger">{total} item{total === 1 ? '' : 's'}</span>}
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={close} className="ml-auto"><X /></Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {!data && !error && (
            <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-chip" />)}
            </div>
          )}
          {error && !data && <ErrorMessage message="We couldn't load this." onRetry={() => void load(true)} />}
          {data && total === 0 && (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span aria-hidden="true" className="grid size-12 place-items-center rounded-2xl bg-mint text-success-text"><Check className="size-6" strokeWidth={3} /></span>
              <p className="mt-3 text-base font-bold">You&rsquo;re all caught up</p>
              <p className="mt-1 text-sm text-muted">Nothing needs your attention right now. Reviews to approve, payments to check, certificate problems and draft courses will show here.</p>
            </div>
          )}
          {data && total > 0 && (
            <div className="divide-y divide-hairline">
              {g?.reviews && g.reviews.count > 0 && (
                <GroupBlock title="Reviews to approve" count={g.reviews.count} href="/admin/reviews?status=pending" linkLabel="Open Reviews" onNavigate={close}>
                  {g.reviews.items.map((r) => (
                    <Row key={r.id} href={`/admin/reviews?status=pending&review=${r.id}`} onNavigate={close} at={r.at}
                      title={r.edited ? `${r.learner} edited their review of ${r.course}` : `${r.learner} reviewed ${r.course}`}
                      detail={r.edited ? 'Edit waiting · the current version stays public' : <><Stars n={r.rating} /> {r.excerpt}</>} />
                  ))}
                </GroupBlock>
              )}
              {g?.payments && g.payments.count > 0 && (
                <GroupBlock title="Payments to check" count={g.payments.count} href="/finance/transactions" linkLabel="Open Transactions" onNavigate={close}>
                  {g.payments.items.map((p) => (
                    <Row key={p.id} href={`/finance/transactions?order=${encodeURIComponent(p.orderRef)}`} onNavigate={close} at={p.at}
                      title={`${p.orderRef} · ${REASONS[p.reason ?? ''] ?? 'Needs a check'}`} detail={`${p.learner} · ${p.course}`} />
                  ))}
                </GroupBlock>
              )}
              {g?.certificates && g.certificates.count > 0 && (
                <GroupBlock title="Certificates that failed" count={g.certificates.count} href="/admin/certificates" linkLabel="Open Certificates" onNavigate={close}>
                  {g.certificates.items.map((c) => (
                    <Row key={c.id} href={`/admin/certificates?search=${encodeURIComponent(c.certificateNumber)}`} onNavigate={close} at={c.at}
                      title={`${c.certificateNumber} didn't render`} detail={`${c.learner} · ${c.course}`} />
                  ))}
                </GroupBlock>
              )}
              {g?.drafts && g.drafts.count > 0 && (
                <GroupBlock title="Draft courses" count={g.drafts.count} href="/admin/courses?status=draft" linkLabel="Open Courses" onNavigate={close}>
                  {g.drafts.items.map((d) => (
                    <Row key={d.id} href={`/admin/courses/${d.id}/builder`} onNavigate={close} at={d.at}
                      title={d.title} detail={`Draft · last edited ${ago(d.at)} ago`} />
                  ))}
                </GroupBlock>
              )}
            </div>
          )}
        </div>

        <p className={cn('shrink-0 border-t border-hairline bg-off px-4 py-2.5 text-xs text-subtle')}>
          Items clear by themselves once they&rsquo;re dealt with. {error && data ? 'Could not refresh just now.' : 'Updated just now.'}
        </p>
      </PopoverContent>
    </Popover>
  );
}
