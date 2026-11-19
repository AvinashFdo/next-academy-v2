// Server Component — SSR for SEO
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getImageUrl } from '@/lib/utils';
import Avatar from '@/components/common/Avatar';
import CourseEnrolPanel from '@/components/course/CourseEnrolPanel';
import CourseDetailTabs from './CourseDetailTabs';

// ─── Types — shaped to match course.service.ts's getCourseBySlug() exactly ────

export interface CourseLesson {
  id: string;
  title: string;
  description: string | null;
  order: number;
  durationMinutes: number | null;
  moduleId: string;
  quiz: { id: string; title: string } | null;
}

export interface CourseModule {
  id: string;
  title: string;
  order: number;
  lessons: CourseLesson[];
}

export interface CourseReview {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  /** The reviewer. The name is already first name plus last initial. */
  user: { name: string; profileImage: string | null };
  userId: string;
}

export interface ReviewBreakdownBar {
  n: number;
  count: number;
  percent: number;
}

export interface CourseDetail {
  id: string;
  title: string;
  slug: string;
  description: string;
  shortDescription: string;
  type: 'FREE' | 'PAID';
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  price: number;
  compareAtPrice: number | null;
  duration: string;
  thumbnail: string | null;
  learningOutcomes: string[];
  highlights: string[];
  whoIsItFor: string[];
  entryRequirements: string[];
  courseIncludes: string[];
  faqs: { question: string; answer: string }[];
  category: string;
  categoryDetail: { id: string; name: string; slug: string; color: string } | null;
  instructor: string;
  instructorDetail: { id: string; name: string; title: string | null; bio: string | null; photo: string | null } | null;
  modules: CourseModule[];
  totals: { modules: number; lessons: number; minutes: number };
  ratingAvg: number;
  ratingCount: number;
  hasQuiz: boolean;
  hasInteractiveContent: boolean;
  hasDownloadableResources: boolean;
  _count: { enrollments: number };
}

async function getCourse(slug: string): Promise<CourseDetail | null> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  const res = await fetch(`${apiUrl}/api/courses/slug/${slug}`, {
    next: { revalidate: 60 },
  });

  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Server error: ${res.status}`);

  const data = await res.json();
  return (data.course ?? null) as CourseDetail | null;
}

async function getReviews(courseId: string): Promise<{ reviews: CourseReview[]; total: number; totalPages: number }> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  const res = await fetch(`${apiUrl}/api/courses/${courseId}/reviews?limit=6&sort=recent`, {
    next: { revalidate: 60 },
  });
  if (!res.ok) return { reviews: [], total: 0, totalPages: 0 };
  const data = await res.json();
  return { reviews: data.reviews ?? [], total: data.total ?? 0, totalPages: data.totalPages ?? 0 };
}

async function getReviewBreakdown(courseId: string): Promise<ReviewBreakdownBar[]> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  const res = await fetch(`${apiUrl}/api/courses/${courseId}/reviews/breakdown`, {
    next: { revalidate: 60 },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return data.breakdown ?? [];
}

export async function generateMetadata(
  { params }: { params: Promise<{ slug: string }> }
): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourse(slug);
  if (!course) return { title: 'Course not found' };
  const thumbUrl = getImageUrl(course.thumbnail);
  return {
    title: course.title,
    description: course.shortDescription,
    openGraph: {
      title: course.title,
      description: course.shortDescription,
      images: thumbUrl ? [thumbUrl] : [],
    },
  };
}

const LEVEL_LABELS: Record<CourseDetail['level'], string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

export default async function CourseDetailPage(
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const course = await getCourse(slug);

  if (course === null) notFound();

  const [{ reviews, total: reviewTotal, totalPages: reviewTotalPages }, reviewBreakdown] = await Promise.all([
    getReviews(course.id),
    getReviewBreakdown(course.id),
  ]);

  const categoryColor = course.categoryDetail?.color ?? 'var(--color-tint-strong)';
  const fallbackIncludes = [
    `${course.totals.lessons} lesson${course.totals.lessons !== 1 ? 's' : ''}`,
    `${course.duration} of content`,
    ...(course.instructorDetail ? [`Taught by ${course.instructor}`] : []),
    `${LEVEL_LABELS[course.level]} level`,
    'Certificate of completion',
  ];
  const includes = course.courseIncludes.length > 0 ? course.courseIncludes : fallbackIncludes;

  return (
    <main className="bg-white pb-24 md:pb-0">

      {/* Category-tinted light hero — replaces the old dark navy band.
          The gradient/clip-path/circle live on an isolated absolute
          background layer (z-0) so the hero's own overflow/clip-path never
          affects the stacking of the overlapping stats-strip section below
          (z-10) — matching the "content wrapper paints above the header"
          rule from phase-4-public.md. */}
      <section className="relative text-ink">
        <div
          className="absolute inset-0 z-0 overflow-hidden pointer-events-none"
          style={{
            background: `linear-gradient(180deg, ${categoryColor} 0%, ${categoryColor} 70%, color-mix(in srgb, ${categoryColor} 45%, white) 88%, #FFFFFF 100%)`,
            clipPath: 'polygon(0 0, 100% 0, 100% 80%, 0 100%)',
          }}
        >
          <div
            className="absolute -top-28 -right-28 w-[440px] h-[440px] rounded-full opacity-50"
            style={{ background: categoryColor }}
          />
        </div>
        <div className="content-wrap pt-7 sm:pt-9 pb-[150px] sm:pb-[180px] relative z-[1]">
          <div className="max-w-[760px]">
            <p className="text-[13px] text-subtle">
              <Link href="/" className="text-ink font-semibold hover:text-accent transition-colors">Home</Link>
              {' / '}
              <Link href="/catalog" className="text-ink font-semibold hover:text-accent transition-colors">Courses</Link>
              {' / '}
              {course.category}
            </p>
            <div className="flex gap-2 mt-7 flex-wrap">
              <span className="bg-accent text-white rounded-full px-3 py-1.5 text-xs font-extrabold tracking-[.06em] uppercase">
                {course.category}
              </span>
              <span className="bg-white border border-border rounded-full px-3 py-1.5 text-xs font-bold text-ink">
                {LEVEL_LABELS[course.level]}
              </span>
            </div>
            <h1 className="mt-4 text-[clamp(30px,4.4vw,56px)] leading-[1.06] tracking-[-0.03em] font-extrabold">
              {course.title}
            </h1>
            <p className="mt-4 text-base sm:text-lg leading-relaxed text-body">
              {course.shortDescription}
            </p>
            <div className="flex gap-5 items-center mt-5 flex-wrap text-[15px]">
              {course.ratingCount > 0 && (
                <span className="bg-white rounded-full px-4 py-2 shadow-[0_10px_24px_-14px_rgba(20,35,70,.35)]">
                  <b>{course.ratingAvg.toFixed(1)}</b>{' '}
                  <span className="text-star">★★★★★</span>{' '}
                  <span className="text-subtle">({course.ratingCount} review{course.ratingCount !== 1 ? 's' : ''})</span>
                </span>
              )}
              {course.instructorDetail && (
                <span className="flex items-center gap-2">
                  <Avatar name={course.instructorDetail.name} profileImage={course.instructorDetail.photo} size="sm" />
                  by <b>{course.instructorDetail.name}</b>
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="relative z-10 content-wrap pb-[72px] sm:pb-[100px] -mt-[100px] sm:-mt-[120px] flex flex-col lg:flex-row-reverse gap-8 items-start lg:flex-wrap">

        {/* Enrol card (md+) and sticky mobile bottom bar — client-side, because the
            visitor's sign-in / enrolment state can't be known in this cacheable
            server render. */}
        <CourseEnrolPanel
          course={{
            id: course.id,
            slug: course.slug,
            title: course.title,
            type: course.type,
            price: course.price,
            compareAtPrice: course.compareAtPrice,
            category: course.category,
            thumbnail: course.thumbnail,
            ratingAvg: course.ratingAvg,
            lessons: course.modules.flatMap((m) => m.lessons.map((l) => ({ id: l.id, title: l.title }))),
            includes,
          }}
        />

        {/* Main content */}
        <div className="w-full min-w-0 lg:flex-[1_1_400px]">

          {/* Stats strip — plain text, no icons, matching the mockup exactly */}
          <div className="bg-white rounded-[20px] shadow-[0_20px_50px_-30px_rgba(20,35,70,.35)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
            <div className="px-5 sm:px-[22px] py-4 sm:py-5">
              <div className="text-xl sm:text-[22px] font-extrabold">{course.totals.lessons} lesson{course.totals.lessons !== 1 ? 's' : ''}</div>
              <div className="text-[13px] text-subtle mt-0.5">Video + exercises</div>
            </div>
            <div className="px-5 sm:px-[22px] py-4 sm:py-5">
              <div className="text-xl sm:text-[22px] font-extrabold">{course.duration}</div>
              <div className="text-[13px] text-subtle mt-0.5">Start anytime, learn your way</div>
            </div>
            <div className="px-5 sm:px-[22px] py-4 sm:py-5">
              <div className="text-xl sm:text-[22px] font-extrabold">Certificate</div>
              <div className="text-[13px] text-subtle mt-0.5">Shareable on LinkedIn</div>
            </div>
          </div>

          <CourseDetailTabs
            course={course}
            reviews={reviews}
            reviewTotal={reviewTotal}
            reviewTotalPages={reviewTotalPages}
            reviewBreakdown={reviewBreakdown}
          />
        </div>
      </section>
    </main>
  );
}
