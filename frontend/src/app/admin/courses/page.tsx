'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Plus, Search, Pencil, Layers, Trash2, BookOpen } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiDelete } from '@/lib/api';
import { getImageUrl } from '@/lib/utils';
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

interface Course {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  category: string;
  type: 'FREE' | 'PAID';
  level: string;
  price: number;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED';
  thumbnail: string | null;
  createdAt: string;
  _count: { enrollments: number; lessons: number };
}

interface CoursesResponse {
  courses: Course[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const STATUS_STYLES: Record<string, string> = {
  PUBLISHED:   'bg-green-50 text-green-700',
  DRAFT:       'bg-slate-100 text-slate-600',
  UNPUBLISHED: 'bg-amber-50 text-amber-700',
};

const TYPE_STYLES: Record<string, string> = {
  FREE: 'bg-blue-50 text-blue-700',
  PAID: 'bg-purple-50 text-purple-700',
};

function capFirst(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

const LIMIT = 20;

export default function AdminCoursesPage() {
  const router = useRouter();

  const [courses, setCourses] = useState<Course[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Course | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Debounce search — reset page on change
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Fetch courses
  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (statusFilter) params.set('status', statusFilter);
        if (typeFilter) params.set('type', typeFilter);
        params.set('page', String(page));

        const res = await apiGet<CoursesResponse>(`/api/courses/admin?${params}`);
        if (!active) return;
        setCourses(res.data.courses);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages);
      } catch {
        if (active) setError('Failed to load courses.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => { active = false; };
  }, [debouncedSearch, statusFilter, typeFilter, page, fetchKey]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await apiDelete<{ message: string }>(`/api/courses/${deleteTarget.id}`);
      toast.success(`"${deleteTarget.title}" deleted.`);
      setDeleteTarget(null);
      setFetchKey((k) => k + 1);
    } catch {
      toast.error('Failed to delete course.', { duration: 6000 });
    } finally {
      setIsDeleting(false);
    }
  };

  const from = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const to = Math.min(page * LIMIT, total);
  const hasFilters = !!(debouncedSearch || statusFilter || typeFilter);

  return (
    <div className="p-6 lg:p-8 max-w-6xl">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-brand-navy">Courses</h1>
          <p className="text-sm text-slate-400 mt-0.5">Manage your course catalog</p>
        </div>
        <Link
          href="/admin/courses/create"
          className="inline-flex items-center gap-2 bg-brand-blue text-white text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-brand-blue-vivid transition-colors duration-150 shrink-0"
        >
          <Plus className="h-4 w-4" />
          New course
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          <Input
            placeholder="Search courses..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>

        <Select
          value={statusFilter || undefined}
          onValueChange={(v) => { setStatusFilter(!v || v === '__all' ? '' : v); setPage(1); }}
        >
          <SelectTrigger className="h-9 min-w-36">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all">All statuses</SelectItem>
            <SelectItem value="DRAFT">Draft</SelectItem>
            <SelectItem value="PUBLISHED">Published</SelectItem>
            <SelectItem value="UNPUBLISHED">Unpublished</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={typeFilter || undefined}
          onValueChange={(v) => { setTypeFilter(!v || v === '__all' ? '' : v); setPage(1); }}
        >
          <SelectTrigger className="h-9 min-w-28">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all">All types</SelectItem>
            <SelectItem value="FREE">Free</SelectItem>
            <SelectItem value="PAID">Paid</SelectItem>
          </SelectContent>
        </Select>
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
                  <Skeleton className="h-10 w-10 rounded-md shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-48" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                  <Skeleton className="h-3.5 w-20 hidden md:block" />
                  <Skeleton className="h-5 w-12 rounded-full" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-3.5 w-8 hidden sm:block" />
                  <Skeleton className="h-7 w-20" />
                </div>
              ))}
            </div>
          ) : courses.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No courses found"
              description={
                hasFilters
                  ? 'Try adjusting your filters.'
                  : 'Create your first course to get started.'
              }
              action={
                !hasFilters
                  ? { label: 'New course', onClick: () => router.push('/admin/courses/create') }
                  : undefined
              }
              className="py-16"
            />
          ) : (
            <>
              {/* Table header */}
              <div className="px-6 py-2.5 flex items-center gap-4 bg-[#F8FAFC] border-b border-[#F1F5F9]">
                <div className="h-10 w-10 shrink-0" />
                <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Course</span>
                <span className="w-28 text-xs font-semibold uppercase tracking-wide text-slate-400 hidden md:block">Category</span>
                <span className="w-14 text-xs font-semibold uppercase tracking-wide text-slate-400 text-center">Type</span>
                <span className="w-24 text-xs font-semibold uppercase tracking-wide text-slate-400 text-center">Status</span>
                <span className="w-12 text-xs font-semibold uppercase tracking-wide text-slate-400 text-right hidden sm:block">Enrolled</span>
                <span className="w-24 shrink-0" />
              </div>

              {/* Rows */}
              <div className="divide-y divide-[#F8FAFC]">
                {courses.map((course) => (
                  <div key={course.id} className="px-6 py-3.5 flex items-center gap-4 hover:bg-[#FAFBFC] transition-colors">
                    {/* Thumbnail */}
                    <div className="h-10 w-10 shrink-0 rounded-md overflow-hidden bg-slate-100 flex items-center justify-center">
                      {course.thumbnail ? (
                        <Image
                          src={getImageUrl(course.thumbnail) || ''}
                          alt=""
                          width={40}
                          height={40}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <BookOpen className="h-4 w-4 text-slate-300" />
                      )}
                    </div>

                    {/* Title + description */}
                    <div className="flex-1 min-w-0">
                      <Link
                        href={`/admin/courses/${course.id}/edit`}
                        className="text-sm font-medium text-brand-navy hover:text-brand-blue truncate block transition-colors"
                      >
                        {course.title}
                      </Link>
                      {course.shortDescription && (
                        <p className="text-xs text-slate-400 truncate mt-0.5">{course.shortDescription}</p>
                      )}
                    </div>

                    {/* Category */}
                    <span className="w-28 text-xs text-slate-500 hidden md:block truncate">{course.category}</span>

                    {/* Type badge */}
                    <div className="w-14 flex justify-center">
                      <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${TYPE_STYLES[course.type] ?? 'bg-slate-100 text-slate-600'}`}>
                        {capFirst(course.type)}
                      </span>
                    </div>

                    {/* Status badge */}
                    <div className="w-24 flex justify-center">
                      <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${STATUS_STYLES[course.status] ?? 'bg-slate-100 text-slate-600'}`}>
                        {capFirst(course.status)}
                      </span>
                    </div>

                    {/* Enrollment count */}
                    <span className="w-12 text-xs text-slate-500 text-right hidden sm:block">
                      {course._count.enrollments}
                    </span>

                    {/* Actions */}
                    <div className="w-24 flex items-center justify-end gap-1 shrink-0">
                      <Link
                        href={`/admin/courses/${course.id}/edit`}
                        title="Edit"
                        className="p-1.5 rounded-md text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href={`/admin/courses/${course.id}/builder`}
                        title="Course builder"
                        className="p-1.5 rounded-md text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                      >
                        <Layers className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        onClick={() => setDeleteTarget(course)}
                        title="Delete"
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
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
                    Showing {from} to {to} of {total} courses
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

      {/* Delete confirm modal */}
      <ConfirmModal
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Delete course"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" and all its lessons and enrollments will be permanently deleted. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete"
        onConfirm={handleDelete}
        isLoading={isDeleting}
        variant="danger"
      />
    </div>
  );
}
