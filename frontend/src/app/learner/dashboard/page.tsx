'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  BookOpen, CheckCircle, Target, Award,
} from 'lucide-react';
import RequireAuth from '@/components/auth/RequireAuth';
import StatsCard from '@/components/common/StatsCard';
import EmptyState from '@/components/common/EmptyState';
import ErrorMessage from '@/components/common/ErrorMessage';
import LearnerNav from '@/components/learner/LearnerNav';
import { useAuth } from '@/hooks/useAuth';
import { apiGet } from '@/lib/api';
import { getImageUrl } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

interface EnrolledCourse {
  id: string;
  title: string;
  slug: string;
  thumbnail: string | null;
  category: string;
  duration: string | null;
  instructor: string | null;
}

interface Enrollment {
  id: string;
  courseId: string;
  progress: number;
  enrolledAt: string;
  course: EnrolledCourse;
}

interface QuizAttempt {
  id: string;
  score: number;
  passed: boolean;
  submittedAt: string | null;
  quiz: {
    title: string;
    lesson: { title: string };
  };
}

interface DashboardStats {
  totalEnrolled: number;
  completedCourses: number;
  averageProgress: number;
  quizPassRate: number;
  certificateCount: number;
  enrollments: Enrollment[];
  recentQuizAttempts: QuizAttempt[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

function todayLabel(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

// ─── Inner page (rendered inside RequireAuth) ─────────────────────────────────

function DashboardContent() {
  const router = useRouter();
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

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

  if (error) {
    return (
      <div className="min-h-screen bg-[#F8FAFC]">
        <LearnerNav backLabel="Home" backHref="/" />
        <div className="flex items-center justify-center min-h-[calc(100vh-3.5rem)]">
          <div className="text-center">
            <ErrorMessage
              message={error}
              onRetry={() => setFetchKey((k) => k + 1)}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">

      <LearnerNav backLabel="Home" backHref="/" />

      {/* Navy header band - greeting + progress pill */}
      {/* This part scrolls normally */}
      <div className="bg-[#0D0F1F]">
        <div className="max-w-7xl mx-auto px-6 py-10 flex items-center
          justify-between">
          <div>
            <p className="text-blue-400 text-xs font-semibold tracking-widest mb-1 uppercase">
              Learner Dashboard
            </p>
            <h1 className="text-white text-3xl font-bold tracking-tight">
              Welcome back, {user?.name ?? 'there'}!
            </h1>
            <p className="text-slate-400 text-sm mt-1">{todayLabel()}</p>
          </div>
          {stats && stats.totalEnrolled > 0 && (
            <div className="hidden md:flex items-center gap-3 bg-white/10 rounded-full px-5 py-2.5 shrink-0">
              <span className="text-slate-400 text-xs">Overall progress</span>
              <div className="w-24 h-1.5 rounded-full bg-white/20 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    stats.averageProgress >= 100 ? 'bg-green-400' : 'bg-white'
                  }`}
                  style={{ width: `${stats.averageProgress}%` }}
                />
              </div>
              <span className="text-white text-sm font-semibold">
                {stats.averageProgress}%
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── KPI cards — overlapping navy band ── */}
      <div className="max-w-7xl mx-auto px-6 pt-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatsCard
            label="Enrolled Courses"
            value={stats?.totalEnrolled ?? 0}
            icon={BookOpen}
            color="blue"
            isLoading={isLoading}
            bgClassName="bg-blue-50"
          />
          <StatsCard
            label="Completed Courses"
            value={stats?.completedCourses ?? 0}
            icon={CheckCircle}
            color="green"
            isLoading={isLoading}
            bgClassName="bg-green-50"
          />
          <StatsCard
            label="Quiz Pass Rate"
            value={isLoading ? 0 : `${stats?.quizPassRate ?? 0}%`}
            icon={Target}
            color="purple"
            isLoading={isLoading}
            bgClassName="bg-purple-100"
          />
          <StatsCard
            label="Certificates"
            value={stats?.certificateCount ?? 0}
            icon={Award}
            color="amber"
            isLoading={isLoading}
            bgClassName="bg-amber-100"
          />
        </div>
      </div>

      {/* ── Main content ── */}
      <div className="max-w-7xl mx-auto px-6 pt-8 pb-12">

        <div className="grid lg:grid-cols-[1fr_340px] gap-6">

          {/* ── Left: Continue learning ── */}
          <div>
            <h2 className="text-lg font-semibold text-[#0D0F1F] mb-4">
              Continue learning
            </h2>

            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="bg-[#0D0F1F] rounded-2xl overflow-hidden animate-pulse">
                    <div className="aspect-video bg-white/10" />
                    <div className="px-4 pt-3 pb-4 space-y-2">
                      <div className="h-2 w-1/3 bg-white/10 rounded" />
                      <div className="h-3 w-3/4 bg-white/10 rounded" />
                      <div className="h-1.5 w-full bg-white/10 rounded-full mt-3" />
                    </div>
                  </div>
                ))}
              </div>
            ) : stats && stats.enrollments.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {stats.enrollments.map((enrollment) => {
                  const thumbUrl = getImageUrl(enrollment.course.thumbnail);
                  return (
                    <div
                      key={enrollment.id}
                      className="bg-[#0D0F1F] rounded-2xl overflow-hidden flex flex-col"
                    >
                      {/* Thumbnail with gradient fade */}
                      <div className="relative">
                        <div className="relative aspect-video w-full overflow-hidden">
                          {thumbUrl ? (
                            <Image
                              src={thumbUrl}
                              alt={enrollment.course.title}
                              fill
                              className="object-cover"
                              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-[#0D0F1F] to-[#2563EB]" />
                          )}
                        </div>
                        <div className="absolute bottom-0 left-0 right-0 h-20 -mb-px bg-gradient-to-b from-transparent to-[#0D0F1F]" />
                      </div>

                      {/* Info section */}
                      <div className="bg-gradient-to-br from-[#111827] to-[#0D0F1F] flex flex-col flex-1 px-4 pt-3 pb-4 -mt-px">
                        <p className="text-xs font-semibold text-blue-400 uppercase tracking-wide mb-0.5">
                          {enrollment.course.category}
                        </p>
                        <p className="text-base font-semibold text-white line-clamp-2 mb-2">
                          {enrollment.course.title}
                        </p>
                        <div className="w-full h-1.5 rounded-full bg-white/10 mt-2">
                          <div
                            className={`h-1.5 rounded-full transition-all ${
                              enrollment.progress >= 100 ? 'bg-green-400' : 'bg-white'
                            }`}
                            style={{ width: `${enrollment.progress}%` }}
                          />
                        </div>
                        <p className={`text-xs mt-1 mb-3 ${
                          enrollment.progress >= 100 ? 'text-green-400' : 'text-white/70'
                        }`}>
                          {enrollment.progress}% complete
                        </p>
                        <Link
                          href={`/learner/courses/${enrollment.courseId}/learn`}
                          className="w-full text-center bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium py-2 rounded-lg transition-colors"
                        >
                          Continue
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-[#E2E8F0]">
                <EmptyState
                  icon={BookOpen}
                  title="No courses yet"
                  description="Browse our catalog to start learning"
                  action={{
                    label: 'Browse courses',
                    onClick: () => router.push('/catalog'),
                  }}
                />
              </div>
            )}
          </div>

          {/* ── Right: Recent quiz results — Fix 3 ── */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-[#0D0F1F]">
                Recent results
              </h2>
              {!isLoading && (stats?.recentQuizAttempts.length ?? 0) > 0 && (
                <span className="text-xs text-slate-400">
                  {stats!.recentQuizAttempts.length} attempt{stats!.recentQuizAttempts.length !== 1 ? 's' : ''}
                </span>
              )}
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] overflow-hidden shadow-sm">
              {isLoading ? (
                <div className="bg-white p-5 space-y-4">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="animate-pulse space-y-1.5">
                      <div className="h-3 w-3/4 bg-slate-200 rounded" />
                      <div className="h-2 w-1/2 bg-slate-200 rounded" />
                    </div>
                  ))}
                </div>
              ) : !stats || stats.recentQuizAttempts.length === 0 ? (
                <div className="bg-white py-8 text-center text-sm text-slate-400">
                  No quiz attempts yet
                </div>
              ) : (
                stats.recentQuizAttempts.map((attempt, index) => (
                  <div
                    key={attempt.id}
                    style={{ backgroundColor: index % 2 === 0 ? '#ffffff' : '#EFF6FF' }}
                    className="flex items-center justify-between px-5 py-3"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#0D0F1F] truncate">
                        {attempt.quiz.title}
                      </p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {attempt.quiz.lesson.title}
                        {formatDate(attempt.submittedAt) && (
                          <> &middot; {formatDate(attempt.submittedAt)}</>
                        )}
                      </p>
                    </div>
                    <div className="text-right ml-4 shrink-0">
                      <p className={`text-base font-bold tabular-nums ${
                        attempt.passed ? 'text-green-600' : 'text-red-600'
                      }`}>
                        {Math.round(attempt.score)}%
                      </p>
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                        attempt.passed
                          ? 'bg-green-50 text-green-700'
                          : 'bg-red-50 text-red-700'
                      }`}>
                        {attempt.passed ? 'Pass' : 'Fail'}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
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
