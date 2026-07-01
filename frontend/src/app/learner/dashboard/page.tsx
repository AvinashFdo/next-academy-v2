'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen, CheckCircle, TrendingUp, Award,
} from 'lucide-react';
import RequireAuth from '@/components/auth/RequireAuth';
import PageHeader from '@/components/common/PageHeader';
import StatsCard from '@/components/common/StatsCard';
import EmptyState from '@/components/common/EmptyState';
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
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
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
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        <PageHeader
          title="My Dashboard"
          description={todayLabel()}
        />

        {/* ── Stats grid ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          <StatsCard
            label="Enrolled Courses"
            value={stats?.totalEnrolled ?? 0}
            icon={BookOpen}
            color="blue"
            isLoading={isLoading}
          />
          <StatsCard
            label="Completed Courses"
            value={stats?.completedCourses ?? 0}
            icon={CheckCircle}
            color="green"
            isLoading={isLoading}
          />
          <StatsCard
            label="Average Progress"
            value={isLoading ? 0 : `${stats?.averageProgress ?? 0}%`}
            icon={TrendingUp}
            color="purple"
            isLoading={isLoading}
          />
          <StatsCard
            label="Certificates"
            value={stats?.certificateCount ?? 0}
            icon={Award}
            color="amber"
            isLoading={isLoading}
          />
        </div>

        {error && (
          <p className="text-sm text-red-500 mb-6">{error}</p>
        )}

        {/* ── Two column section ── */}
        <div className="grid lg:grid-cols-[1fr_340px] gap-6">

          {/* ── Left: Continue learning ── */}
          <div>
            <h2 className="text-base font-semibold text-[#0D0F1F] mb-4">
              Continue learning
            </h2>

            {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="bg-white rounded-xl border border-[#E2E8F0] p-5 animate-pulse">
                    <div className="flex gap-3">
                      <div className="w-16 h-12 bg-slate-200 rounded-lg shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 w-3/4 bg-slate-200 rounded" />
                        <div className="h-2 w-1/3 bg-slate-200 rounded" />
                        <div className="h-2 w-full bg-slate-200 rounded-full" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : stats && stats.enrollments.length > 0 ? (
              <div className="space-y-3">
                {stats.enrollments.map((enrollment) => {
                  const thumbUrl = getImageUrl(enrollment.course.thumbnail);
                  const progress = Math.round(enrollment.progress);
                  return (
                    <div
                      key={enrollment.id}
                      className="bg-white rounded-xl border border-[#E2E8F0] p-5"
                    >
                      <div className="flex gap-3 items-start">
                        {/* Thumbnail */}
                        <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0 bg-slate-100">
                          {thumbUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumbUrl}
                              alt={enrollment.course.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-[#0D0F1F] to-[#1e3a8a] flex items-center justify-center">
                              <BookOpen className="h-4 w-4 text-white/40" />
                            </div>
                          )}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-[#0D0F1F] truncate">
                            {enrollment.course.title}
                          </p>
                          <p className="text-xs text-[#94A3B8] mb-2">
                            {enrollment.course.category}
                          </p>

                          {/* Progress bar */}
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#2563EB] rounded-full transition-all"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <span className="text-xs font-medium text-[#475569] tabular-nums shrink-0">
                              {progress}%
                            </span>
                          </div>
                        </div>

                        {/* Continue button */}
                        <Link
                          href={`/learner/courses/${enrollment.courseId}/learn`}
                          className="shrink-0 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors"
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

          {/* ── Right: Recent quiz results ── */}
          <div>
            <h2 className="text-base font-semibold text-[#0D0F1F] mb-4">
              Recent quiz results
            </h2>

            <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
              {isLoading ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="animate-pulse space-y-1.5">
                      <div className="h-3 w-3/4 bg-slate-200 rounded" />
                      <div className="h-2 w-1/2 bg-slate-200 rounded" />
                    </div>
                  ))}
                </div>
              ) : stats && stats.recentQuizAttempts.length > 0 ? (
                <div className="divide-y divide-[#E2E8F0] max-h-80 overflow-y-auto">
                  {stats.recentQuizAttempts.map((attempt) => (
                    <div key={attempt.id} className="px-4 py-3 flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#0D0F1F] truncate">
                          {attempt.quiz.title}
                        </p>
                        <p className="text-xs text-[#94A3B8] truncate">
                          {attempt.quiz.lesson.title}
                        </p>
                        <p className="text-xs text-[#94A3B8] mt-0.5">
                          {formatDate(attempt.submittedAt)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className={`text-sm font-bold tabular-nums ${attempt.passed ? 'text-green-700' : 'text-red-500'}`}>
                          {Math.round(attempt.score)}%
                        </p>
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          attempt.passed
                            ? 'bg-green-50 text-green-700'
                            : 'bg-red-50 text-red-600'
                        }`}>
                          {attempt.passed ? 'Pass' : 'Fail'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#94A3B8] text-center py-10 px-4">
                  No quiz attempts yet
                </p>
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
