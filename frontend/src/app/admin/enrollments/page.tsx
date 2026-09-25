'use client';

import { useState, useEffect } from 'react';
import { Loader2, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPost, apiDelete } from '@/lib/api';
import EmptyState from '@/components/common/EmptyState';
import ErrorMessage from '@/components/common/ErrorMessage';
import ConfirmModal from '@/components/common/ConfirmModal';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Learner {
  id: string;
  name: string;
  email: string;
}

interface Enrollment {
  id: string;
  progress: number;
  paymentStatus: 'FREE' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
  enrolledAt: string;
  user: { id: string; name: string; email: string };
  course: { id: string; title: string; type: 'FREE' | 'PAID'; price: number };
}

interface EnrollmentsResponse {
  enrollments: Enrollment[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ─── Style maps ───────────────────────────────────────────────────────────────

const PAYMENT_STYLES: Record<string, string> = {
  FREE:     'bg-slate-100 text-slate-600',
  PENDING:  'bg-amber-50 text-amber-700',
  PAID:     'bg-green-50 text-green-700',
  FAILED:   'bg-red-50 text-red-700',
  REFUNDED: 'bg-slate-100 text-slate-600',
};

const TYPE_STYLES: Record<string, string> = {
  FREE: 'bg-blue-50 text-blue-700',
  PAID: 'bg-purple-50 text-purple-700',
};

function capFirst(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const LIMIT = 20;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminEnrollmentsPage() {
  // List state
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');

  // Enroll learner dialog
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [learners, setLearners] = useState<Learner[]>([]);
  const [courses, setCourses] = useState<Array<{ id: string; title: string }>>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [isLoadingModal, setIsLoadingModal] = useState(false);
  const [isEnrolling, setIsEnrolling] = useState(false);

  // Delete enrollment
  const [deleteTarget, setDeleteTarget] = useState<Enrollment | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // ─── Debounce ──────────────────────────────────────────────────────────────

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // ─── Fetch enrollments ─────────────────────────────────────────────────────

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (paymentStatusFilter) params.set('paymentStatus', paymentStatusFilter);
        params.set('page', String(page));

        const res = await apiGet<EnrollmentsResponse>(`/api/enrollments/admin?${params}`);
        if (!active) return;
        setEnrollments(res.data.enrollments);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages);
      } catch {
        if (active) setError('Failed to load enrollments.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => { active = false; };
  }, [debouncedSearch, paymentStatusFilter, page, fetchKey]);

  // ─── Open enroll modal ─────────────────────────────────────────────────────

  const openEnrollModal = async () => {
    setEnrollOpen(true);
    setSelectedUserId('');
    setSelectedCourseId('');
    setIsLoadingModal(true);
    try {
      const [learnersRes, coursesRes] = await Promise.all([
        apiGet<{ users: Learner[] }>('/api/users?role=LEARNER&limit=100'),
        apiGet<{ courses: Array<{ id: string; title: string }> }>(
          '/api/courses/admin?status=PUBLISHED&limit=100'
        ),
      ]);
      setLearners(learnersRes.data.users);
      setCourses(coursesRes.data.courses);
    } catch {
      toast.error('Failed to load learners or courses', { duration: 6000 });
    } finally {
      setIsLoadingModal(false);
    }
  };

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId || !selectedCourseId) return;
    setIsEnrolling(true);
    try {
      await apiPost('/api/enrollments/admin', {
        userId: selectedUserId,
        courseId: selectedCourseId,
      });
      toast.success('Learner enrolled successfully');
      setEnrollOpen(false);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to enroll learner', { duration: 6000 });
    } finally {
      setIsEnrolling(false);
    }
  };

  // ─── Delete enrollment ─────────────────────────────────────────────────────

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await apiDelete(`/api/enrollments/admin/${deleteTarget.id}`);
      toast.success('Enrollment removed');
      setDeleteTarget(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to remove enrollment', { duration: 6000 });
    } finally {
      setIsDeleting(false);
    }
  };

  const from = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const to = Math.min(page * LIMIT, total);
  const hasFilters = !!(debouncedSearch || paymentStatusFilter);

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setPaymentStatusFilter('');
    setPage(1);
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-6xl">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-brand-navy">Enrollments</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            View and manage all course enrollments
          </p>
        </div>
        <button
          onClick={openEnrollModal}
          className="inline-flex items-center gap-2 bg-brand-blue text-white text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-brand-blue-vivid transition-colors shrink-0"
        >
          <Plus className="h-4 w-4" />
          Enroll learner
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          <Input
            placeholder="Search by learner or course..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
        <Select
          value={paymentStatusFilter}
          onValueChange={(v) => { setPaymentStatusFilter(v ?? ''); setPage(1); }}
          items={[
            { value: '', label: 'All statuses' },
            { value: 'FREE', label: 'Free' },
            { value: 'PENDING', label: 'Pending' },
            { value: 'PAID', label: 'Paid' },
            { value: 'FAILED', label: 'Failed' },
            { value: 'REFUNDED', label: 'Refunded' },
          ]}
        >
          <SelectTrigger className="h-9 min-w-40">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All statuses</SelectItem>
            <SelectItem value="FREE">Free</SelectItem>
            <SelectItem value="PENDING">Pending</SelectItem>
            <SelectItem value="PAID">Paid</SelectItem>
            <SelectItem value="FAILED">Failed</SelectItem>
            <SelectItem value="REFUNDED">Refunded</SelectItem>
          </SelectContent>
        </Select>
        {hasFilters && (
          <button
            onClick={clearFilters}
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 border border-slate-200 rounded-lg px-3 py-2 hover:border-slate-300 hover:text-slate-700 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
      </div>

      {/* Content */}
      {error ? (
        <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />
      ) : (
        <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
          {isLoading ? (
            <div className="divide-y divide-[#F8FAFC]">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="px-6 py-4 flex items-center gap-4">
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-36" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                  <div className="flex-1 space-y-1.5 hidden md:block">
                    <Skeleton className="h-3.5 w-40" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-2 w-24 rounded-full hidden sm:block" />
                  <Skeleton className="h-3.5 w-20 hidden sm:block" />
                  <Skeleton className="h-7 w-8" />
                </div>
              ))}
            </div>
          ) : enrollments.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No enrollments yet"
              description={
                hasFilters
                  ? 'Try adjusting your filters.'
                  : 'Enroll a learner in a course to get started.'
              }
              className="py-16"
            />
          ) : (
            <>
              {/* Table header */}
              <div className="px-6 py-2.5 flex items-center gap-4 bg-[#F8FAFC] border-b border-[#F1F5F9]">
                <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Learner
                </span>
                <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-slate-400 hidden md:block">
                  Course
                </span>
                <span className="w-20 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Payment
                </span>
                <span className="w-32 text-xs font-semibold uppercase tracking-wide text-slate-400 hidden sm:block">
                  Progress
                </span>
                <span className="w-24 text-xs font-semibold uppercase tracking-wide text-slate-400 hidden sm:block">
                  Enrolled
                </span>
                <span className="w-8 shrink-0" />
              </div>

              {/* Rows */}
              <div className="divide-y divide-[#F8FAFC]">
                {enrollments.map((enrollment) => (
                  <div
                    key={enrollment.id}
                    className="px-6 py-3.5 flex items-center gap-4 hover:bg-[#FAFBFC] transition-colors"
                  >
                    {/* Learner */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-brand-navy truncate">
                        {enrollment.user.name}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {enrollment.user.email}
                      </p>
                    </div>

                    {/* Course */}
                    <div className="flex-1 min-w-0 hidden md:flex items-center gap-2">
                      <p className="text-sm text-brand-navy truncate">
                        {enrollment.course.title}
                      </p>
                      <span
                        className={`shrink-0 text-xs font-medium px-2.5 py-0.5 rounded-full ${TYPE_STYLES[enrollment.course.type] ?? 'bg-slate-100 text-slate-600'}`}
                      >
                        {capFirst(enrollment.course.type)}
                      </span>
                    </div>

                    {/* Payment status */}
                    <div className="w-20 flex">
                      <span
                        className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${PAYMENT_STYLES[enrollment.paymentStatus] ?? 'bg-slate-100 text-slate-600'}`}
                      >
                        {capFirst(enrollment.paymentStatus)}
                      </span>
                    </div>

                    {/* Progress bar */}
                    <div className="w-32 hidden sm:flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-brand-blue rounded-full"
                          style={{ width: `${Math.min(enrollment.progress, 100)}%` }}
                        />
                      </div>
                      <span className="text-xs text-slate-400 shrink-0 w-8 text-right">
                        {Math.round(enrollment.progress)}%
                      </span>
                    </div>

                    {/* Enrolled date */}
                    <span className="w-24 text-xs text-slate-400 hidden sm:block">
                      {formatDate(enrollment.enrolledAt)}
                    </span>

                    {/* Delete */}
                    <div className="w-8 flex justify-end shrink-0">
                      <button
                        onClick={() => setDeleteTarget(enrollment)}
                        className="p-1.5 rounded-md text-slate-300 hover:text-red-500 hover:bg-red-50 transition-colors"
                        title="Remove enrollment"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="px-6 py-3.5 flex items-center justify-between border-t border-[#F1F5F9]">
                  <span className="text-xs text-slate-400">
                    Showing {from} to {to} of {total} enrollments
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="text-xs font-medium px-3 py-1.5 rounded-md border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      Previous
                    </button>
                    <button
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      className="text-xs font-medium px-3 py-1.5 rounded-md border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Enroll learner dialog */}
      <Dialog
        open={enrollOpen}
        onOpenChange={(open) => { if (!open) setEnrollOpen(false); }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Enroll learner</DialogTitle>
            <DialogDescription>
              Select a learner and a published course to create the enrollment.
            </DialogDescription>
          </DialogHeader>
          {isLoadingModal ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            </div>
          ) : (
            <form onSubmit={handleEnroll} className="space-y-4 mt-2">
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                  Learner
                </label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  required
                  className="w-full h-9 rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <option value="" disabled>
                    Select a learner...
                  </option>
                  {learners.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                  Course
                </label>
                <select
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  required
                  className="w-full h-9 rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <option value="" disabled>
                    Select a course...
                  </option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEnrollOpen(false)}
                  disabled={isEnrolling}
                  className="inline-flex items-center px-4 py-2 rounded-lg border border-[#E2E8F0] text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isEnrolling || !selectedUserId || !selectedCourseId}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-blue text-white text-sm font-semibold hover:bg-brand-blue-vivid transition-colors disabled:opacity-50"
                >
                  {isEnrolling && <Loader2 className="h-4 w-4 animate-spin" />}
                  Enroll
                </button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Remove enrollment confirm */}
      <ConfirmModal
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Remove enrollment"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.user.name}'s enrollment from "${deleteTarget.course.title}"? Their progress will be lost.`
            : undefined
        }
        confirmLabel="Remove"
        onConfirm={handleDelete}
        isLoading={isDeleting}
        variant="danger"
      />
    </div>
  );
}
