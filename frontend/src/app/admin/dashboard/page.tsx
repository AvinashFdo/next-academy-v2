'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { BookOpen, CheckCircle, Users, GraduationCap, PlusCircle, UserCog } from 'lucide-react';
import StatsCard from '@/components/common/StatsCard';
import ErrorMessage from '@/components/common/ErrorMessage';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet } from '@/lib/api';

interface DashboardStats {
  totalCourses: number;
  publishedCourses: number;
  totalEnrollments: number;
  totalLearners: number;
}

interface RecentCourse {
  id: string;
  title: string;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED';
  category: string;
  createdAt: string;
  _count: { enrollments: number };
}

interface StatsResponse extends DashboardStats {
  recentCourses: RecentCourse[];
}

const STATUS_STYLES: Record<string, string> = {
  PUBLISHED:   'bg-green-50 text-green-700',
  DRAFT:       'bg-slate-100 text-slate-600',
  UNPUBLISHED: 'bg-amber-50 text-amber-700',
};

function formatPageDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats>({
    totalCourses: 0,
    publishedCourses: 0,
    totalEnrollments: 0,
    totalLearners: 0,
  });
  const [recentCourses, setRecentCourses] = useState<RecentCourse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [today] = useState(() => formatPageDate(new Date()));

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await apiGet<StatsResponse>('/api/courses/admin/stats');
        if (!active) return;
        const { totalCourses, publishedCourses, totalEnrollments, totalLearners, recentCourses } = res.data;
        setStats({ totalCourses, publishedCourses, totalEnrollments, totalLearners });
        setRecentCourses(recentCourses);
      } catch {
        if (active) setError('Failed to load dashboard data.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => { active = false; };
  }, [fetchKey]);

  if (error) {
    return (
      <div className="p-6 lg:p-8">
        <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-6xl">
      {/* Page header */}
      <div className="flex items-start justify-between mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-brand-navy">Dashboard</h1>
          <p className="text-sm text-slate-400 mt-0.5">{today}</p>
        </div>
        <Link
          href="/admin/courses/create"
          className="inline-flex items-center gap-2 bg-brand-blue text-white text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-brand-blue-vivid transition-colors duration-150 shrink-0"
        >
          <PlusCircle className="h-4 w-4" />
          New course
        </Link>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatsCard label="Total Courses"      value={stats.totalCourses}      icon={BookOpen}      color="blue"   isLoading={isLoading} />
        <StatsCard label="Published Courses"  value={stats.publishedCourses}  icon={CheckCircle}   color="green"  isLoading={isLoading} />
        <StatsCard label="Total Enrollments"  value={stats.totalEnrollments}  icon={Users}         color="purple" isLoading={isLoading} />
        <StatsCard label="Total Learners"     value={stats.totalLearners}     icon={GraduationCap} color="amber"  isLoading={isLoading} />
      </div>

      {/* Bottom grid */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Recent courses */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#F1F5F9]">
            <h2 className="text-base font-semibold text-brand-navy">Recent courses</h2>
            <Link href="/admin/courses" className="text-xs font-medium text-brand-blue hover:underline">
              View all
            </Link>
          </div>

          {isLoading ? (
            <div className="divide-y divide-[#F8FAFC]">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="px-6 py-4 flex items-center gap-4">
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          ) : recentCourses.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <BookOpen className="h-8 w-8 text-slate-200 mx-auto mb-3" />
              <p className="text-sm text-slate-400">No courses yet.</p>
              <Link
                href="/admin/courses/create"
                className="inline-flex mt-2 text-sm font-medium text-brand-blue hover:underline"
              >
                Create your first course
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#F8FAFC]">
              {recentCourses.map((course) => (
                <div key={course.id} className="px-6 py-3.5 flex items-center gap-4">
                  <Link
                    href={`/admin/courses/${course.id}/edit`}
                    className="text-sm font-medium text-brand-navy hover:text-brand-blue flex-1 truncate transition-colors"
                  >
                    {course.title}
                  </Link>
                  <span className={`inline-flex text-xs font-medium px-2.5 py-0.5 rounded-full shrink-0 ${STATUS_STYLES[course.status] ?? 'bg-slate-100 text-slate-600'}`}>
                    {course.status.charAt(0) + course.status.slice(1).toLowerCase()}
                  </span>
                  <span className="text-xs text-slate-400 hidden sm:block shrink-0">{course.category}</span>
                  <span className="text-xs text-slate-400 shrink-0">{formatShortDate(course.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 h-fit">
          <h2 className="text-base font-semibold text-brand-navy mb-4">Quick actions</h2>
          <div className="space-y-3">
            <Link
              href="/admin/courses/create"
              className="flex items-center gap-3 w-full bg-brand-blue text-white text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-brand-blue-vivid transition-colors duration-150"
            >
              <BookOpen className="h-4 w-4 shrink-0" />
              Create new course
            </Link>
            <Link
              href="/admin/users"
              className="flex items-center gap-3 w-full border border-[#E2E8F0] text-brand-navy text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-slate-50 transition-colors duration-150"
            >
              <UserCog className="h-4 w-4 shrink-0" />
              Manage users
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
