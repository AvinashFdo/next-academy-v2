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

      {/* Marketing-style page header */}
      <section className="bg-white border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.15em] mb-3">
            Course catalog
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold text-[#0D0F1F] tracking-tight mb-3">
            Find your next course
          </h1>
          <p className="text-lg text-slate-500 max-w-xl">
            Browse our full catalog and start learning today
          </p>
        </div>
      </section>

      {/* Interactive catalog (client component) */}
      <CatalogClient initialParams={params} />

    </main>
  );
}
