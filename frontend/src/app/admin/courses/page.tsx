'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Plus, Search, Star, BookOpen, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPatch } from '@/lib/api';
import { getImageUrl, formatPrice, cn } from '@/lib/utils';
import CourseLifecycleActions from '@/components/admin/CourseLifecycleActions';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import StatusPill from '@/components/common/StatusPill';
import SegmentedControl from '@/components/common/SegmentedControl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Course {
  id: string;
  title: string;
  slug: string;
  type: 'FREE' | 'PAID';
  price: number;
  compareAtPrice: number | null;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
  isFeatured: boolean;
  thumbnail: string | null;
  ratingAvg: number;
  ratingCount: number;
  categoryDetail: { id: string; name: string; slug: string } | null;
  subCategoryDetail: { id: string; name: string; slug: string } | null;
  _count: { enrollments: number; lessons: number; transactions: number; certificates: number };
}

interface CoursesResponse {
  courses: Course[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface CategoryOption {
  id: string;
  name: string;
  slug: string;
}

type StatusFilter = 'ALL' | 'PUBLISHED' | 'DRAFT' | 'UNPUBLISHED' | 'ARCHIVED';

export default function AdminCoursesPage() {
  const router = useRouter();

  const [courses, setCourses] = useState<Course[]>([]);
  const [total, setTotal] = useState(0);
  const [publishedCount, setPublishedCount] = useState<number | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchKey, setFetchKey] = useState(0);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  // Deep links such as /admin/courses?status=Draft (dashboard "Needs attention")
  const [status, setStatus] = useState<StatusFilter>(() => {
    if (typeof window === 'undefined') return 'ALL';
    const requested = new URLSearchParams(window.location.search).get('status')?.toUpperCase();
    return requested === 'DRAFT' || requested === 'PUBLISHED' || requested === 'UNPUBLISHED' || requested === 'ARCHIVED' ? requested : 'ALL';
  });

  const [categories, setCategories] = useState<CategoryOption[]>([]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Category filter options — top-level categories
  useEffect(() => {
    apiGet<{ categories: { id: string; name: string; slug: string; parentId: string | null }[] }>('/api/categories')
      .then((res) => setCategories(res.data.categories.filter((c) => !c.parentId)))
      .catch(() => setCategories([]));
  }, []);

  // Published count for the header subtitle
  useEffect(() => {
    apiGet<CoursesResponse>('/api/courses/admin?status=PUBLISHED&limit=1')
      .then((res) => setPublishedCount(res.data.total))
      .catch(() => setPublishedCount(null));
  }, [fetchKey]);

  // Courses list
  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (category) params.set('category', category);
        if (type) params.set('type', type);
        if (status !== 'ALL') params.set('status', status);
        params.set('page', String(page));

        const res = await apiGet<CoursesResponse>(`/api/courses/admin?${params}`);
        if (!active) return;
        setCourses(res.data.courses);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages || 1);
      } catch {
        if (active) toast.error('Failed to load courses.', { duration: 6000 });
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();
    return () => { active = false; };
  }, [debouncedSearch, category, type, status, page, fetchKey]);

  const toggleFeatured = async (course: Course) => {
    // Optimistic update
    setCourses((prev) => prev.map((c) => (c.id === course.id ? { ...c, isFeatured: !c.isFeatured } : c)));
    try {
      await apiPatch(`/api/courses/${course.id}/featured`);
    } catch {
      toast.error('Failed to update featured status.', { duration: 6000 });
      setCourses((prev) => prev.map((c) => (c.id === course.id ? { ...c, isFeatured: course.isFeatured } : c)));
    }
  };

  const columns: DataTableColumn<Course>[] = [
    {
      key: 'course',
      header: 'Course',
      render: (c) => {
        const thumbUrl = getImageUrl(c.thumbnail);
        return (
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-[52px] h-[38px] shrink-0 rounded-lg overflow-hidden bg-tint-strong">
              {thumbUrl ? (
                <Image src={thumbUrl} alt="" fill className="object-cover" sizes="52px" />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <BookOpen className="h-4 w-4 text-accent-soft" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <Link
                href={`/admin/courses/${c.id}/edit`}
                className="text-sm font-bold text-ink hover:text-accent truncate block transition-colors"
              >
                {c.title}
              </Link>
              <p className="text-xs text-subtle truncate mt-0.5">
                {c.categoryDetail?.name ?? '—'}
                {c.subCategoryDetail && <> › {c.subCategoryDetail.name}</>}
                {' · '}{c._count.lessons} lesson{c._count.lessons !== 1 ? 's' : ''}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'price',
      header: 'Price',
      widthClassName: 'w-28',
      render: (c) => (
        <span className="text-sm">
          {c.type === 'FREE' ? (
            <span className="font-bold text-ink">Free</span>
          ) : (
            <>
              <span className="font-bold text-ink">{formatPrice(c.price)}</span>
              {c.compareAtPrice != null && c.compareAtPrice > c.price && (
                <span className="ml-1.5 text-xs text-faint line-through">{formatPrice(c.compareAtPrice)}</span>
              )}
            </>
          )}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      widthClassName: 'w-28',
      render: (c) => <StatusPill status={c.status} />,
    },
    {
      key: 'featured',
      header: 'Featured',
      widthClassName: 'w-24',
      align: 'center',
      render: (c) => (
        <button
          type="button"
          onClick={() => toggleFeatured(c)}
          aria-label={c.isFeatured ? 'Remove from featured' : 'Mark as featured'}
          className="text-lg leading-none"
        >
          <Star
            className={cn('h-[18px] w-[18px]', c.isFeatured ? 'fill-star text-star' : 'text-border-strong')}
          />
        </button>
      ),
    },
    {
      key: 'enrolled',
      header: 'Enrolled',
      widthClassName: 'w-24',
      render: (c) => <span className="text-sm text-body">{c._count.enrollments}</span>,
    },
    {
      key: 'rating',
      header: 'Rating',
      widthClassName: 'w-20',
      render: (c) => (
        <span className="text-sm text-body">{c.ratingCount > 0 ? `★ ${c.ratingAvg.toFixed(1)}` : '—'}</span>
      ),
    },
    {
      key: 'actions',
      header: '',
      widthClassName: 'w-52',
      align: 'right',
      render: (c) => (
        <div className="flex items-center justify-end gap-1.5">
          <Link
            href={`/admin/courses/${c.id}/edit`}
            className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-bold text-ink hover:border-accent transition-colors"
          >
            Edit
          </Link>
          <Link
            href={`/admin/courses/${c.id}/builder`}
            className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-bold text-ink hover:border-accent transition-colors"
          >
            Curriculum
          </Link>
          <CourseLifecycleActions
            variant="menu"
            course={{
              id: c.id,
              title: c.title,
              status: c.status,
              counts: {
                enrollments: c._count.enrollments,
                transactions: c._count.transactions,
                certificates: c._count.certificates,
              },
            }}
            onChanged={() => setFetchKey((k) => k + 1)}
            onDeleted={() => {
              // Deleting the last row on a page would leave an empty page behind.
              if (courses.length === 1 && page > 1) setPage((p) => p - 1);
              setFetchKey((k) => k + 1);
            }}
          />
        </div>
      ),
    },
  ];

  const from = total === 0 ? 0 : (page - 1) * 20 + 1;
  const to = Math.min(page * 20, total);
  const hasFilters = !!(debouncedSearch || category || type || status !== 'ALL');

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setCategory('');
    setType('');
    setStatus('ALL');
    setPage(1);
  };

  return (
    <div>
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Courses</h1>
          <p className="text-sm text-subtle mt-1">
            {total} course{total !== 1 ? 's' : ''}
            {publishedCount != null && <> · {publishedCount} published</>}
          </p>
        </div>
        <Button variant="primary" onClick={() => router.push('/admin/courses/create')}>
          <Plus className="h-4 w-4" />
          New course
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 mt-5">
        <div className="relative flex-1 min-w-60">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-faint pointer-events-none" />
          <Input
            placeholder="Search courses…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10"
          />
        </div>

        <Select
          value={category}
          onValueChange={(v) => { setCategory(v ?? ''); setPage(1); }}
          items={[{ value: '', label: 'All categories' }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]}
        >
          <SelectTrigger className="h-10 min-w-40 bg-white">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.slug}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={type}
          onValueChange={(v) => { setType(v ?? ''); setPage(1); }}
          items={[
            { value: '', label: 'All types' },
            { value: 'FREE', label: 'Free' },
            { value: 'PAID', label: 'Paid' },
          ]}
        >
          <SelectTrigger className="h-10 min-w-32 bg-white">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All types</SelectItem>
            <SelectItem value="FREE">Free</SelectItem>
            <SelectItem value="PAID">Paid</SelectItem>
          </SelectContent>
        </Select>

        <SegmentedControl
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'PUBLISHED', label: 'Published' },
            { value: 'DRAFT', label: 'Draft' },
            { value: 'UNPUBLISHED', label: 'Unpublished' },
            { value: 'ARCHIVED', label: 'Archived' },
          ]}
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
          variant="accent"
          className="bg-white border border-border"
        />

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

      {/* Table */}
      <div className="mt-4">
        <DataTable
          columns={columns}
          rows={courses}
          rowKey={(c) => c.id}
          isLoading={isLoading}
          emptyState={
            hasFilters
              ? 'No courses match your filters.'
              : 'No courses yet — create your first one.'
          }
        />

        {!isLoading && total > 0 && (
          <div className="flex items-center justify-between px-1 py-3.5">
            <span className="text-[13px] text-subtle">
              Showing {from}–{to} of {total}
            </span>
            <div className="flex gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="text-[13px] font-semibold px-3 py-1.5 rounded-lg border border-border text-body hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Previous
              </button>
              <button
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
