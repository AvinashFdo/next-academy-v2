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

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;

  return (
    <main className="min-h-screen bg-[#F8FAFC]">

      {/* Navy header band */}
      <section className="bg-[#0D0F1F]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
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

      {/* Interactive catalog (client component) */}
      <CatalogClient initialParams={params} />

    </main>
  );
}
