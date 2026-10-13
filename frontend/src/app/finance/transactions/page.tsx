'use client';

import { useEffect, useState } from 'react';
import { Download, Loader2, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { formatPrice } from '@/lib/utils';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import SegmentedControl from '@/components/common/SegmentedControl';
import StatusPill from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type TransactionStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';
// "ALL" is the default view: real payments only (completed + refunded).
type Tab = 'ALL' | TransactionStatus;

interface TransactionRow {
  id: string;
  orderRef: string;
  stripeId: string | null;
  status: TransactionStatus;
  amount: number;
  currency: string;
  paidAt: string | null;
  createdAt: string;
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

const TABS: { value: Tab; label: string }[] = [
  { value: 'ALL', label: 'All payments' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'REFUNDED', label: 'Refunded' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Abandoned' },
];

const PAGE_SIZE = 20;

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

// FAILED means a checkout that expired or was never paid, not a card failure,
// so it is shown as a neutral "Abandoned" rather than a red error.
function StatusCell({ status }: { status: TransactionStatus }) {
  if (status === 'FAILED') return <StatusPill status="HIDDEN" label="Abandoned" />;
  return <StatusPill status={status} />;
}

const COLUMNS: DataTableColumn<TransactionRow>[] = [
  {
    key: 'date',
    header: 'Date',
    widthClassName: 'w-32',
    render: (t) => <span className="text-sm text-body whitespace-nowrap">{shortDate(t.paidAt ?? t.createdAt)}</span>,
  },
  {
    key: 'order',
    header: 'Order',
    widthClassName: 'w-36',
    render: (t) => <span className="font-mono text-xs text-body whitespace-nowrap">{t.orderRef}</span>,
  },
  {
    key: 'stripe',
    header: 'Stripe ID',
    widthClassName: 'w-52',
    render: (t) =>
      t.stripeId ? (
        <span className="font-mono text-xs text-subtle block max-w-[190px] truncate" title={t.stripeId}>
          {t.stripeId}
        </span>
      ) : (
        <span className="text-sm text-faint">—</span>
      ),
  },
  {
    key: 'learner',
    header: 'Learner',
    render: (t) => (
      <div className="min-w-0">
        <div className="text-sm font-bold text-ink truncate">{t.user.name}</div>
        <div className="text-xs text-faint truncate">{t.user.email}</div>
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
    render: (t) => <span className="text-sm font-bold tabular-nums">{formatPrice(t.amount, { cents: true })}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    widthClassName: 'w-32',
    render: (t) => <StatusCell status={t.status} />,
  },
];

export default function TransactionsPage() {
  const [tab, setTab] = useState<Tab>('ALL');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const buildParams = () => {
    const params = new URLSearchParams();
    if (tab !== 'ALL') params.set('status', tab);
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params;
  };

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = buildParams();
        params.set('page', String(page));
        params.set('limit', String(PAGE_SIZE));
        const res = await apiGet<TransactionsResponse>(`/api/finance/transactions?${params}`);
        if (!active) return;
        setRows(res.data.transactions);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages || 1);
      } catch {
        if (active) setError('We couldn’t load the transactions.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
    // buildParams reads the same state listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, debouncedSearch, from, to, page, fetchKey]);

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

  const hasFilters = !!(debouncedSearch || from || to);
  const unpaidTab = tab === 'PENDING' || tab === 'FAILED';
  const fromRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const toRow = Math.min(page * PAGE_SIZE, total);

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Transactions</h1>
          <p className="text-sm text-subtle mt-1">
            {isLoading && rows.length === 0
              ? 'Loading…'
              : `${total.toLocaleString('en-GB')} ${unpaidTab ? 'checkout attempt' : 'payment'}${total !== 1 ? 's' : ''}`}
          </p>
        </div>
        <Button type="button" variant="outline-light" onClick={exportCsv} disabled={isExporting || total === 0}>
          {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Export CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 mt-5">
        <SegmentedControl
          options={TABS}
          value={tab}
          onChange={(v) => { setTab(v); setPage(1); }}
          variant="accent"
          className="bg-white border border-border max-w-full overflow-x-auto"
        />
        <div className="relative flex-1 min-w-60">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-faint pointer-events-none" />
          <Input
            placeholder="Search learner, course, order or Stripe ID…"
            aria-label="Search transactions"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10"
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-subtle">
          <span className="sr-only sm:not-sr-only">From</span>
          <Input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => { setFrom(e.target.value); setPage(1); }}
            className="h-10 w-[150px] bg-white"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-subtle">
          <span className="sr-only sm:not-sr-only">To</span>
          <Input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => { setTo(e.target.value); setPage(1); }}
            className="h-10 w-[150px] bg-white"
          />
        </label>
        {hasFilters && (
          <button
            type="button"
            onClick={() => { setSearch(''); setDebouncedSearch(''); setFrom(''); setTo(''); setPage(1); }}
            className="inline-flex items-center gap-1.5 text-sm text-muted border border-border rounded-lg px-3 py-2 bg-white hover:border-border-strong hover:text-ink transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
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
            minWidth={980}
            emptyState={hasFilters ? 'No transactions match your filters.' : 'No transactions to show yet.'}
          />
        )}

        {!isLoading && !error && total > 0 && (
          <div className="flex items-center justify-between px-1 py-3.5">
            <span className="text-[13px] text-subtle">
              Showing {fromRow}–{toRow} of {total}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="text-[13px] font-semibold px-3 py-1.5 rounded-lg border border-border text-body hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="text-[13px] font-bold px-3 py-1.5 rounded-lg border border-border text-ink hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed disabled:font-semibold disabled:text-body transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
