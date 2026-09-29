import HeroSection from './HeroSection';
import FeaturedCourses from './FeaturedCourses';
import HowItWorks from './HowItWorks';
import Reviews from './Reviews';
import FinalCTA from './FinalCTA';
import type { CourseCardProps } from '@/components/course/CourseCard';

// ─── Server-side data fetches ──────────────────────────────────────────────────

async function getFeaturedCourses(): Promise<CourseCardProps[]> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  try {
    const res = await fetch(`${apiUrl}/api/courses?featured=true&limit=9`, {
      next: { revalidate: 300 }, // cache 5 minutes
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.courses || [];
  } catch {
    return [];
  }
}

async function getCategoryNames(): Promise<string[]> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  try {
    const res = await fetch(`${apiUrl}/api/categories`, { next: { revalidate: 300 } });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.categories || []).map((c: { name: string }) => c.name);
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const [featuredCourses, categoryNames] = await Promise.all([
    getFeaturedCourses(),
    getCategoryNames(),
  ]);

  return (
    <main>
      <HeroSection skillPills={categoryNames} />
      <FeaturedCourses courses={featuredCourses} />
      <HowItWorks />
      <Reviews />
      <FinalCTA />
    </main>
  );
}
