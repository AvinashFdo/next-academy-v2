'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, ChevronDown, ChevronRight, Search, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
import Chip from '@/components/common/Chip';
import { apiGet } from '@/lib/api';
import { cn } from '@/lib/utils';

import ErrorMessage from '@/components/common/ErrorMessage';
// ─── Types ────────────────────────────────────────────────────────────────────

type Course = CourseCardProps & { createdAt: string };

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
  _count: { courses: number };
}

interface InitialParams {
  search?: string;
  category?: string;
  level?: string;
  type?: string;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  page?: string;
}

interface CatalogClientProps {
  initialParams: InitialParams;
  initialCourses: Course[];
  initialTotal: number;
  initialTotalPages: number;
  initialPage: number;
  initialLimit: number;
  initialCategories: CategoryOption[];
}

type SortOption = 'newest' | 'popular' | 'price_asc';

// ─── Constants ────────────────────────────────────────────────────────────────

// TODO(data): no endpoint exposes the real min/max course price — 500 is used
// as a reasonable filter ceiling until one exists.
const PRICE_MAX = 500;
const PRICE_STEP = 10;

const LEVELS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
];

const SORTS: { value: SortOption; label: string }[] = [
  { value: 'popular', label: 'Most popular' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: low to high' },
];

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
  // On a phone the filters sit behind a button, so the courses come first.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [search, setSearch] = useState(initialParams.search ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(initialParams.search ?? '');
  const [category, setCategory] = useState(initialParams.category ?? '');
  const [level, setLevel] = useState(initialParams.level ?? '');
  const [type] = useState(initialParams.type ?? '');
  const [sort, setSort] = useState<SortOption>((initialParams.sort as SortOption) || 'popular');
  const [minPrice, setMinPrice] = useState(Number(initialParams.minPrice ?? 0));
  const [maxPrice, setMaxPrice] = useState(Number(initialParams.maxPrice ?? PRICE_MAX));
  const [debouncedPrice, setDebouncedPrice] = useState({ minPrice, maxPrice });
  const [page, setPage] = useState(initialPage || Number(initialParams.page ?? 1));
  const [limit] = useState(initialLimit || 12);

  // Data state — seeded from SSR data, so the first paint already has
  // real content instead of an empty/skeleton state
  const [courses, setCourses] = useState<Course[]>(initialCourses);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialTotalPages || 1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Categories for the sidebar filter — seeded from SSR data (real slugs +
  // published-course counts from GET /api/categories)
  const [categories] = useState<CategoryOption[]>(initialCategories);

  const hasFilters = !!(
    debouncedSearch || category || level || type ||
    debouncedPrice.minPrice > 0 || debouncedPrice.maxPrice < PRICE_MAX
  );

  // ─── Debounce search ───────────────────────────────────────────────────────

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // ─── Debounce price slider ─────────────────────────────────────────────────

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedPrice({ minPrice, maxPrice });
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [minPrice, maxPrice]);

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
    if (debouncedPrice.minPrice > 0) params.set('minPrice', String(debouncedPrice.minPrice));
    if (debouncedPrice.maxPrice < PRICE_MAX) params.set('maxPrice', String(debouncedPrice.maxPrice));
    if (sort !== 'popular') params.set('sort', sort);
    if (page > 1) params.set('page', String(page));
    const q = params.toString();
    router.push(q ? `/catalog?${q}` : '/catalog', { scroll: false });
  }, [debouncedSearch, category, level, type, debouncedPrice, sort, page, router]);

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
        if (debouncedPrice.minPrice > 0) params.set('minPrice', String(debouncedPrice.minPrice));
        if (debouncedPrice.maxPrice < PRICE_MAX) params.set('maxPrice', String(debouncedPrice.maxPrice));
        params.set('sort', sort);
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
  }, [debouncedSearch, category, level, type, debouncedPrice, sort, page, limit]);

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setCategory('');
    setLevel('');
    setMinPrice(0);
    setMaxPrice(PRICE_MAX);
    setDebouncedPrice({ minPrice: 0, maxPrice: PRICE_MAX });
    setSort('popular');
    setPage(1);
  };

  const resultsText = () => {
    if (total === 0) return '0 courses found';
    return `${total} course${total === 1 ? '' : 's'} found`;
  };

  // Windowed page numbers: current ± 1, plus first/last, with the mockup's
  // trailing "next" arrow.
  const pageNumbers = useMemo(() => {
    const set = new Set<number>();
    set.add(1);
    set.add(totalPages);
    for (let p = page - 1; p <= page + 1; p++) {
      if (p >= 1 && p <= totalPages) set.add(p);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [page, totalPages]);

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="content-wrap pt-2.5 pb-[100px] flex flex-col lg:flex-row gap-6 lg:gap-9 items-start lg:flex-wrap">

      {/* ── Sidebar filters ── */}
      <aside className="w-full lg:w-auto lg:flex-[0_1_250px] lg:min-w-[230px] flex flex-col gap-1.5">
        <div className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-faint pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search courses"
              placeholder="Search courses"
              className="h-11 pl-9 text-sm rounded-xl border-border-strong"
            />
          </div>
          <Button
            type="button"
            variant="outline-light"
            className="lg:hidden h-11 bg-white shrink-0"
            aria-expanded={filtersOpen}
            aria-controls="catalog-filters"
            onClick={() => setFiltersOpen((o) => !o)}
          >
            <SlidersHorizontal aria-hidden="true" />
            Filters
          </Button>
        </div>

        <div id="catalog-filters" className={cn('flex-col gap-1.5', filtersOpen ? 'flex' : 'hidden', 'lg:flex')}>

        {/* Category */}
        <div className="py-[18px] px-0.5 border-b border-border">
          <div className="font-bold text-[15px] flex items-center justify-between">
            Category
            <ChevronDown className="h-4 w-4 text-faint" />
          </div>
          <div className="flex flex-col gap-2.5 mt-3.5">
            {categories.map((cat) => (
              <label key={cat.id} className="flex items-center gap-2.5 text-sm text-body cursor-pointer">
                <input
                  type="checkbox"
                  checked={category === cat.slug}
                  onChange={() => { setCategory((c) => (c === cat.slug ? '' : cat.slug)); setPage(1); }}
                  className="accent-accent size-4"
                />
                {cat.name}
                <span className="ml-auto text-faint text-xs">{cat._count.courses}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Level */}
        <div className="py-[18px] px-0.5 border-b border-border">
          <div className="font-bold text-[15px]">Level</div>
          <div className="flex gap-1.5 flex-wrap mt-3">
            {LEVELS.map((l) => (
              <Chip
                key={l.value}
                label={l.label}
                active={level === l.value}
                onClick={() => { setLevel(l.value); setPage(1); }}
                size="sm"
              />
            ))}
          </div>
        </div>

        {/* Price — plain number inputs. A dual-handle slider was tried first
            (two overlapping <input type="range">), but the thumb's
            pointer-events:auto override never actually took effect in
            testing (computed style stayed "none", inherited from the
            pointer-events-none host), so dragging silently did nothing.
            Two labeled number inputs are simple and verifiably work. */}
        <div className="py-[18px] px-0.5 border-b border-border">
          <div className="font-bold text-[15px]">Price</div>
          <div className="flex flex-col gap-2.5 mt-3.5">
            <label className="flex items-center justify-between gap-2 text-sm text-body">
              Min price
              <span className="flex items-center gap-1 text-faint">
                $
                <input
                  type="number"
                  min={0}
                  max={PRICE_MAX}
                  step={PRICE_STEP}
                  value={minPrice}
                  onChange={(e) => setMinPrice(Math.min(Math.max(Number(e.target.value), 0), maxPrice - PRICE_STEP))}
                  aria-label="Minimum price"
                  className="w-16 h-10 box-border rounded-lg border border-border-strong px-2 text-sm text-ink outline-none focus-visible:border-faint"
                />
              </span>
            </label>
            <label className="flex items-center justify-between gap-2 text-sm text-body">
              Max price
              <span className="flex items-center gap-1 text-faint">
                $
                <input
                  type="number"
                  min={0}
                  max={PRICE_MAX}
                  step={PRICE_STEP}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Math.max(Math.min(Number(e.target.value), PRICE_MAX), minPrice + PRICE_STEP))}
                  aria-label="Maximum price"
                  className="w-16 h-10 box-border rounded-lg border border-border-strong px-2 text-sm text-ink outline-none focus-visible:border-faint"
                />
              </span>
            </label>
          </div>
        </div>

        {/* Clear filters — sized and styled to match the sidebar's own
            controls (chip/input sizing) rather than a standalone CTA. */}
        {hasFilters && (
          <Button
            variant="outline-light"
            size="sm"
            onClick={clearFilters}
            className="self-start bg-white text-subtle"
          >
            Clear filters
          </Button>
        )}

        {/* Newsletter — TODO(data): no subscribe endpoint exists yet, so this
            is a static promotional card, not a working form. */}
        <div className="mt-3.5 rounded-[20px] overflow-hidden bg-butter p-[18px]">
          <div className="font-bold text-base">New courses every month</div>
          <p className="text-[13px] text-muted mt-1 leading-relaxed">
            Get notified the moment new courses launch.
          </p>
        </div>
        </div>
      </aside>

      {/* ── Results ── */}
      <div className="w-full min-w-0 lg:flex-[1_1_560px]">
        <div className="flex justify-between items-center gap-3 flex-wrap mb-5">
          <div className="text-xl font-bold">{resultsText()}</div>
          <div className="flex gap-2.5">
            <Select
              value={sort}
              onValueChange={(v) => setSort((v as SortOption) ?? 'popular')}
              items={SORTS}
            >
              <SelectTrigger aria-label="Sort courses" className="h-10 min-w-[170px] bg-white border-border-strong text-sm rounded-[10px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <h2 className="sr-only">Courses</h2>

        {/* Grid / state */}
        {error ? (
          <ErrorMessage message={error} onRetry={() => window.location.reload()} className="rounded-2xl border border-border bg-white" />
        ) : isLoading ? (
          <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-white rounded-card border border-border overflow-hidden p-2.5">
                <Skeleton className="w-full rounded-2xl" style={{ aspectRatio: '16/9' }} />
                <div className="p-2 pt-4 space-y-2.5">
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
        ) : courses.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No courses found"
            description="Try adjusting your filters or search terms."
            action={
              hasFilters
                ? { label: 'Clear filters', onClick: clearFilters }
                : undefined
            }
            className="bg-white rounded-2xl border border-border"
          />
        ) : (
          <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
            {courses.map((course) => (
              <CourseCard key={course.id} {...course} />
            ))}
          </div>
        )}

        {/* Pagination */}
        {!isLoading && !error && totalPages > 1 && (
          <div className="flex gap-2 justify-center mt-9">
            {pageNumbers.map((p, i) => (
              <span key={p} className="flex items-center gap-2">
                {i > 0 && pageNumbers[i - 1] !== p - 1 && (
                  <span className="text-faint text-sm px-1">…</span>
                )}
                <button
                  onClick={() => setPage(p)}
                  className={`size-10 rounded-xl font-bold transition-colors ${
                    p === page
                      ? 'bg-ink text-white'
                      : 'border border-border-strong hover:bg-off'
                  }`}
                >
                  {p}
                </button>
              </span>
            ))}
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              aria-label="Next page"
              className="size-10 rounded-xl border border-border-strong hover:bg-off disabled:opacity-40 disabled:cursor-not-allowed transition-colors grid place-items-center"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
