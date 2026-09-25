import type { Metadata } from 'next';
import CatalogClient from './CatalogClient';

// ─── Metadata ─────────────────────────────────────────────────────────────────

export const metadata: Metadata = {
  title: 'Browse Courses',
  description:
    'Explore our full course catalog. Find courses in technology, business, and creative skills to advance your career.',
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface SearchParams {
  search?: string;
  category?: string;
  level?: string;
  type?: string;
  page?: string;
}

// ─── Server-side initial data fetch ────────────────────────────────────────────

async function getInitialData(searchParams: SearchParams) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

  const params = new URLSearchParams();
  if (searchParams.search) params.set('search', searchParams.search);
  if (searchParams.category) params.set('category', searchParams.category);
  if (searchParams.level) params.set('level', searchParams.level);
  if (searchParams.type) params.set('type', searchParams.type);
  if (searchParams.page) params.set('page', searchParams.page);

  const [coursesRes, categoriesRes] = await Promise.all([
    fetch(`${apiUrl}/api/courses?${params.toString()}`, {
      next: { revalidate: 60 },
    }),
    fetch(`${apiUrl}/api/courses/categories`, {
      next: { revalidate: 300 },
    }),
  ]);

  const [coursesData, categoriesData] = await Promise.all([
    coursesRes.ok
      ? coursesRes.json()
      : { courses: [], total: 0, totalPages: 0, page: 1, limit: 12 },
    categoriesRes.ok ? categoriesRes.json() : { categories: [] },
  ]);

  return {
    initialCourses: coursesData.courses || [],
    initialTotal: coursesData.total || 0,
    initialTotalPages: coursesData.totalPages || 0,
    initialPage: coursesData.page || 1,
    initialLimit: coursesData.limit || 12,
    initialCategories: categoriesData.categories || [],
  };
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const initialData = await getInitialData(params);

  return (
    <main className="min-h-screen bg-[#F8FAFC]">

      {/* Navy header band */}
      <section className="bg-[#0D0F1F]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-10 py-16">
          <p className="text-xs font-semibold text-[#2563EB] uppercase tracking-widest mb-3">
            Course catalog
          </p>
          <h1 className="text-4xl font-bold text-white tracking-tight">
            Find your next course
          </h1>
          <p className="text-base text-slate-400 mt-2">
            Browse our full catalog and start learning today
          </p>
        </div>
      </section>

      {/* Interactive catalog (client component) — seeded with server-fetched data */}
      <CatalogClient
        initialParams={params}
        initialCourses={initialData.initialCourses}
        initialTotal={initialData.initialTotal}
        initialTotalPages={initialData.initialTotalPages}
        initialPage={initialData.initialPage}
        initialLimit={initialData.initialLimit}
        initialCategories={initialData.initialCategories}
      />

    </main>
  );
}
