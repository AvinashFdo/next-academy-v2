// Server Component — SSR for SEO
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { User, Users, Clock, BookOpen, CheckCircle } from 'lucide-react';
import { getImageUrl } from '@/lib/utils';
import type { Course } from '@/types';
import EnrollButton from '@/components/course/EnrollButton';
import CourseDetailTabs from './CourseDetailTabs';

async function getCourse(slug: string): Promise<Course | null> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  const res = await fetch(`${apiUrl}/api/courses/slug/${slug}`, {
    next: { revalidate: 60 },
  });

  if (res.status === 404) return null; // Course not found
  if (!res.ok) throw new Error(`Server error: ${res.status}`);

  const data = await res.json();
  return (data.course ?? null) as Course | null;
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

const LEVEL_LABELS: Record<Course['level'], string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

const LEVEL_BADGE_CLASSES: Record<Course['level'], string> = {
  BEGINNER: 'bg-green-500/20 text-green-400 border border-green-500/30',
  INTERMEDIATE: 'bg-amber-500/20 text-amber-400 border border-amber-500/30',
  ADVANCED: 'bg-red-500/20 text-red-400 border border-red-500/30',
};

export default async function CourseDetailPage(
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const course = await getCourse(slug);

  if (course === null) notFound();

  const thumbnailUrl = getImageUrl(course.thumbnail);

  return (
    <div className="min-h-screen bg-[#F8FAFC]">

      {/* Navy hero band */}
      <div className="bg-[#0D0F1F]">
        {/* Breadcrumb */}
        <div className="max-w-7xl mx-auto px-6 pt-6">
          <nav className="flex items-center gap-2 text-xs text-slate-400">
            <Link href="/catalog" className="hover:text-white transition-colors">Courses</Link>
            <span>/</span>
            <span className="text-slate-500">{course.category}</span>
            <span>/</span>
            <span className="text-slate-300 truncate max-w-xs">{course.title}</span>
          </nav>
        </div>

        {/* Main hero content */}
        <div className="max-w-7xl mx-auto px-6 py-10">
          <div className="max-w-3xl">
            {/* Category + Level badges */}
            <div className="flex items-center gap-3 mb-4">
              <span className="text-[#2563EB] text-xs font-semibold uppercase tracking-widest">
                {course.category}
              </span>
              <span className="text-slate-600">·</span>
              <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${LEVEL_BADGE_CLASSES[course.level]}`}>
                {LEVEL_LABELS[course.level]}
              </span>
            </div>

            {/* Title */}
            <h1 className="text-3xl lg:text-4xl font-bold text-white tracking-tight leading-tight mb-4">
              {course.title}
            </h1>

            {/* Short description */}
            <p className="text-slate-300 text-base leading-relaxed mb-6">
              {course.shortDescription}
            </p>

            {/* Stats row */}
            <div className="flex flex-wrap items-center gap-6 text-sm text-slate-400">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4" />
                <span>{course.instructor}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4" />
                <span>{course.duration}</span>
              </div>
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4" />
                <span>{course.lessons?.length || 0} lessons</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4" />
                <span>{course._count?.enrollments || 0} enrolled</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main content: tabs left, sidebar right */}
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col lg:flex-row gap-8 items-start">

          {/* Left: tabs (takes remaining space) */}
          <div className="flex-1 min-w-0 w-full">
            <CourseDetailTabs course={course} />
          </div>

          {/* Right: sticky sidebar */}
          <div className="w-full lg:w-96 shrink-0 py-10">
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden lg:sticky lg:top-20">

              {/* Thumbnail */}
              {thumbnailUrl ? (
                <div className="relative aspect-video w-full">
                  <Image
                    src={thumbnailUrl}
                    alt={course.title}
                    fill
                    priority
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 400px"
                  />
                </div>
              ) : (
                <div className="w-full aspect-video bg-gradient-to-br from-[#0D0F1F] to-[#1e3a8a] flex items-center justify-center">
                  <BookOpen className="h-12 w-12 text-white/30" />
                </div>
              )}

              {/* Price and CTA */}
              <div className="p-6">
                {/* Price display */}
                <div className="mb-4">
                  {course.type === 'FREE' ? (
                    <span className="text-3xl font-bold text-green-600">Free</span>
                  ) : (
                    <span className="text-3xl font-bold text-[#0D0F1F]">${course.price}</span>
                  )}
                </div>

                {/* Enroll button */}
                <EnrollButton
                  courseId={course.id}
                  courseSlug={course.slug}
                  courseType={course.type}
                  price={course.price}
                />

                {/* Reassurance text */}
                <p className="text-xs text-slate-400 text-center mt-3">
                  {course.type === 'FREE'
                    ? 'No payment required'
                    : 'One-time payment, lifetime access'}
                </p>

                {/* Divider */}
                <div className="border-t border-[#E2E8F0] my-5" />

                {/* This course includes */}
                <div>
                  <h4 className="text-sm font-semibold text-[#0D0F1F] mb-3">
                    This course includes
                  </h4>
                  <ul className="space-y-2.5">
                    {(course.courseIncludes.length > 0
                      ? course.courseIncludes
                      : [
                          `${course.lessons?.length || 0} lessons`,
                          course.duration,
                          `${LEVEL_LABELS[course.level]} level`,
                          'Certificate of completion',
                        ]
                    ).map((item, i) => (
                      <li key={i} className="flex items-center gap-2.5 text-sm text-slate-600">
                        <CheckCircle className="h-4 w-4 text-green-500 shrink-0" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
