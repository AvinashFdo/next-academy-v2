'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import {
  ArrowLeftRight, Award, BookOpen, ClipboardList, CornerDownLeft, FilePlus2, GraduationCap, LayoutDashboard,
  Loader2, Search, SearchX, Star, UserCog, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { cn, money } from '@/lib/utils';
import StatusPill, { type StatusPillStatus } from '@/components/common/StatusPill';

// ⌘K search for the admin area (Phase 13). Pages are matched in the browser; courses,
// learners and transactions come from one server call (debounced, stale calls aborted,
// skeleton only if it takes longer than 150ms). Finance users only get money pages.

type Scope = 'all' | 'pages' | 'courses' | 'learners' | 'transactions';
type Kind = 'page' | 'course' | 'learner' | 'transaction';

interface Row {
  id: string;
  kind: Kind;
  label: string;
  meta?: string;
  href: string;
  amount?: string;
  status?: StatusPillStatus;
}

interface SearchResponse {
  courses: { id: string; title: string; status: string; category: string | null; modules: number; learners: number }[];
  learners: { id: string; name: string; email: string; courses: number }[];
  transactions: { id: string; orderRef: string; amount: number; currency: string; status: string; needsReview: boolean; learner: string; course: string }[];
  totals: { courses: number; learners: number; transactions: number };
}

const PAGES: { label: string; href: string; icon: LucideIcon; finance?: boolean }[] = [
  { label: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
  { label: 'Courses', href: '/admin/courses', icon: BookOpen },
  { label: 'New course', href: '/admin/courses/create', icon: FilePlus2 },
  { label: 'Reviews', href: '/admin/reviews', icon: Star },
  { label: 'Users', href: '/admin/users', icon: UserCog },
  { label: 'Enrolments', href: '/admin/enrollments', icon: ClipboardList },
  { label: 'Certificates', href: '/admin/certificates', icon: Award },
  { label: 'Transactions', href: '/finance/transactions', icon: ArrowLeftRight, finance: true },
  { label: 'Finance overview', href: '/finance/dashboard', icon: Wallet, finance: true },
];

const KIND_STYLE: Record<Kind, { tile: string; icon: LucideIcon }> = {
  page: { tile: 'bg-chip text-muted', icon: LayoutDashboard },
  course: { tile: 'bg-tint-strong text-accent-deep', icon: GraduationCap },
  learner: { tile: 'bg-lavender text-lavender-text', icon: Users },
  transaction: { tile: 'bg-mint text-success-text', icon: ArrowLeftRight },
};

const RECENT_KEY = 'na_cmdk_recent';
const readRecent = (): Row[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch {
    return [];
  }
};
const saveRecent = (row: Row) => {
  try {
    const next = [row, ...readRecent().filter((r) => r.id !== row.id)].slice(0, 3);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: recents are a convenience only
  }
};

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-[3px] bg-butter px-0.5 font-extrabold text-ink">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function ResultRow({ row, query, active }: { row: Row; query: string; active: boolean }) {
  const { tile, icon } = KIND_STYLE[row.kind];
  const Icon = row.kind === 'page' ? PAGES.find((p) => p.href === row.href)?.icon ?? icon : icon;
  return (
    <>
      <span aria-hidden="true" className={cn('grid size-[34px] shrink-0 place-items-center rounded-[10px]', tile)}><Icon className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold text-ink"><Highlight text={row.label} query={query} /></span>
        {row.meta && <span className="block truncate text-[13px] text-subtle"><Highlight text={row.meta} query={query} /></span>}
      </span>
      {row.amount && <span className="shrink-0 text-sm font-bold tabular-nums">{row.amount}</span>}
      {row.status && <StatusPill status={row.status} />}
      {active && <CornerDownLeft className="size-3.5 shrink-0 text-subtle max-sm:hidden" aria-hidden="true" />}
    </>
  );
}

const ITEM = 'flex min-h-[48px] cursor-pointer items-center gap-3 rounded-control px-2.5 py-1.5 outline-none data-[selected=true]:bg-tint';
const GROUP = '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-faint';

export default function CommandPalette() {
  const router = useRouter();
  const { user } = useAuth();
  const isFinance = user?.role === 'FINANCE';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [server, setServer] = useState<SearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState('');
  const [recent, setRecent] = useState<Row[]>([]);
  const trigger = useRef<HTMLButtonElement>(null);

  const pages = useMemo(() => PAGES.filter((p) => !isFinance || p.finance), [isFinance]);
  const scopes: { id: Scope; label: string }[] = isFinance
    ? [{ id: 'all', label: 'All' }, { id: 'pages', label: 'Pages' }, { id: 'transactions', label: 'Transactions' }]
    : [{ id: 'all', label: 'All' }, { id: 'pages', label: 'Pages' }, { id: 'courses', label: 'Courses' }, { id: 'learners', label: 'Learners' }, { id: 'transactions', label: 'Transactions' }];

  const close = useCallback(() => {
    setOpen(false);
    setTimeout(() => trigger.current?.focus(), 0); // focus goes back to where it started
  }, []);

  // ⌘K / Ctrl K anywhere in the staff area
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Fresh state each time it opens
  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setQuery('');
    setScope('all');
    setServer(null);
    setFailed(false);
    setRecent(readRecent());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open]);

  // Server search: 200ms debounce, abort the previous call, skeleton only after 150ms
  const q = query.trim();
  const wantsServer = q.length >= 2 && scope !== 'pages';
  useEffect(() => {
    if (!open || !wantsServer) {
      /* eslint-disable react-hooks/set-state-in-effect */
      setSearching(false);
      setShowSkeleton(false);
      setServer(null);
      /* eslint-enable react-hooks/set-state-in-effect */
      return;
    }
    const controller = new AbortController();
    let skeletonTimer: ReturnType<typeof setTimeout>;
    const debounce = setTimeout(async () => {
      setSearching(true);
      setFailed(false);
      skeletonTimer = setTimeout(() => setShowSkeleton(true), 150);
      try {
        const res = await api.get<SearchResponse>('/api/admin/search', { params: { q, scope }, signal: controller.signal });
        setServer(res.data);
        setSearching(false);
        setShowSkeleton(false);
      } catch (err) {
        if (controller.signal.aborted || (err as { code?: string }).code === 'ERR_CANCELED') return;
        setFailed(true);
        setSearching(false);
        setShowSkeleton(false);
      } finally {
        clearTimeout(skeletonTimer);
      }
    }, 200);
    return () => {
      clearTimeout(debounce);
      clearTimeout(skeletonTimer);
      controller.abort();
    };
  }, [q, scope, open, wantsServer]);

  const pageRows: Row[] = useMemo(() => {
    const needle = q.toLowerCase();
    return pages
      .filter(() => scope === 'all' || scope === 'pages')
      .filter((p) => !needle || p.label.toLowerCase().includes(needle))
      .map((p) => ({ id: `page:${p.href}`, kind: 'page' as const, label: p.label, meta: 'Page', href: p.href }));
  }, [pages, q, scope]);

  const courseRows: Row[] = (server?.courses ?? []).map((c) => ({
    id: `course:${c.id}`, kind: 'course', label: c.title, href: `/admin/courses/${c.id}/builder`,
    meta: `${c.category ?? 'No category'} · ${c.modules} module${c.modules === 1 ? '' : 's'} · ${c.learners} learner${c.learners === 1 ? '' : 's'}`,
    status: (['PUBLISHED', 'DRAFT', 'UNPUBLISHED', 'ARCHIVED'].includes(c.status) ? c.status : undefined) as StatusPillStatus | undefined,
  }));
  const learnerRows: Row[] = (server?.learners ?? []).map((u) => ({
    id: `learner:${u.id}`, kind: 'learner', label: u.name, href: `/admin/users?search=${encodeURIComponent(u.email)}`,
    meta: `${u.email} · ${u.courses} course${u.courses === 1 ? '' : 's'}`,
  }));
  const txRows: Row[] = (server?.transactions ?? []).map((t) => ({
    id: `tx:${t.id}`, kind: 'transaction', label: t.orderRef, href: `/finance/transactions?order=${encodeURIComponent(t.orderRef)}`,
    meta: `${t.learner} · ${t.course}`, amount: money(t.amount, t.currency),
    status: (t.needsReview ? 'NEEDS_REVIEW' : ['COMPLETED', 'PENDING', 'FAILED', 'REFUNDED', 'ABANDONED'].includes(t.status) ? t.status : undefined) as StatusPillStatus | undefined,
  }));

  const noQuery = q.length === 0;
  const allRows = noQuery ? [...recent, ...pages.slice(0, 7).map((p) => ({ id: `page:${p.href}`, kind: 'page' as const, label: p.label, meta: 'Page', href: p.href }))] : [...pageRows, ...courseRows, ...learnerRows, ...txRows];
  const byId = new Map(allRows.map((r) => [r.id, r]));

  // The first row is active whenever the list changes
  const firstId = allRows[0]?.id ?? '';
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActive(firstId);
  }, [firstId, scope, q]);

  const choose = (row: Row, newTab = false) => {
    saveRecent(row);
    if (newTab) {
      window.open(row.href, '_blank', 'noopener');
      return;
    }
    close();
    router.push(row.href);
  };

  const renderGroup = (heading: string, rows: Row[], viewAll?: { total: number; href: string }) =>
    rows.length === 0 ? null : (
      <Command.Group heading={heading} className={GROUP}>
        {rows.map((row) => (
          <Command.Item key={row.id} value={row.id} onSelect={() => choose(row)} className={ITEM}>
            <ResultRow row={row} query={q} active={active === row.id} />
          </Command.Item>
        ))}
        {viewAll && viewAll.total > rows.length && (
          <Command.Item value={`all:${heading}`} onSelect={() => { close(); router.push(viewAll.href); }} className={cn(ITEM, 'min-h-[40px] text-[13px] font-bold text-accent')}>
            View all {viewAll.total}
          </Command.Item>
        )}
      </Command.Group>
    );

  const serverBusy = wantsServer && (searching || (!server && !failed));
  const nothing = !noQuery && allRows.length === 0 && !serverBusy && !failed;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        className="box-border flex h-10 min-w-0 items-center gap-2 rounded-control border border-border bg-white px-3 text-left outline-none transition-colors hover:border-border-strong focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/20 max-sm:w-10 max-sm:justify-center max-sm:px-0 sm:flex-[0_1_320px]"
      >
        <Search className="size-4 shrink-0 text-faint" aria-hidden="true" />
        <span className="sr-only sm:hidden">Search</span>
        <span className="truncate text-sm text-faint max-sm:hidden">{isFinance ? 'Search transactions…' : 'Search courses, learners, transactions…'}</span>
        <kbd className="ml-auto shrink-0 rounded border border-border px-1.5 py-0.5 font-sans text-[11px] text-faint max-sm:hidden">⌘K</kbd>
      </button>

      <DialogPrimitive.Root open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="fixed inset-0 isolate z-50 bg-ink/[.42] duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
          <DialogPrimitive.Popup
            aria-label="Search"
            className="fixed z-50 flex flex-col overflow-hidden bg-white shadow-modal outline-none max-sm:inset-0 sm:left-1/2 sm:top-[84px] sm:max-h-[620px] sm:w-full sm:max-w-[640px] sm:-translate-x-1/2 sm:rounded-[22px]"
          >
            <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
            <Command
              label="Search"
              shouldFilter={false}
              loop
              value={active}
              onValueChange={setActive}
              className="flex min-h-0 flex-1 flex-col"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  const row = byId.get(active);
                  if (row) choose(row, true);
                }
              }}
            >
              <div className="flex h-[58px] shrink-0 items-center gap-3 border-b border-hairline px-4">
                <Search className="size-[18px] shrink-0 text-faint" aria-hidden="true" />
                <Command.Input
                  value={query}
                  onValueChange={setQuery}
                  autoFocus
                  placeholder={isFinance ? 'Search transactions' : 'Search courses, learners, transactions'}
                  className="h-full min-w-0 flex-1 bg-transparent text-[17px] font-medium text-ink outline-none placeholder:text-faint"
                />
                {searching && <Loader2 className="size-4 shrink-0 animate-spin text-subtle" aria-label="Searching" />}
                <button type="button" onClick={close} className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[11px] font-semibold text-subtle hover:bg-off sm:inline max-sm:border-0 max-sm:text-sm max-sm:text-accent">
                  <span className="sm:hidden">Cancel</span><span className="max-sm:hidden">Esc</span>
                </button>
              </div>

              <div role="group" aria-label="Search in" className="flex shrink-0 gap-2 overflow-x-auto border-b border-hairline px-4 py-2.5">
                {scopes.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={scope === s.id}
                    onClick={() => setScope(s.id)}
                    className={cn('h-8 shrink-0 rounded-full px-3.5 text-[13px] font-bold transition-colors', scope === s.id ? 'bg-ink text-white' : 'bg-chip text-body hover:bg-tint')}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <Command.List className="min-h-0 flex-1 overflow-y-auto p-2">
                {noQuery ? (
                  <>
                    {renderGroup('Recent', recent)}
                    {renderGroup('Jump to', pages.slice(0, 7).map((p) => ({ id: `page:${p.href}`, kind: 'page' as const, label: p.label, meta: 'Page', href: p.href })))}
                  </>
                ) : (
                  <>
                    {renderGroup('Pages', pageRows)}
                    {serverBusy && showSkeleton && (
                      <div aria-live="polite" className="px-2.5 pt-3">
                        <div className="pb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-faint">Searching courses, learners and transactions</div>
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className="flex h-12 items-center gap-3">
                            <div className="size-[34px] animate-pulse rounded-[10px] bg-chip" />
                            <div className="flex-1 space-y-1.5"><div className="h-3 w-1/2 animate-pulse rounded bg-chip" /><div className="h-2.5 w-1/3 animate-pulse rounded bg-chip" /></div>
                          </div>
                        ))}
                      </div>
                    )}
                    {!serverBusy && renderGroup('Courses', courseRows, { total: server?.totals.courses ?? 0, href: '/admin/courses' })}
                    {!serverBusy && renderGroup('Learners', learnerRows, { total: server?.totals.learners ?? 0, href: `/admin/users?search=${encodeURIComponent(q)}` })}
                    {!serverBusy && renderGroup('Transactions', txRows, { total: server?.totals.transactions ?? 0, href: '/finance/transactions' })}
                    {failed && (
                      <p role="alert" className="px-3 py-6 text-center text-sm text-muted">We couldn&rsquo;t search just now. Check your connection and try again.</p>
                    )}
                    {q.length === 1 && scope !== 'pages' && allRows.length === 0 && (
                      <p className="px-3 py-6 text-center text-sm text-muted">Type at least 2 characters to search courses, learners and transactions.</p>
                    )}
                    {nothing && q.length >= 2 && (
                      <div className="flex flex-col items-center px-4 py-10 text-center">
                        <span aria-hidden="true" className="grid size-11 place-items-center rounded-[13px] bg-chip text-subtle"><SearchX className="size-5" /></span>
                        <p className="mt-3 text-base font-bold">No results for &ldquo;{q}&rdquo;</p>
                        <p className="mt-1 max-w-sm text-sm text-muted">Try a course title, a learner&rsquo;s name or email, or an order reference like ORD-2026-01842.</p>
                      </div>
                    )}
                  </>
                )}
              </Command.List>

              <div className="hidden h-11 shrink-0 items-center gap-4 border-t border-hairline bg-off px-4 text-xs text-subtle sm:flex">
                <span><kbd className="font-sans font-semibold">↑ ↓</kbd> to move</span>
                <span><kbd className="font-sans font-semibold">↵</kbd> to open</span>
                <span><kbd className="font-sans font-semibold">Esc</kbd> to close</span>
              </div>
            </Command>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
