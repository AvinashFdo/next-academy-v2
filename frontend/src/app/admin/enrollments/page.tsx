'use client';

import { useEffect, useState } from 'react';
import { Download, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPost } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { useOpenSession } from '@/hooks/useOpenSession';
import AsyncPicker, { type PickerOption } from '@/components/admin/AsyncPicker';
import { searchCourses, searchLearners } from '@/components/admin/pickers';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import Avatar from '@/components/common/Avatar';
import ConfirmModal from '@/components/common/ConfirmModal';
import ProgressBar from '@/components/common/ProgressBar';
import StatusPill, { type StatusPillStatus } from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentStatus = 'FREE' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'COMPLIMENTARY';

interface Enrollment {
  id: string;
  progress: number;
  paymentStatus: PaymentStatus;
  enrolledAt: string;
  completedAt: string | null;
  user: { id: string; name: string; email: string };
  course: { id: string; title: string; type: 'FREE' | 'PAID'; price: number };
}

interface EnrollmentsResponse {
  enrollments: Enrollment[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  averageProgress: number;
}

const LIMIT = 20;

const PAYMENT_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All payment statuses' },
  { value: 'FREE', label: 'Free' },
  { value: 'PAID', label: 'Paid' },
  { value: 'COMPLIMENTARY', label: 'Complimentary' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'REFUNDED', label: 'Refunded' },
];

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminEnrollmentsPage() {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [averageProgress, setAverageProgress] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState<PickerOption | null>(null);
  const [paymentFilter, setPaymentFilter] = useState('');

  const [enrolOpen, setEnrolOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Enrollment | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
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
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (courseFilter) params.set('courseId', courseFilter.id);
    if (paymentFilter) params.set('paymentStatus', paymentFilter);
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
        params.set('limit', String(LIMIT));
        const res = await apiGet<EnrollmentsResponse>(`/api/enrollments/admin?${params}`);
        if (!active) return;
        setEnrollments(res.data.enrollments);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages || 1);
        setAverageProgress(res.data.averageProgress);
      } catch {
        if (active) setError('We couldn’t load the enrolments.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
    // buildParams reads the same state listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, courseFilter, paymentFilter, page, fetchKey]);

  const refresh = () => setFetchKey((k) => k + 1);

  const exportCsv = async () => {
    setIsExporting(true);
    try {
      const params = buildParams();
      params.set('format', 'csv');
      await downloadFile(`/api/enrollments/admin?${params}`, 'enrolments.csv');
    } catch {
      toast.error('Could not export the enrolments. Please try again.', { duration: 6000 });
    } finally {
      setIsExporting(false);
    }
  };

  const remove = async () => {
    if (!removeTarget) return;
    setIsRemoving(true);
    try {
      await apiDelete(`/api/enrollments/admin/${removeTarget.id}`);
      toast.success('Enrolment removed');
      setRemoveTarget(null);
      if (enrollments.length === 1 && page > 1) setPage((p) => p - 1);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not remove the enrolment.'), { duration: 6000 });
    } finally {
      setIsRemoving(false);
    }
  };

  const columns: DataTableColumn<Enrollment>[] = [
    {
      key: 'learner',
      header: 'Learner',
      render: (e) => (
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={e.user.name} size="sm" className="shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink truncate">{e.user.name}</div>
            <div className="text-xs text-faint truncate">{e.user.email}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'course',
      header: 'Course',
      render: (e) => <span className="text-sm text-body line-clamp-2">{e.course.title}</span>,
    },
    {
      key: 'payment',
      header: 'Payment',
      widthClassName: 'w-36',
      render: (e) => <StatusPill status={e.paymentStatus as StatusPillStatus} />,
    },
    {
      key: 'progress',
      header: 'Progress',
      widthClassName: 'w-40',
      render: (e) => (
        <div className="flex items-center gap-2.5 w-full">
          <ProgressBar value={e.progress} size="sm" />
          <span className="text-xs text-subtle tabular-nums w-9 text-right">{Math.round(e.progress)}%</span>
        </div>
      ),
    },
    {
      key: 'enrolled',
      header: 'Enrolled',
      widthClassName: 'w-32',
      render: (e) => <span className="text-sm text-subtle whitespace-nowrap">{shortDate(e.enrolledAt)}</span>,
    },
    {
      key: 'completed',
      header: 'Completed',
      widthClassName: 'w-32',
      render: (e) =>
        e.completedAt ? (
          <span className="text-sm text-subtle whitespace-nowrap">{shortDate(e.completedAt)}</span>
        ) : (
          <span className="text-sm text-faint">—</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      widthClassName: 'w-14',
      align: 'right',
      render: (e) => (
        <button
          type="button"
          onClick={() => setRemoveTarget(e)}
          aria-label={`Remove ${e.user.name} from ${e.course.title}`}
          className="inline-flex size-8 items-center justify-center rounded-lg border border-border text-subtle hover:border-danger hover:text-danger transition-colors"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      ),
    },
  ];

  const hasFilters = !!(debouncedSearch || courseFilter || paymentFilter);
  const fromRow = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const toRow = Math.min(page * LIMIT, total);

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Enrolments</h1>
          <p className="text-sm text-subtle mt-1">
            {averageProgress === null
              ? 'Loading…'
              : `${total.toLocaleString('en-GB')} total · ${averageProgress}% average completion`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline-light" onClick={exportCsv} disabled={isExporting || total === 0}>
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export CSV
          </Button>
          <Button type="button" variant="primary" onClick={() => setEnrolOpen(true)}>
            <Plus className="h-4 w-4" />
            Enrol a learner
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2.5 mt-5">
        <div className="relative flex-1 min-w-60">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-faint pointer-events-none" />
          <Input
            placeholder="Search learner, email or course…"
            aria-label="Search enrolments"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10"
          />
        </div>
        <div className="w-64 max-w-full">
          <AsyncPicker
            label="Filter by course"
            hideLabel
            placeholder="All courses"
            value={courseFilter}
            onChange={(c) => { setCourseFilter(c); setPage(1); }}
            search={searchCourses}
          />
        </div>
        <Select
          value={paymentFilter}
          onValueChange={(v) => { setPaymentFilter(v ?? ''); setPage(1); }}
          items={PAYMENT_OPTIONS}
        >
          <SelectTrigger className="h-10 min-w-48 bg-white" aria-label="Payment status">
            <SelectValue placeholder="All payment statuses" />
          </SelectTrigger>
          <SelectContent>
            {PAYMENT_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => { setSearch(''); setDebouncedSearch(''); setCourseFilter(null); setPaymentFilter(''); setPage(1); }}
            className="inline-flex items-center gap-1.5 text-sm text-muted border border-border rounded-lg px-3 py-2 bg-white hover:border-border-strong hover:text-ink transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
      </div>

      <div className="mt-4">
        {error ? (
          <div className="rounded-2xl border border-border bg-white py-14 text-center">
            <p className="text-sm text-muted">{error}</p>
            <Button type="button" variant="outline-light" className="mt-3" onClick={refresh}>
              Try again
            </Button>
          </div>
        ) : (
          <DataTable
            columns={columns}
            rows={enrollments}
            rowKey={(e) => e.id}
            isLoading={isLoading}
            minWidth={940}
            emptyState={hasFilters ? 'No enrolments match your filters.' : 'No enrolments yet.'}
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

      <EnrolDialog open={enrolOpen} onOpenChange={setEnrolOpen} onEnrolled={() => { setPage(1); refresh(); }} />

      <ConfirmModal
        open={!!removeTarget}
        onOpenChange={(open) => { if (!open && !isRemoving) setRemoveTarget(null); }}
        title="Remove this enrolment?"
        description={
          removeTarget
            ? `${removeTarget.user.name} will lose access to “${removeTarget.course.title}” and their progress is deleted.` +
              (removeTarget.paymentStatus === 'PAID' || removeTarget.paymentStatus === 'REFUNDED'
                ? ' Their payment record is kept, and no refund is issued: that has to be done in Stripe.'
                : '')
            : undefined
        }
        confirmLabel="Remove enrolment"
        variant="danger"
        isLoading={isRemoving}
        onConfirm={remove}
      />
    </div>
  );
}

// ─── Enrol a learner ──────────────────────────────────────────────────────────

function EnrolDialog({
  open,
  onOpenChange,
  onEnrolled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEnrolled: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const session = useOpenSession(open);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Enrol a learner</DialogTitle>
          <DialogDescription>Give a learner access to a course without them going through checkout.</DialogDescription>
        </DialogHeader>
        {/* The form is its own component, so it starts empty each time the dialog opens. */}
        <EnrolForm
          key={session}
          busy={busy}
          setBusy={setBusy}
          onCancel={() => onOpenChange(false)}
          onEnrolled={() => {
            onOpenChange(false);
            onEnrolled();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function EnrolForm({
  busy,
  setBusy,
  onCancel,
  onEnrolled,
}: {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onCancel: () => void;
  onEnrolled: () => void;
}) {
  const [learner, setLearner] = useState<PickerOption | null>(null);
  const [course, setCourse] = useState<PickerOption | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!learner || !course) return;
    setBusy(true);
    try {
      await apiPost('/api/enrollments/admin', { userId: learner.id, courseId: course.id });
      toast.success('Learner enrolled');
      onEnrolled();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not enrol the learner.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <AsyncPicker label="Learner" placeholder="Search by name or email" value={learner} onChange={setLearner} search={searchLearners} disabled={busy} />
      <AsyncPicker label="Course" placeholder="Search courses" value={course} onChange={setCourse} search={searchCourses} disabled={busy} />
      {course?.isPaid && (
        <p className="rounded-xl bg-tint px-3.5 py-2.5 text-sm text-accent-deep">
          This is a paid course. The learner will be enrolled as <b>Complimentary</b>: no payment is taken, no
          transaction is created and it won&apos;t count towards revenue.
        </p>
      )}
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline-light" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!learner || !course || busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Enrol learner
        </Button>
      </DialogFooter>
    </form>
  );
}
