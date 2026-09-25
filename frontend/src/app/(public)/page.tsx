import Link from 'next/link';
import HeroVisual from './HeroVisualLazy';
import StatsStrip from './StatsStrip';
import FeaturedCourses from './FeaturedCourses';
import type { CourseCardProps } from '@/components/course/CourseCard';

// ─── Server-side featured courses fetch ────────────────────────────────────────

async function getFeaturedCourses(): Promise<CourseCardProps[]> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  try {
    const res = await fetch(`${apiUrl}/api/courses?limit=3`, {
      next: { revalidate: 300 }, // cache 5 minutes
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.courses || [];
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const featuredCourses = await getFeaturedCourses();

  return (
    <main>
      {/* Band 1 — Hero */}
      <section
        className="min-h-[85vh] flex items-center relative overflow-hidden bg-surface-1"
        style={{
          backgroundImage: 'radial-gradient(circle, rgba(13,15,31,0.045) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-10 w-full py-20 lg:py-28">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">

            {/* Left: editorial text column */}
            <div className="space-y-8">
              {/* Headline — two lines, second in brand blue */}
              <div>
                <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-brand-navy leading-[1.05]">
                  Learn new skills,
                </h1>
                <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-brand-blue leading-[1.05]">
                  advance your career.
                </h1>
              </div>

              {/* Subheadline */}
              <p className="text-lg text-slate-500 max-w-[420px] leading-relaxed">
                Expert-led courses built for real-world results.
                Learn at your own pace, on any device, at any skill level.
              </p>

              {/* CTA */}
              <div>
                <Link
                  href="/catalog"
                  className="inline-flex items-center justify-center bg-brand-blue text-white font-semibold px-8 py-3.5 rounded-lg hover:bg-brand-blue-vivid transition-colors duration-150 text-base"
                >
                  Browse courses
                </Link>
              </div>
            </div>

            {/* Right: animated geometric visual */}
            <div className="hidden lg:flex justify-center">
              <HeroVisual />
            </div>

          </div>
        </div>
      </section>

      {/* Band 2 — Stats strip */}
      <StatsStrip />

      {/* Band 3 — Featured courses */}
      <FeaturedCourses courses={featuredCourses} />
    </main>
  );
}
