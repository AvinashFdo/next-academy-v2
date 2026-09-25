'use client';

import { useState, useEffect, useRef } from 'react';
import { Search, BookOpen } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import CourseCard, { type CourseCardProps } from '@/components/course/CourseCard';
import EmptyState from '@/components/common/EmptyState';
import { apiGet } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type Course = CourseCardProps & { createdAt: string };

interface CoursesResponse {
  courses: Course[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface InitialParams {
  search?: string;
  category?: string;
  level?: string;
  type?: string;
  page?: string;
}

interface CatalogClientProps {
  initialParams: InitialParams;
  initialCourses: Course[];
  initialTotal: number;
  initialTotalPages: number;
  initialPage: number;
  initialLimit: number;
  initialCategories: string[];
}

type SortOption = 'newest' | 'popular';

// ─── Component ────────────────────────────────────────────────────────────────

export default function CatalogClient({
  initialParams,
  initialCourses,
  initialTotal,
  initialTotalPages,
  initialPage,
  initialLimit,
  initialCategories,
}: CatalogClientProps) {
  const router = useRouter();
  const isFirstRender = useRef(true);
  // Separate from isFirstRender above (which the URL-sync effect below
  // already consumes on mount) — this guards the data-fetch effect so it
  // doesn't immediately re-fetch data the server already provided.
  const isInitialDataLoad = useRef(true);

  // Filter state — seeded from SSR search params
  const [search, setSearch] = useState(initialParams.search ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(initialParams.search ?? '');
  const [category, setCategory] = useState(initialParams.category ?? '');
  const [level, setLevel] = useState(initialParams.level ?? '');
  const [type, setType] = useState(initialParams.type ?? '');
  const [sort, setSort] = useState<SortOption>('newest');
  const [page, setPage] = useState(initialPage || Number(initialParams.page ?? 1));
  const [limit] = useState(initialLimit || 12);

  // Data state — seeded from SSR data, so the first paint already has
  // real content instead of an empty/skeleton state
  const [courses, setCourses] = useState<Course[]>(initialCourses);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialTotalPages || 1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Categories for the filter dropdown — seeded from SSR data
  const [categories] = useState<string[]>(initialCategories);

  const hasFilters = !!(debouncedSearch || category || level || type);

  // ─── Debounce search ───────────────────────────────────────────────────────

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // ─── Sync filters to URL (shallow) ────────────────────────────────────────

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (category) params.set('category', category);
    if (level) params.set('level', level);
    if (type) params.set('type', type);
    if (page > 1) params.set('page', String(page));
    const q = params.toString();
    router.push(q ? `/catalog?${q}` : '/catalog', { scroll: false });
  }, [debouncedSearch, category, level, type, page, router]);

  // ─── Fetch courses ─────────────────────────────────────────────────────────
  // Categories are not re-fetched here — they're seeded once from server
  // data above and never change based on filter interactions.

  useEffect(() => {
    if (isInitialDataLoad.current) {
      isInitialDataLoad.current = false;
      return; // Skip fetch on first render - server already provided this data
    }

    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (category) params.set('category', category);
        if (level) params.set('level', level);
        if (type) params.set('type', type);
        params.set('page', String(page));
        params.set('limit', String(limit));

        const res = await apiGet<CoursesResponse>(`/api/courses?${params}`);
        if (!active) return;
        setCourses(res.data.courses);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages);
      } catch {
        if (active) setError('Failed to load courses. Please try again.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();
    return () => { active = false; };
  }, [debouncedSearch, category, level, type, page, limit]);

  // ─── Client-side sort ──────────────────────────────────────────────────────

  const sortedCourses = [...courses].sort((a, b) => {
    if (sort === 'popular') return b._count.enrollments - a._count.enrollments;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setCategory('');
    setLevel('');
    setType('');
    setPage(1);
  };

  const resultsText = () => {
    if (total === 0) return null;
    if (total === 1) return '1 course found';
    if (totalPages <= 1) return `${total} courses found`;
    const from = (page - 1) * limit + 1;
    const to = Math.min(page * limit, total);
    return `Showing ${from} to ${to} of ${total} courses`;
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-10 pb-10">

      {/* Filter card — overlaps the navy header band */}
      <div className="bg-white rounded-2xl shadow-lg border border-[#E2E8F0] px-6 py-4 -mt-8 relative z-10">
        <div className="flex flex-wrap gap-3 items-center">
          {/* Search */}
          <div className="relative flex-1 min-w-52">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search courses..."
              className="pl-9 h-9 text-sm"
            />
          </div>

          {/* Category */}
          <Select
            value={category}
            onValueChange={(v) => { setCategory(v ?? ''); setPage(1); }}
            items={[{ value: '', label: 'All categories' }, ...categories.map((cat) => ({ value: cat, label: cat }))]}
          >
            <SelectTrigger className="h-9 min-w-36 bg-white border-[#E2E8F0] text-[#0D0F1F] text-sm">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All categories</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat} value={cat}>{cat}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Level */}
          <Select
            value={level}
            onValueChange={(v) => { setLevel(v ?? ''); setPage(1); }}
            items={[
              { value: '', label: 'All levels' },
              { value: 'BEGINNER', label: 'Beginner' },
              { value: 'INTERMEDIATE', label: 'Intermediate' },
              { value: 'ADVANCED', label: 'Advanced' },
            ]}
          >
            <SelectTrigger className="h-9 min-w-32 bg-white border-[#E2E8F0] text-[#0D0F1F] text-sm">
              <SelectValue placeholder="All levels" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All levels</SelectItem>
              <SelectItem value="BEGINNER">Beginner</SelectItem>
              <SelectItem value="INTERMEDIATE">Intermediate</SelectItem>
              <SelectItem value="ADVANCED">Advanced</SelectItem>
            </SelectContent>
          </Select>

          {/* Type */}
          <Select
            value={type}
            onValueChange={(v) => { setType(v ?? ''); setPage(1); }}
            items={[
              { value: '', label: 'All types' },
              { value: 'FREE', label: 'Free' },
              { value: 'PAID', label: 'Paid' },
            ]}
          >
            <SelectTrigger className="h-9 min-w-28 bg-white border-[#E2E8F0] text-[#0D0F1F] text-sm">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All types</SelectItem>
              <SelectItem value="FREE">Free</SelectItem>
              <SelectItem value="PAID">Paid</SelectItem>
            </SelectContent>
          </Select>

          {/* Sort */}
          <Select
            value={sort}
            onValueChange={(v) => setSort(v as SortOption)}
            items={[
              { value: 'newest', label: 'Newest' },
              { value: 'popular', label: 'Most popular' },
            ]}
          >
            <SelectTrigger className="h-9 min-w-36 bg-white border-[#E2E8F0] text-[#0D0F1F] text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest</SelectItem>
              <SelectItem value="popular">Most popular</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Results count */}
      {!isLoading && !error && resultsText() && (
        <p className="text-sm text-slate-400 mt-4 mb-6">{resultsText()}</p>
      )}

      {/* Grid / state */}
      {error ? (
        <div className="bg-white rounded-xl border border-[#E2E8F0] py-16 text-center text-sm text-red-500">
          {error}
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
              <Skeleton className="w-full" style={{ aspectRatio: '16/9' }} />
              <div className="p-5 space-y-2.5">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-3 w-4/5" />
                <Skeleton className="h-3 w-3/5" />
                <div className="pt-1 flex justify-between">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-12" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : sortedCourses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses found"
          description="Try adjusting your filters or search terms."
          action={
            hasFilters
              ? { label: 'Clear filters', onClick: clearFilters }
              : undefined
          }
          className="bg-white rounded-xl border border-[#E2E8F0]"
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedCourses.map((course) => (
            <CourseCard key={course.id} {...course} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {!isLoading && !error && totalPages > 1 && (
        <div className="flex items-center justify-end mt-8 pt-4 border-t border-[#F1F5F9]">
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
    </div>
  );
}
