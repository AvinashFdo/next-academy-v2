// Server Component — SSR for SEO
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { BookOpen, Check } from 'lucide-react';
import { getImageUrl, formatPrice } from '@/lib/utils';
import Avatar from '@/components/common/Avatar';
import EnrollButton from '@/components/course/EnrollButton';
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
  user: { id: string; name: string; profileImage: string | null };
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

  const thumbnailUrl = getImageUrl(course.thumbnail);
  const hasDiscount = !!(course.compareAtPrice && course.compareAtPrice > course.price);
  const categoryColor = course.categoryDetail?.color ?? '#DCEAFB';
  const fallbackIncludes = [
    `${course.totals.lessons} lesson${course.totals.lessons !== 1 ? 's' : ''}`,
    `${course.duration} of content`,
    ...(course.instructorDetail ? [`Taught by ${course.instructor}`] : []),
    `${LEVEL_LABELS[course.level]} level`,
    'Certificate of completion',
  ];
  const includes = course.courseIncludes.length > 0 ? course.courseIncludes : fallbackIncludes;

  return (
    <main className="bg-white">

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
        <div className="max-w-[1240px] mx-auto px-7 pt-9 pb-[180px] relative z-[1]">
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
            <h1 className="mt-4 text-[clamp(36px,4.4vw,56px)] leading-[1.06] tracking-[-0.03em] font-extrabold">
              {course.title}
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-body">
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

      <section className="relative z-10 max-w-[1240px] mx-auto px-7 pb-[100px] -mt-[120px] flex flex-col lg:flex-row-reverse gap-8 items-start flex-wrap">

        {/* Price card — sticky on desktop only (lg+); on mobile it's a
            normal block that sits above the tab content and scrolls with
            the page. `items-start` on the flex parent (not the default
            `stretch`) and no `overflow` on any ancestor are both required
            for `position: sticky` to take effect on a flex child. */}
        <aside className="flex-[0_1_360px] min-w-[300px] w-full lg:sticky lg:top-[84px] lg:self-start z-[5] bg-white rounded-[24px] shadow-[0_30px_60px_-30px_rgba(20,35,70,.4)] border border-border overflow-hidden">
          <div className="relative h-[210px] bg-tint-strong">
            {thumbnailUrl ? (
              <Image src={thumbnailUrl} alt={course.title} fill className="object-cover" priority sizes="360px" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <BookOpen className="h-10 w-10 text-accent-soft" />
              </div>
            )}
          </div>
          <div className="px-[22px] pt-5 pb-6">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              {course.type === 'FREE' ? (
                <span className="text-[38px] font-extrabold tracking-[-0.02em] text-ink">Free</span>
              ) : (
                <>
                  <span className="text-[38px] font-extrabold tracking-[-0.02em] text-ink">{formatPrice(course.price)}</span>
                  {hasDiscount && (
                    <span className="text-base text-faint line-through">{formatPrice(course.compareAtPrice!)}</span>
                  )}
                </>
              )}
            </div>

            <EnrollButton
              courseId={course.id}
              courseSlug={course.slug}
              courseType={course.type}
              price={course.price}
              title={course.title}
              category={course.category}
              thumbnail={course.thumbnail}
              rating={course.ratingAvg}
              lessonsCount={course.totals.lessons}
            />

            <p className="text-xs text-faint text-center mt-3">
              {course.type === 'FREE' ? 'No payment required' : 'One-time payment, lifetime access'}
            </p>

            <div className="border-t border-border my-5" />

            <div>
              <h4 className="text-[15px] font-bold text-ink mb-3">This course includes</h4>
              <ul className="flex flex-col gap-2.5">
                {includes.map((item, i) => (
                  <li key={i} className="flex items-center gap-2.5 text-sm text-body">
                    <Check className="h-4 w-4 text-success shrink-0" strokeWidth={3} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <div className="flex-[1_1_400px] min-w-0">

          {/* Stats strip — plain text, no icons, matching the mockup exactly */}
          <div className="bg-white rounded-[20px] shadow-[0_20px_50px_-30px_rgba(20,35,70,.35)] grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            <div className="px-[22px] py-5 border-r border-border">
              <div className="text-[22px] font-extrabold">{course.totals.lessons} lesson{course.totals.lessons !== 1 ? 's' : ''}</div>
              <div className="text-[13px] text-subtle mt-0.5">Video + exercises</div>
            </div>
            <div className="px-[22px] py-5 border-r border-border">
              <div className="text-[22px] font-extrabold">{course.duration}</div>
              <div className="text-[13px] text-subtle mt-0.5">At ~3 hrs per week</div>
            </div>
            <div className="px-[22px] py-5">
              <div className="text-[22px] font-extrabold">Certificate</div>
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
