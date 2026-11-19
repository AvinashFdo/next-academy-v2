'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Plus, Star, BookOpen, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPatch } from '@/lib/api';
import { getImageUrl, formatPrice, cn } from '@/lib/utils';
import CourseLifecycleActions from '@/components/admin/CourseLifecycleActions';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import StatusPill from '@/components/common/StatusPill';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import SearchInput from '@/components/common/SearchInput';
import { Button, buttonVariants } from '@/components/ui/button';
import PageHeader from '@/components/common/PageHeader';
import EmptyState from '@/components/common/EmptyState';
import ErrorMessage from '@/components/common/ErrorMessage';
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
  const [error, setError] = useState<string | null>(null);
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
      setError(null);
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
        if (active) setError('We couldn’t load the courses.');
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
                {c.categoryDetail?.name ?? 'None'}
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
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => toggleFeatured(c)}
          aria-label={c.isFeatured ? 'Remove from featured' : 'Mark as featured'}
        >
          <Star
            className={cn('h-[18px] w-[18px]', c.isFeatured ? 'fill-star text-star' : 'text-border-strong')}
          />
        </Button>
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
        <span className="text-sm text-body">{c.ratingCount > 0 ? `★ ${c.ratingAvg.toFixed(1)}` : 'No ratings'}</span>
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
            className={buttonVariants({ variant: 'outline-light', size: 'sm' })}
          >
            Edit
          </Link>
          <Link
            href={`/admin/courses/${c.id}/builder`}
            className={buttonVariants({ variant: 'outline-light', size: 'sm' })}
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
      <PageHeader title="Courses" description={<>{total} course{total !== 1 ? 's' : ''}
            {publishedCount != null && <> · {publishedCount} published</>}</>} action={<><Button variant="primary" onClick={() => router.push('/admin/courses/create')}>
          <Plus className="h-4 w-4" />
          New course
        </Button></>} />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 mt-5">
        <SearchInput
          aria-label="Search courses"
          placeholder="Search courses…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 min-w-60"
        />

        <Select
          value={category}
          onValueChange={(v) => { setCategory(v ?? ''); setPage(1); }}
          items={[{ value: '', label: 'All categories' }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]}
        >
          <SelectTrigger aria-label="Category" className="min-w-40 bg-white">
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
          <SelectTrigger aria-label="Course type" className="min-w-32 bg-white">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All types</SelectItem>
            <SelectItem value="FREE">Free</SelectItem>
            <SelectItem value="PAID">Paid</SelectItem>
          </SelectContent>
        </Select>

        <SegmentedTabs
          aria-label="Filter by status"
          className="flex-nowrap overflow-x-auto"
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'PUBLISHED', label: 'Published' },
            { value: 'DRAFT', label: 'Draft' },
            { value: 'UNPUBLISHED', label: 'Unpublished' },
            { value: 'ARCHIVED', label: 'Archived' },
          ]}
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
        />

        {hasFilters && (
          <Button variant="outline-light" onClick={clearFilters}>
            <X className="size-3.5" />
            Clear filters
          </Button>
        )}
      </div>

      {/* Table */}
      <div className="mt-4">
        {error ? (
          <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} className="rounded-2xl border border-border bg-white" />
        ) : (
        <DataTable
          columns={columns}
          rows={courses}
          rowKey={(c) => c.id}
          isLoading={isLoading}
          emptyState={
            hasFilters ? (
              <EmptyState
                icon={BookOpen}
                title="No courses match your filters"
                description="Try a different search, or clear the filters to see every course."
                action={{ label: 'Clear filters', onClick: clearFilters, variant: 'outline' }}
              />
            ) : (
              <EmptyState
                icon={BookOpen}
                title="No courses yet"
                description="Create your first course to get started."
                action={{ label: 'New course', onClick: () => router.push('/admin/courses/create') }}
              />
            )
          }
        />
        )}

        {!isLoading && total > 0 && (
          <div className="flex items-center justify-between px-1 py-3.5">
            <span className="text-[13px] text-subtle">
              Showing {from} to {to} of {total}
            </span>
            <div className="flex gap-1.5">
              <Button
                variant="outline-light"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Previous
              </Button>
              <Button
                variant="outline-light"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
