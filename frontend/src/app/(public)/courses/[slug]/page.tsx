// Server Component — SSR for SEO
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Image from 'next/image';
import {
  BookOpen, Users, Clock, BarChart3,
  CheckCircle2, Lock, PlayCircle,
} from 'lucide-react';
import { getImageUrl } from '@/lib/utils';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import EnrollButton from '@/components/course/EnrollButton';

interface Lesson {
  id: string;
  title: string;
  description: string | null;
  order: number;
  quiz: { id: string; title: string } | null;
}

interface Course {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  description: string;
  category: string;
  type: 'FREE' | 'PAID';
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  price: number | null;
  duration: string | null;
  instructor: string | null;
  thumbnail: string | null;
  learningOutcomes: string[];
  _count: { enrollments: number };
  lessons: Lesson[];
}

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

const LEVEL_COLORS: Record<Course['level'], string> = {
  BEGINNER: 'bg-green-50 text-green-700',
  INTERMEDIATE: 'bg-amber-100 text-amber-700',
  ADVANCED: 'bg-rose-100 text-rose-700',
};

export default async function CourseDetailPage(
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const course = await getCourse(slug);

  if (!course) notFound();

  const thumbnailUrl = getImageUrl(course.thumbnail);
  const quizCount = course.lessons.filter((l) => l.quiz).length;

  return (
    <div className="min-h-screen bg-[#F8FAFC]">

      {/* ── Dark hero ── */}
      <div className="bg-[#0D0F1F]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12">
          {/* Breadcrumb */}
          <nav className="flex items-center gap-2 text-xs text-slate-400 mb-6 flex-wrap">
            <a href="/catalog" className="hover:text-slate-200 transition-colors">Courses</a>
            <span>/</span>
            <span className="text-slate-300">{course.category}</span>
            <span>/</span>
            <span className="text-slate-400 truncate max-w-[200px]">{course.title}</span>
          </nav>

          <div className="grid lg:grid-cols-[1fr_340px] gap-8 items-start">
            {/* Left — course header */}
            <div>
              {/* Category + level */}
              <div className="flex items-center gap-2.5 mb-4">
                <span className="text-xs font-semibold uppercase tracking-widest text-[#3B82F6]">
                  {course.category}
                </span>
                <span className="text-slate-700">·</span>
                <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${LEVEL_COLORS[course.level]}`}>
                  {LEVEL_LABELS[course.level]}
                </span>
              </div>

              {/* Title */}
              <h1 className="text-3xl sm:text-4xl font-bold text-white leading-tight mb-4">
                {course.title}
              </h1>

              {/* Short description */}
              <p className="text-base text-slate-300 leading-relaxed mb-6 max-w-2xl">
                {course.shortDescription}
              </p>

              {/* Meta row */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-400">
                {course.instructor && (
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="h-4 w-4 text-slate-500 shrink-0" />
                    {course.instructor}
                  </span>
                )}
                {course.duration && (
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-slate-500 shrink-0" />
                    {course.duration}
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-slate-500 shrink-0" />
                  {course._count.enrollments.toLocaleString()} enrolled
                </span>
                <span className="flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4 text-slate-500 shrink-0" />
                  {course.lessons.length} {course.lessons.length === 1 ? 'lesson' : 'lessons'}
                </span>
              </div>
            </div>

            {/* Right spacer — sidebar appears below on desktop via grid */}
            <div className="hidden lg:block" />
          </div>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid lg:grid-cols-[1fr_340px] gap-8 items-start">

          {/* ── Left column — tabs ── */}
          <div>
            <Tabs defaultValue="overview">
              <div className="border-b border-[#E2E8F0] mb-8">
                <TabsList variant="line">
                  <TabsTrigger value="overview">Overview</TabsTrigger>
                  <TabsTrigger value="curriculum">Curriculum</TabsTrigger>
                </TabsList>
              </div>

              {/* Overview */}
              <TabsContent value="overview">
                <div className="space-y-10">
                  {course.description && (
                    <div>
                      <h2 className="text-lg font-semibold text-[#0D0F1F] mb-4">About this course</h2>
                      <div className="text-slate-600 leading-relaxed space-y-3 text-base">
                        {course.description.split('\n').filter(Boolean).map((para, i) => (
                          <p key={i}>{para}</p>
                        ))}
                      </div>
                    </div>
                  )}

                  {course.learningOutcomes && course.learningOutcomes.length > 0 && (
                    <div>
                      <h2 className="text-lg font-semibold text-[#0D0F1F] mb-5">What you will learn</h2>
                      <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-3">
                        {course.learningOutcomes.map((outcome, i) => (
                          <li key={i} className="flex items-start gap-2.5 text-base text-slate-600">
                            <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 shrink-0" />
                            <span>{outcome}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!course.description && (!course.learningOutcomes || course.learningOutcomes.length === 0) && (
                    <p className="text-slate-400 text-sm">No overview available yet.</p>
                  )}
                </div>
              </TabsContent>

              {/* Curriculum */}
              <TabsContent value="curriculum">
                <div>
                  <h2 className="text-lg font-semibold text-[#0D0F1F] mb-5">
                    {course.lessons.length} {course.lessons.length === 1 ? 'lesson' : 'lessons'}
                  </h2>
                  {course.lessons.length === 0 ? (
                    <p className="text-sm text-slate-400">No lessons added yet.</p>
                  ) : (
                    <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
                      {course.lessons.map((lesson, idx) => (
                        <div key={lesson.id} className="flex items-center gap-3 px-4 py-3.5">
                          <span className="w-6 h-6 flex items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-500 shrink-0">
                            {idx + 1}
                          </span>
                          <PlayCircle className="h-4 w-4 text-slate-300 shrink-0" />
                          <span className="flex-1 text-base text-slate-600 min-w-0 truncate">
                            {lesson.title}
                          </span>
                          {lesson.quiz && (
                            <span className="text-xs font-medium text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded-full shrink-0">
                              Quiz
                            </span>
                          )}
                          <Lock className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </div>

          {/* ── Right column — sticky sidebar ── */}
          <div className="lg:sticky lg:top-6 z-10">
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">

              {/* Thumbnail */}
              {thumbnailUrl ? (
                <div className="relative w-full aspect-video">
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

              {/* Card body */}
              <div className="p-5 space-y-4">
                {/* Price */}
                <div>
                  {course.type === 'FREE' ? (
                    <span className="text-2xl font-bold text-green-600">Free</span>
                  ) : (
                    <span className="text-2xl font-bold text-[#0D0F1F]">
                      ${course.price != null ? course.price.toFixed(2) : '--'}
                    </span>
                  )}
                </div>

                {/* Enroll CTA */}
                <EnrollButton
                  courseId={course.id}
                  courseSlug={course.slug}
                  courseType={course.type}
                  price={course.price}
                />

                {/* Course includes */}
                <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    This course includes
                  </p>
                  <ul className="space-y-2">
                    <li className="flex items-center gap-2.5 text-sm text-slate-600">
                      <PlayCircle className="h-4 w-4 text-slate-400 shrink-0" />
                      {course.lessons.length} video {course.lessons.length === 1 ? 'lesson' : 'lessons'}
                    </li>
                    {quizCount > 0 && (
                      <li className="flex items-center gap-2.5 text-sm text-slate-600">
                        <BarChart3 className="h-4 w-4 text-slate-400 shrink-0" />
                        {quizCount} {quizCount === 1 ? 'quiz' : 'quizzes'}
                      </li>
                    )}
                    {course.duration && (
                      <li className="flex items-center gap-2.5 text-sm text-slate-600">
                        <Clock className="h-4 w-4 text-slate-400 shrink-0" />
                        {course.duration} of content
                      </li>
                    )}
                    <li className="flex items-center gap-2.5 text-sm text-slate-600">
                      <CheckCircle2 className="h-4 w-4 text-slate-400 shrink-0" />
                      Certificate of completion
                    </li>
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
