'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { BookOpen, CheckCircle2, Target, Award, Play, ArrowRight, Star } from 'lucide-react';
import ReviewModal from '@/components/reviews/ReviewModal';
import EmptyState from '@/components/common/EmptyState';
import RequireAuth from '@/components/auth/RequireAuth';
import ErrorMessage from '@/components/common/ErrorMessage';
import Navbar from '@/components/layout/Navbar';
import { useAuth } from '@/hooks/useAuth';
import { apiGet } from '@/lib/api';
import { getImageUrl, formatPrice, cn, formatDayMonth, formatWeekdayDate } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';

// ─── Types — shaped to match enrollment.service.ts's getLearnerDashboardStats() ──

interface EnrolledCourse {
  id: string;
  title: string;
  slug: string;
  thumbnail: string | null;
  duration: string | null;
  category: string;
  instructor: string;
  _count: { lessons: number };
}

interface EnrollmentWithCounts {
  id: string;
  courseId: string;
  hasReview: boolean;
  canReview: boolean;
  progress: number;
  completedAt: string | null;
  enrolledAt: string;
  course: EnrolledCourse;
  lessonNumber: number;
  totalLessons: number;
}

interface QuizAttempt {
  id: string;
  score: number;
  passed: boolean;
  submittedAt: string | null;
  quiz: {
    title: string;
    lesson: { title: string } | null;
    module: { title: string } | null;
  };
}

interface Resume {
  courseId: string;
  courseTitle: string;
  courseSlug: string;
  thumbnail: string | null;
  lessonId: string;
  lessonTitle: string;
  lessonNumber: number;
  totalLessons: number;
  progress: number;
  minutesLeft: number;
}

interface RecommendedCourse {
  id: string;
  title: string;
  slug: string;
  thumbnail: string | null;
  price: number;
  type: 'FREE' | 'PAID';
  ratingAvg: number;
  category: { name: string } | null;
}

interface DashboardStats {
  totalEnrolled: number;
  completedCourses: number;
  averageProgress: number;
  quizPassRate: number;
  certificateCount: number;
  enrollments: EnrollmentWithCounts[];
  recentQuizAttempts: QuizAttempt[];
  resume: Resume | null;
  recommended: RecommendedCourse[];
}

type CourseTab = 'in-progress' | 'completed' | 'all';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STAT_TINTS = ['bg-tint-strong', 'bg-mint', 'bg-lavender', 'bg-butter'];

// ─── Inner page (rendered inside RequireAuth) ─────────────────────────────────

function DashboardContent() {
  const router = useRouter();
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [courseTab, setCourseTab] = useState<CourseTab>('in-progress');

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await apiGet<DashboardStats>('/api/enrollments/me/stats');
        if (active) {
          setStats(res.data);
          setIsLoading(false);
        }
      } catch {
        if (active) {
          setError('Failed to load dashboard data');
          setIsLoading(false);
        }
      }
    };

    load();
    return () => { active = false; };
  }, [fetchKey]);

  const inProgressCount = stats?.enrollments.filter((e) => e.progress < 100).length ?? 0;
  const completedCount = stats?.completedCourses ?? 0;
  const allCount = stats?.totalEnrolled ?? 0;

  const visibleCourses = useMemo(() => {
    if (!stats) return [];
    if (courseTab === 'in-progress') return stats.enrollments.filter((e) => e.progress < 100);
    if (courseTab === 'completed') return stats.enrollments.filter((e) => e.progress >= 100);
    return stats.enrollments;
  }, [stats, courseTab]);

  const latestCertificate = useMemo(() => {
    if (!stats) return null;
    return stats.enrollments
      .filter((e) => e.progress >= 100)
      .sort((a, b) => new Date(b.completedAt ?? b.enrolledAt).getTime() - new Date(a.completedAt ?? a.enrolledAt).getTime())[0] ?? null;
  }, [stats]);

  // Most common category among enrollments, for the "Because you're
  // learning {category}" heading — falls back to a generic heading when
  // there's no enrollment history yet (recommended then lists featured courses).
  const topCategory = useMemo(() => {
    if (!stats || stats.enrollments.length === 0) return null;
    const counts = new Map<string, number>();
    for (const e of stats.enrollments) {
      if (!e.course.category) continue;
      counts.set(e.course.category, (counts.get(e.course.category) ?? 0) + 1);
    }
    let best: string | null = null;
    let bestCount = 0;
    for (const [name, count] of counts) {
      if (count > bestCount) { best = name; bestCount = count; }
    }
    return best;
  }, [stats]);

  if (error) {
    return (
      <>
        <Navbar />
        <div className="pt-16 flex items-center justify-center min-h-[calc(100vh-4rem)]">
          <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />
        </div>
      </>
    );
  }

  const hasEnrollments = !isLoading && (stats?.totalEnrolled ?? 0) > 0;

  return (
    <>
      <Navbar />
      <main className="pt-16 bg-white">

        {/* Hero band — white to tint gradient */}
        <section style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #EAF2FC 100%)' }}>
          <div className="content-wrap pt-8 sm:pt-10 pb-11">
            <div className="flex justify-between items-end gap-5 flex-wrap">
              <div>
                <div className="text-sm font-semibold text-subtle">{formatWeekdayDate(new Date())}</div>
                <h1 className="mt-1.5 text-[clamp(34px,4vw,48px)] leading-[1.05] tracking-[-0.035em] font-extrabold">
                  Welcome back, <span className="text-accent">{user?.name?.split(' ')[0] ?? 'there'}</span>
                </h1>
              </div>
              {hasEnrollments && (
                <div className="bg-white border border-border rounded-2xl px-4 py-3 flex items-center gap-3.5">
                  <span className="text-[13px] font-semibold text-subtle">Overall progress</span>
                  <span className="w-[120px] h-[7px] rounded-full bg-track overflow-hidden">
                    <span
                      className="block h-full bg-accent rounded-full transition-all"
                      style={{ width: `${stats?.averageProgress ?? 0}%` }}
                    />
                  </span>
                  <span className="font-extrabold">{stats?.averageProgress ?? 0}%</span>
                </div>
              )}
            </div>

            {isLoading ? (
              <div className="flex gap-4 flex-wrap mt-7">
                <div className="flex-[2_1_560px] h-[260px] rounded-frame bg-white animate-pulse" />
                <div className="flex-[1_1_300px] grid grid-cols-2 gap-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-[124px] rounded-3xl bg-white animate-pulse" />
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex gap-4 flex-wrap mt-7">
                {/* Resume card / no-resume fallback.
                    stats.resume is non-null both for an in-progress course
                    and for the most-recently-enrolled not-yet-started one
                    (backend fallback) — only the former should render as a
                    full resume card; the latter is "enrolled, not started". */}
                {stats?.resume && stats.resume.progress > 0 ? (
                  <ResumeCard resume={stats.resume} />
                ) : stats?.resume ? (
                  <div className="flex-[2_1_560px] bg-white rounded-frame shadow-[0_24px_50px_-34px_rgba(20,35,70,.35)] p-7 flex items-center justify-center text-center">
                    <div>
                      <p className="text-lg font-bold">Ready when you are</p>
                      <p className="text-sm text-body mt-1.5">Pick a course below to start your first lesson.</p>
                    </div>
                  </div>
                ) : hasEnrollments && stats!.completedCourses === stats!.totalEnrolled ? (
                  <div className="flex-[2_1_560px] bg-white rounded-frame shadow-[0_24px_50px_-34px_rgba(20,35,70,.35)] p-7 flex items-center justify-center text-center">
                    <div>
                      <p className="text-lg font-bold">You&apos;re all caught up</p>
                      <p className="text-sm text-body mt-1.5">Every course you&apos;ve started is complete. Nice work.</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex-[2_1_560px] bg-white rounded-frame shadow-[0_24px_50px_-34px_rgba(20,35,70,.35)] p-7 flex flex-col items-center justify-center text-center gap-3">
                    <span className="size-12 rounded-2xl bg-tint grid place-items-center">
                      <BookOpen className="h-5 w-5 text-accent" />
                    </span>
                    <div>
                      <p className="text-lg font-bold">You haven&apos;t enrolled in any courses yet</p>
                      <p className="text-sm text-body mt-1">Browse our catalogue to start learning.</p>
                    </div>
                    <Link
                      href="/catalog"
                      className={buttonVariants({ variant: 'primary', size: 'md' })}
                    >
                      Browse courses
                    </Link>
                  </div>
                )}

                {/* Stat cards */}
                <div className="flex-[1_1_300px] grid grid-cols-2 gap-4">
                  {[
                    { icon: BookOpen, value: stats?.totalEnrolled ?? 0, label: 'Enrolled' },
                    { icon: CheckCircle2, value: stats?.completedCourses ?? 0, label: 'Completed' },
                    { icon: Target, value: `${stats?.quizPassRate ?? 0}%`, label: 'Pass rate' },
                    { icon: Award, value: stats?.certificateCount ?? 0, label: 'Certificates' },
                  ].map((s, i) => (
                    <div key={s.label} className={`${STAT_TINTS[i]} rounded-3xl p-5 flex flex-col justify-between gap-4.5`}>
                      <span className="size-9 rounded-control bg-white grid place-items-center">
                        <s.icon className="h-4 w-4 text-ink" />
                      </span>
                      <div>
                        <div className="text-[32px] font-extrabold tracking-[-0.02em] leading-none">{s.value}</div>
                        <div className="text-[13px] font-semibold text-body mt-1.5">{s.label}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* My courses + Recent results / Certificates */}
        {hasEnrollments && (
          <section className="bg-white">
            <div className="content-wrap pt-10 sm:pt-12 pb-[60px] flex flex-col lg:flex-row gap-7 lg:flex-wrap items-start">
              <div className="w-full min-w-0 lg:flex-[1_1_600px]">
                <div className="flex justify-between items-center gap-3.5 flex-wrap">
                  <h2 className="text-[28px] tracking-[-0.025em] font-extrabold">My courses</h2>
                  <div className="flex gap-1.5 bg-header rounded-xl p-[3px] border border-border max-w-full overflow-x-auto">
                    {([
                      { key: 'in-progress', label: `In progress (${inProgressCount})` },
                      { key: 'completed', label: `Completed (${completedCount})` },
                      { key: 'all', label: `All (${allCount})` },
                    ] as { key: CourseTab; label: string }[]).map((t) => (
                      <button
                        key={t.key}
                        onClick={() => setCourseTab(t.key)}
                        className={`h-8 box-border inline-flex items-center text-[13px] font-bold px-3 rounded-control-sm whitespace-nowrap transition-colors ${
                          courseTab === t.key ? 'bg-ink text-white' : 'text-body hover:text-ink'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-[18px] mt-[22px]" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                  {visibleCourses.map((e) => (
                    <MyCourseCard
                      key={e.id}
                      enrollment={e}
                      onReviewed={() => setStats((prev) => prev && { ...prev, enrollments: prev.enrollments.map((x) => (x.id === e.id ? { ...x, hasReview: true, canReview: false } : x)) })}
                    />
                  ))}
                  {visibleCourses.length === 0 && (
                    <div className="col-span-full rounded-card border border-border bg-white">
                      <EmptyState
                        icon={BookOpen}
                        className="py-12"
                        title={courseTab === 'completed' ? 'No completed courses yet' : courseTab === 'in-progress' ? 'Nothing in progress' : 'No courses yet'}
                        description={courseTab === 'completed' ? 'Courses you finish will show here, with your certificate.' : 'Start a course from the list above to see it here.'}
                      />
                    </div>
                  )}
                </div>
              </div>

              <aside className="w-full lg:w-auto lg:flex-[0_1_340px] lg:min-w-[280px] min-w-0 flex flex-col gap-4">
                <div className="border border-border rounded-card overflow-hidden">
                  <div className="flex justify-between items-center px-5 pt-[18px] pb-3">
                    <h3 className="text-lg font-extrabold">Recent results</h3>
                    {(stats?.recentQuizAttempts.length ?? 0) > 0 && (
                      <span className="text-[13px] text-subtle">{stats?.recentQuizAttempts.length} attempts</span>
                    )}
                  </div>
                  {(stats?.recentQuizAttempts.length ?? 0) === 0 ? (
                    <EmptyState icon={Target} className="py-8" title="No results yet" description="Your quiz and assessment scores will show here." />
                  ) : (
                    stats?.recentQuizAttempts.map((q) => (
                      <div key={q.id} className="flex items-center gap-3 px-5 py-3 border-t border-hairline">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-bold truncate">{q.quiz.title}</span>
                            <span className="shrink-0 rounded-full bg-tint text-accent-deep text-[11px] font-bold px-2 py-0.5">
                              {q.quiz.lesson ? "Quiz" : "Assessment"}
                            </span>
                          </div>
                          <div className="text-xs text-subtle mt-0.5 truncate">
                            {q.quiz.lesson?.title ?? q.quiz.module?.title ?? 'Module Assessment'}{q.submittedAt && ` · ${formatDayMonth(q.submittedAt)}`}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className={`font-extrabold text-base ${q.passed ? 'text-success-text' : 'text-danger'}`}>
                            {Math.round(q.score)}%
                          </div>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              q.passed ? 'bg-success-bg text-success-text' : 'bg-danger-bg text-danger'
                            }`}
                          >
                            {q.passed ? 'Pass' : 'Fail'}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <button
                  onClick={() => router.push('/learner/certificates')}
                  className="bg-butter rounded-card p-5 flex gap-3.5 items-center text-left hover:brightness-[0.98] transition-[filter]"
                >
                  <div className="flex-1">
                    <div className="text-xs font-bold tracking-[.1em] text-warning-text">CERTIFICATES</div>
                    <div className="font-extrabold text-lg mt-1">
                      {stats && stats.certificateCount > 0
                        ? `You've earned ${stats.certificateCount} certificate${stats.certificateCount !== 1 ? 's' : ''}`
                        : 'No certificates yet'}
                    </div>
                    {latestCertificate && (
                      <div className="text-[13px] text-butter-text mt-1">{latestCertificate.course.title}</div>
                    )}
                  </div>
                  <span className="size-10 rounded-full bg-white grid place-items-center shrink-0">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </button>
              </aside>
            </div>
          </section>
        )}

        {/* Recommended for you — angled tint section */}
        {!isLoading && (stats?.recommended.length ?? 0) > 0 && (
          <section className="relative bg-white">
            <div
              className="absolute inset-0 bg-tint"
              style={{ clipPath: 'polygon(0 14%, 100% 0, 100% 100%, 0 100%)' }}
            />
            <div className="relative content-wrap pt-[90px] pb-20">
              <div className="flex justify-between items-end gap-4 flex-wrap">
                <div>
                  <div className="text-[13px] font-bold tracking-[.1em] text-accent-deep uppercase">Recommended for you</div>
                  <h2 className="mt-2 text-[28px] tracking-[-0.025em] font-extrabold">
                    {topCategory ? `Because you're learning ${topCategory}` : 'Popular courses to get started'}
                  </h2>
                </div>
                <Link href="/catalog" className="font-bold text-[15px] hover:text-accent transition-colors">
                  Browse all courses →
                </Link>
              </div>
              <div className="grid gap-[18px] mt-6" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                {stats?.recommended.map((c) => {
                  const thumbUrl = getImageUrl(c.thumbnail);
                  return (
                    <Link
                      key={c.id}
                      href={`/courses/${c.slug}`}
                      className="bg-white rounded-card p-2.5 flex gap-3.5 items-center hover:shadow-card transition-shadow"
                    >
                      <div className="relative size-24 rounded-2xl overflow-hidden shrink-0 bg-tint-strong">
                        {thumbUrl && <Image src={thumbUrl} alt="" fill className="object-cover" sizes="96px" />}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold tracking-[.08em] text-accent uppercase">{c.category?.name ?? ''}</div>
                        <div className="font-bold text-base mt-0.5 leading-tight line-clamp-2">{c.title}</div>
                        <div className="text-[13px] text-subtle mt-1.5">
                          ★ {c.ratingAvg.toFixed(1)} · <b className="text-ink">{c.type === 'FREE' ? 'Free' : formatPrice(c.price)}</b>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </main>
    </>
  );
}

// ─── Resume card ("Pick up where you left off") ───────────────────────────────

function ResumeCard({ resume }: { resume: Resume }) {
  const thumbUrl = getImageUrl(resume.thumbnail);
  return (
    <div className="flex-[2_1_560px] bg-white rounded-frame p-3 flex gap-5 flex-wrap shadow-[0_24px_50px_-34px_rgba(20,35,70,.35)]">
      <Link
        href={`/learner/courses/${resume.courseId}/learn`}
        className="flex-[1_1_260px] min-h-[230px] relative rounded-[20px] overflow-hidden bg-tint-strong block"
      >
        {thumbUrl && <Image src={thumbUrl} alt="" fill className="object-cover" sizes="360px" />}
        <div className="absolute inset-0 bg-[rgba(22,27,38,.2)] grid place-items-center">
          <span className="size-[62px] rounded-full bg-white text-accent grid place-items-center pl-1 shadow-[0_0_0_10px_rgba(255,255,255,.3)]">
            <Play className="h-5 w-5 fill-accent" />
          </span>
        </div>
      </Link>
      <div className="flex-[1_1_260px] py-3.5 pr-3 flex flex-col">
        <div className="text-xs font-bold tracking-[.1em] text-accent">PICK UP WHERE YOU LEFT OFF</div>
        <h2 className="mt-2 text-[26px] tracking-[-0.02em] font-extrabold leading-tight">{resume.courseTitle}</h2>
        <div className="text-[15px] text-body mt-1.5">
          Lesson {resume.lessonNumber} of {resume.totalLessons} · {resume.lessonTitle}
        </div>
        <div className="h-2 rounded-full bg-track mt-[18px] overflow-hidden">
          <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${resume.progress}%` }} />
        </div>
        <div className="flex justify-between text-[13px] text-subtle mt-2">
          <span>{resume.progress}% complete</span>
          <span>~{resume.minutesLeft} min left</span>
        </div>
        <div className="flex gap-2.5 mt-auto pt-5 flex-wrap">
          <Link
            href={`/learner/courses/${resume.courseId}/learn`}
            className={buttonVariants({ variant: 'primary', size: 'md' })}
          >
            Resume lesson
          </Link>
          <Link
            href={`/courses/${resume.courseSlug}`}
            className={cn(buttonVariants({ variant: 'outline', size: 'md' }), 'bg-white')}
          >
            Course overview
          </Link>
        </div>
      </div>
    </div>
  );
}

// ─── My-courses card ───────────────────────────────────────────────────────────

function MyCourseCard({ enrollment: e, onReviewed }: { enrollment: EnrollmentWithCounts; onReviewed: () => void }) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const thumbUrl = getImageUrl(e.course.thumbnail);
  const isCompleted = e.progress >= 100;
  const isStarted = e.progress > 0;

  const badge = isCompleted ? 'Completed' : isStarted ? 'In progress' : 'Not started';
  const badgeClass = isCompleted ? 'bg-success-bg text-success-text' : isStarted ? 'bg-tint text-accent-deep' : 'bg-header text-subtle';
  const barClass = isCompleted ? 'bg-success' : 'bg-accent';

  // A finished course stays reachable through its picture and title; the buttons below are
  // the certificate and (once a lesson is done) a review. In progress shows Continue only.
  const cta = isStarted ? 'Continue' : 'Start course';
  const ctaHref = `/learner/courses/${e.courseId}/learn`;
  const ctaClass = cn(buttonVariants({ variant: 'outline-light', size: 'sm' }), 'border-accent text-accent hover:bg-tint');

  return (
    <article className="bg-white border border-border rounded-card p-2.5 flex flex-col">
      <Link href={ctaHref} aria-label={`Open ${e.course.title}`} className="relative block h-[150px] rounded-2xl overflow-hidden bg-tint-strong">
        {thumbUrl && <Image src={thumbUrl} alt="" fill className="object-cover" sizes="260px" />}
        <span className={`absolute top-2.5 left-2.5 rounded-full px-2.5 py-1 text-xs font-bold ${badgeClass}`}>
          {badge}
        </span>
      </Link>
      <div className="pt-3.5 px-2 pb-1.5 flex flex-col flex-1">
        <div className="text-xs font-bold tracking-[.08em] text-accent uppercase">{e.course.category}</div>
        <h3 className="mt-1 text-[17px] leading-tight font-bold line-clamp-2">{e.course.title}</h3>
        <div className="h-1.5 rounded-full bg-track mt-3.5 overflow-hidden">
          <div className={`h-full rounded-full ${barClass}`} style={{ width: `${e.progress}%` }} />
        </div>
        <div className="flex justify-between text-xs text-subtle mt-1.5">
          <span>{e.progress}% complete</span>
          <span>Lesson {e.lessonNumber} of {e.totalLessons}</span>
        </div>
        {isCompleted ? (
          <div className="mt-3.5 flex flex-col gap-2">
            <Link href="/learner/certificates" className={cn(buttonVariants({ variant: 'outline-light', size: 'sm' }))}>View certificate</Link>
            {e.hasReview ? (
              <span className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-tint px-3 text-xs font-bold text-accent-deep">
                <Star className="size-3 fill-star text-star" aria-hidden="true" />You reviewed this course
              </span>
            ) : e.canReview ? (
              <button type="button" onClick={() => setReviewOpen(true)} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                <Star className="fill-star text-star" aria-hidden="true" />Leave a review
              </button>
            ) : null}
          </div>
        ) : (
          <Link href={ctaHref} className={cn(ctaClass, 'mt-3.5')}>{cta}</Link>
        )}
      </div>
      {reviewOpen && (
        <ReviewModal
          open={reviewOpen}
          onOpenChange={setReviewOpen}
          course={{ id: e.courseId, title: e.course.title, thumbnail: e.course.thumbnail }}
          onSaved={onReviewed}
        />
      )}
    </article>
  );
}

// ─── Page export ──────────────────────────────────────────────────────────────

export default function LearnerDashboardPage() {
  return (
    <RequireAuth allowedRoles={['LEARNER']}>
      <DashboardContent />
    </RequireAuth>
  );
}
