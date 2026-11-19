'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Loader2, Plus, X, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPost } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { useOpenSession } from '@/hooks/useOpenSession';
import AsyncPicker, { type PickerOption } from '@/components/admin/AsyncPicker';
import { searchCourses, searchLearners } from '@/components/admin/pickers';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import Avatar from '@/components/common/Avatar';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import ProgressBar from '@/components/common/ProgressBar';
import RowMenu from '@/components/common/RowMenu';
import SearchInput from '@/components/common/SearchInput';
import StatusPill, { type StatusPillStatus } from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatDate } from '@/lib/utils';

import PageHeader from '@/components/common/PageHeader';
import EmptyState from '@/components/common/EmptyState';
import ErrorMessage from '@/components/common/ErrorMessage';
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
  grantedBy: { id: string; name: string } | null;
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


const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminEnrollmentsPage() {
  const router = useRouter();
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
      widthClassName: 'w-40',
      render: (e) => (
        <div className="min-w-0">
          <StatusPill status={e.paymentStatus as StatusPillStatus} />
          {e.paymentStatus === 'COMPLIMENTARY' && e.grantedBy && (
            <div className="mt-1 truncate text-xs text-faint">Added by {e.grantedBy.name}</div>
          )}
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Progress',
      widthClassName: 'w-40',
      render: (e) => (
        <div className="flex items-center gap-2.5 w-full">
          <ProgressBar label="Course progress" value={e.progress} size="sm" />
          <span className="text-xs text-subtle tabular-nums w-9 text-right">{Math.round(e.progress)}%</span>
        </div>
      ),
    },
    {
      key: 'enrolled',
      header: 'Enrolled',
      widthClassName: 'w-32',
      render: (e) => <span className="text-sm text-subtle whitespace-nowrap">{formatDate(e.enrolledAt)}</span>,
    },
    {
      key: 'completed',
      header: 'Completed',
      widthClassName: 'w-32',
      render: (e) =>
        e.completedAt ? (
          <span className="text-sm text-subtle whitespace-nowrap">{formatDate(e.completedAt)}</span>
        ) : (
          <span className="text-sm text-faint">In progress</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      widthClassName: 'w-14',
      align: 'right',
      render: (e) => (
        <RowMenu
          label={`Actions for ${e.user.name} on ${e.course.title}`}
          items={[
            {
              key: 'view',
              label: 'View learner',
              onSelect: () => router.push(`/admin/users?search=${encodeURIComponent(e.user.email)}`),
            },
            { key: 'remove', label: 'Remove enrolment', tone: 'danger', separatorBefore: true, onSelect: () => setRemoveTarget(e) },
          ]}
        />
      ),
    },
  ];

  const hasFilters = !!(debouncedSearch || courseFilter || paymentFilter);
  const fromRow = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const toRow = Math.min(page * LIMIT, total);

  return (
    <div>
      <PageHeader title="Enrolments" description={<>{averageProgress === null
              ? 'Loading…'
              : `${total.toLocaleString('en-GB')} total · ${averageProgress}% average completion`}</>} action={<><Button type="button" variant="outline-light" onClick={exportCsv} disabled={isExporting || total === 0}>
            {isExporting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
            Export CSV
          </Button>
          <Button type="button" variant="primary" onClick={() => setEnrolOpen(true)}>
            <Plus aria-hidden="true" />
            Enrol a learner
          </Button></>} />

      <div className="flex flex-wrap items-center gap-2.5 mt-5">
        <SearchInput
          aria-label="Search enrolments"
          placeholder="Search learner, email or course…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-60 flex-1"
        />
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
          <SelectTrigger className="min-w-48 bg-white" aria-label="Payment status">
            <SelectValue placeholder="All payment statuses" />
          </SelectTrigger>
          <SelectContent>
            {PAYMENT_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasFilters && (
          <Button
            type="button"
            variant="outline-light"
            onClick={() => { setSearch(''); setDebouncedSearch(''); setCourseFilter(null); setPaymentFilter(''); setPage(1); }}
          >
            <X aria-hidden="true" />
            Clear filters
          </Button>
        )}
      </div>

      <div className="mt-4">
        {error ? (
          <ErrorMessage message={error} onRetry={refresh} className="rounded-2xl border border-border bg-white" />
        ) : (
          <DataTable
            columns={columns}
            rows={enrollments}
            rowKey={(e) => e.id}
            isLoading={isLoading}
            minWidth={940}
            emptyState={
              hasFilters ? (
                <EmptyState icon={ClipboardList} title="No enrolments match your filters" description="Try a different search, course or payment filter." />
              ) : (
                <EmptyState
                  icon={ClipboardList}
                  title="No enrolments yet"
                  description="Enrol a learner to give them access to a course."
                  action={{ label: 'Enrol a learner', onClick: () => setEnrolOpen(true) }}
                />
              )
            }
          />
        )}

        {/* What the payment pills mean. */}
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-xs text-subtle">
          <span className="inline-flex items-center gap-1.5"><StatusPill status="PAID" /> bought through checkout</span>
          <span className="inline-flex items-center gap-1.5"><StatusPill status="FREE" /> a free course</span>
          <span className="inline-flex items-center gap-1.5"><StatusPill status="COMPLIMENTARY" /> added by an admin on a paid course, with no payment and no revenue</span>
        </div>

        {!isLoading && !error && total > 0 && (
          <div className="flex items-center justify-between px-1 py-3.5">
            <span className="text-[13px] text-subtle">
              Showing {fromRow} to {toRow} of {total}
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

      <EnrolDialog open={enrolOpen} onOpenChange={setEnrolOpen} onEnrolled={() => { setPage(1); refresh(); }} />

      <ConfirmDialog
        open={!!removeTarget}
        onOpenChange={(open) => { if (!open && !isRemoving) setRemoveTarget(null); }}
        title="Remove this enrolment?"
        description={removeTarget ? `${removeTarget.user.name} will lose access to this course.` : ''}
        confirmLabel="Remove enrolment"
        destructive
        isLoading={isRemoving}
        onConfirm={remove}
      >
        {removeTarget && (
          <>
            <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-[14px] bg-off px-3.5 py-3 text-sm">
              <dt className="text-subtle">Learner</dt>
              <dd className="min-w-0"><b className="text-ink">{removeTarget.user.name}</b> <span className="text-subtle">{removeTarget.user.email}</span></dd>
              <dt className="text-subtle">Course</dt>
              <dd className="font-bold text-ink">{removeTarget.course.title}</dd>
              <dt className="text-subtle">Progress</dt>
              <dd className="font-semibold">{Math.round(removeTarget.progress)}%</dd>
              <dt className="text-subtle">Payment</dt>
              <dd><StatusPill status={removeTarget.paymentStatus as StatusPillStatus} /></dd>
            </dl>
            <p className="text-[13px] leading-[1.55] text-body">
              {removeTarget.paymentStatus === 'PAID' || removeTarget.paymentStatus === 'REFUNDED'
                ? 'Their payment record is kept, and no refund is issued: that has to be done in Stripe.'
                : removeTarget.paymentStatus === 'COMPLIMENTARY'
                  ? 'This was a complimentary enrolment: no payment was taken, so there is nothing to refund.'
                  : removeTarget.paymentStatus === 'FREE'
                    ? 'This was a free enrolment, so there is nothing to refund.'
                    : 'No payment was completed for this enrolment, so there is nothing to refund.'}
            </p>
            <p className="rounded-[14px] bg-warning-bg px-3.5 py-3 text-[13px] leading-[1.55] text-butter-text">
              Their lesson progress and quiz results are kept, and any certificate stays valid. Module assessment
              passes are deleted, so if they are enrolled again they will need to retake the module assessments.
              Their overall progress is recalculated from the lesson progress that was kept.
            </p>
          </>
        )}
      </ConfirmDialog>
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
  // Keyed per opening so the form starts empty each time the dialog opens.
  const session = useOpenSession(open);
  return <EnrolForm key={session} open={open} onOpenChange={onOpenChange} onEnrolled={onEnrolled} />;
}

function EnrolForm({
  open,
  onOpenChange,
  onEnrolled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEnrolled: () => void;
}) {
  const [learner, setLearner] = useState<PickerOption | null>(null);
  const [course, setCourse] = useState<PickerOption | null>(null);
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());
  // Courses this learner bought and was refunded for: they can be given access again.
  const [refundedIds, setRefundedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  // Once a learner is chosen, load which courses they already have so those
  // rows can be shown as disabled.
  const chooseLearner = (next: PickerOption | null) => {
    setLearner(next);
    setCourse(null);
    setEnrolledIds(new Set());
    setRefundedIds(new Set());
    if (!next) return;
    // The default list is enrolments that give access; refunded ones are a separate filter.
    type Rows = { enrollments: { course: { id: string } }[] };
    apiGet<Rows>(`/api/enrollments/admin?userId=${next.id}&limit=100`)
      .then((res) => setEnrolledIds(new Set(res.data.enrollments.map((e) => e.course.id))))
      .catch(() => setEnrolledIds(new Set()));
    apiGet<Rows>(`/api/enrollments/admin?userId=${next.id}&paymentStatus=REFUNDED&limit=100`)
      .then((res) => setRefundedIds(new Set(res.data.enrollments.map((e) => e.course.id))))
      .catch(() => setRefundedIds(new Set()));
  };

  const searchAvailableCourses = useMemo(
    () => async (query: string): Promise<PickerOption[]> => {
      const options = await searchCourses(query);
      return options.map((o) =>
        enrolledIds.has(o.id)
          ? { ...o, disabled: true, disabledReason: 'Already enrolled' }
          : refundedIds.has(o.id)
            ? { ...o, description: 'Previously refunded' }
            : o
      );
    },
    [enrolledIds, refundedIds]
  );

  const submit = async () => {
    if (!learner || !course) return;
    setBusy(true);
    try {
      await apiPost('/api/enrollments/admin', { userId: learner.id, courseId: course.id });
      toast.success('Learner enrolled');
      onOpenChange(false);
      onEnrolled();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not enrol the learner.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Enrol a learner"
      description="Give a learner access to a course without them going through checkout."
      confirmLabel="Enrol learner"
      onConfirm={submit}
      isLoading={busy}
      confirmDisabled={!learner || !course}
    >
      <AsyncPicker label="Learner" placeholder="Search by name or email" value={learner} onChange={chooseLearner} search={searchLearners} disabled={busy} />
      <AsyncPicker
        label="Course"
        placeholder={learner ? 'Search courses' : 'Choose a learner first'}
        value={course}
        onChange={setCourse}
        search={searchAvailableCourses}
        disabled={busy || !learner}
      />
      {course && refundedIds.has(course.id) && (
        <p className="rounded-[14px] bg-off px-3.5 py-3 text-[13px] leading-[1.5] text-body">
          {learner?.label} was refunded for this course. Enrolling them gives access again as a complimentary enrolment; the original payment stays refunded.
        </p>
      )}
      {course?.isPaid && (
        <p className="rounded-[14px] bg-tint px-3.5 py-3 text-[13px] leading-[1.5] text-accent-deep">
          This enrolment will be complimentary, so no payment is recorded. It won’t count towards revenue.
        </p>
      )}
    </ConfirmDialog>
  );
}
