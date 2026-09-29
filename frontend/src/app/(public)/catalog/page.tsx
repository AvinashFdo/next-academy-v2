import type { Metadata } from 'next';
import CatalogHero from './CatalogHero';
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
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  page?: string;
}

interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  children: { id: string; name: string; slug: string }[];
  _count: { courses: number };
}

// ─── Server-side initial data fetch ────────────────────────────────────────────

async function getInitialData(searchParams: SearchParams) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

  const params = new URLSearchParams();
  if (searchParams.search) params.set('search', searchParams.search);
  if (searchParams.category) params.set('category', searchParams.category);
  if (searchParams.level) params.set('level', searchParams.level);
  if (searchParams.type) params.set('type', searchParams.type);
  if (searchParams.minPrice) params.set('minPrice', searchParams.minPrice);
  if (searchParams.maxPrice) params.set('maxPrice', searchParams.maxPrice);
  if (searchParams.sort) params.set('sort', searchParams.sort);
  if (searchParams.page) params.set('page', searchParams.page);

  const [coursesRes, categoriesRes] = await Promise.all([
    fetch(`${apiUrl}/api/courses?${params.toString()}`, {
      next: { revalidate: 60 },
    }),
    fetch(`${apiUrl}/api/categories`, {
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
    initialCategories: (categoriesData.categories || []) as CategoryNode[],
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
    <main className="min-h-screen bg-white">

      <CatalogHero
        totalCourses={initialData.initialTotal}
        totalCategories={initialData.initialCategories.length}
      />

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
