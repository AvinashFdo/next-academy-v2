'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, BookOpen, CheckCircle2, ChevronDown, Plus, Star } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import ErrorMessage from '@/components/common/ErrorMessage';
import Avatar from '@/components/common/Avatar';
import ProgressBar from '@/components/common/ProgressBar';
import StatusPill from '@/components/common/StatusPill';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { apiGet } from '@/lib/api';
import { cn, formatPrice, getImageUrl } from '@/lib/utils';

interface DashboardData {
  kpis: {
    revenueThisMonth: number;
    revenueLastMonth: number;
    revenueDeltaPercent: number | null;
    newEnrollments: { total: number; paid: number; free: number };
    activeLearners30d: number;
    publishedCourses: number;
    draftCourses: number;
  };
  weeklyEnrollments: { weekStart: string; paid: number; free: number }[];
  needsAttention: { draftCourses: number; pendingReviews: number; coursesWithoutThumbnail: number };
  topCourses: {
    id: string;
    title: string;
    thumbnail: string | null;
    enrolled: number;
    revenue: number;
    ratingAvg: number;
    ratingCount: number;
    completionRate: number;
  }[];
  recentEnrollments: {
    id: string;
    paymentStatus: string;
    enrolledAt: string;
    user: { id: string; name: string; email: string; profileImage: string | null };
    course: { id: string; title: string };
  }[];
}

function greeting(date: Date): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function timeAgo(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const units: [number, string][] = [[60, 'minute'], [60 * 60, 'hour'], [24 * 60 * 60, 'day'], [7 * 24 * 60 * 60, 'week'], [30 * 24 * 60 * 60, 'month']];
  let label = 'minute';
  let divisor = 60;
  for (const [secs, name] of units) {
    if (seconds >= secs) { label = name; divisor = secs; }
  }
  const n = Math.floor(seconds / divisor);
  return `${n} ${label}${n === 1 ? '' : 's'} ago`;
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });

const CARD = 'bg-white border border-border rounded-[22px]';

interface KpiCardProps {
  label: string;
  value: string;
  sub: React.ReactNode;
  pill?: React.ReactNode;
  bg: string;
}

function KpiCard({ label, value, sub, pill, bg }: KpiCardProps) {
  return (
    <div className={cn('rounded-[22px] px-5 py-[18px]', bg)}>
      <div className="flex justify-between items-center gap-2">
        <span className="text-[13px] font-bold text-body">{label}</span>
        {pill}
      </div>
      <div className="text-[30px] font-extrabold tracking-[-0.02em] mt-3.5 leading-none">{value}</div>
      <div className="text-xs text-muted mt-1.5">{sub}</div>
    </div>
  );
}

function WhitePill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('bg-white rounded-full px-2 py-[3px] text-xs font-bold text-ink', className)}>
      {children}
    </span>
  );
}

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  // Admin pages render only after the auth guard resolves on the client, so
  // reading the clock in the initialiser is safe from hydration mismatches.
  const [now] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await apiGet<DashboardData>('/api/admin/dashboard');
        if (active) setData(res.data);
      } catch {
        if (active) setError('Failed to load dashboard data.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, [fetchKey]);

  const chartData = useMemo(
    () => (data?.weeklyEnrollments ?? []).map((w) => ({ ...w, label: shortDate(w.weekStart) })),
    [data],
  );

  const firstName = user?.name?.split(' ')[0] ?? '';

  if (error) {
    return <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />;
  }

  const kpis = data?.kpis;
  const delta = kpis?.revenueDeltaPercent;
  const attention = data
    ? [
        {
          key: 'drafts', n: data.needsAttention.draftCourses, t: 'Draft courses',
          d: 'Finish and publish', href: '/admin/courses?status=Draft', bg: 'bg-butter',
        },
        {
          key: 'reviews', n: data.needsAttention.pendingReviews, t: 'Reviews to moderate',
          d: 'Waiting for approval', href: '/admin/reviews', bg: 'bg-lavender',
        },
        {
          key: 'thumbs', n: data.needsAttention.coursesWithoutThumbnail, t: 'Courses without an image',
          d: 'Add a thumbnail', href: '/admin/courses', bg: 'bg-tint-strong',
        },
      ].filter((a) => a.n > 0)
    : [];

  return (
    <div>
      {/* Header */}
      <div className="flex justify-between items-end gap-4 flex-wrap">
        <div>
          <div className="text-sm text-subtle font-semibold min-h-5">
            {now.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>
          <h1 className="mt-1 text-[32px] tracking-[-0.03em] font-extrabold">
            {greeting(now)}{firstName ? `, ${firstName}` : ''}
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 border-[1.5px] border-border-strong bg-white text-sm font-bold px-3.5 py-2.5 rounded-[11px]"
          >
            Last 30 days <ChevronDown className="h-4 w-4" />
          </button>
          <Link
            href="/admin/courses/create"
            className="inline-flex items-center gap-1.5 bg-accent text-white text-sm font-bold px-4 py-[11px] rounded-[11px] hover:bg-accent-hover transition-colors"
          >
            <Plus className="h-4 w-4" strokeWidth={3} /> New course
          </Link>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid gap-3.5 mt-[22px]" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {isLoading || !kpis ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[118px] rounded-[22px]" />)
        ) : (
          <>
            <KpiCard
              bg="bg-tint-strong"
              label="Revenue this month"
              value={formatPrice(kpis.revenueThisMonth, { cents: true })}
              sub={`Last month ${formatPrice(kpis.revenueLastMonth, { cents: true })}`}
              pill={
                delta === null || delta === undefined ? (
                  <WhitePill className="text-subtle">—</WhitePill>
                ) : (
                  <WhitePill className={delta >= 0 ? 'text-success-text' : 'text-danger'}>
                    {delta >= 0 ? '+' : ''}{delta}%
                  </WhitePill>
                )
              }
            />
            <KpiCard
              bg="bg-butter"
              label="New enrolments"
              value={String(kpis.newEnrollments.total)}
              pill={<WhitePill>This month</WhitePill>}
              sub={
                <div>
                  <div className="flex h-1.5 rounded-full overflow-hidden bg-white/70">
                    <span
                      className="bg-accent"
                      style={{ width: `${kpis.newEnrollments.total ? (kpis.newEnrollments.paid / kpis.newEnrollments.total) * 100 : 0}%` }}
                    />
                  </div>
                  <div className="mt-1.5">{kpis.newEnrollments.paid} paid · {kpis.newEnrollments.free} free</div>
                </div>
              }
            />
            <KpiCard
              bg="bg-lavender"
              label="Active learners"
              value={String(kpis.activeLearners30d)}
              pill={<WhitePill>30 days</WhitePill>}
              sub="Lesson or quiz activity"
            />
            <KpiCard
              bg="bg-mint"
              label="Published courses"
              value={String(kpis.publishedCourses)}
              pill={<WhitePill>Live</WhitePill>}
              sub={`${kpis.draftCourses} draft${kpis.draftCourses === 1 ? '' : 's'}`}
            />
          </>
        )}
      </div>

      {/* Chart + needs attention */}
      <div className="flex gap-3.5 mt-3.5 flex-wrap">
        <div className={cn(CARD, 'flex-[2_1_520px] min-w-0 px-[22px] py-5')}>
          <div className="flex justify-between items-center gap-2.5 flex-wrap">
            <div>
              <div className="font-extrabold text-[17px]">Enrolments</div>
              <div className="text-[13px] text-subtle">Last 12 weeks · paid vs free</div>
            </div>
            <div className="flex gap-3.5 text-xs text-muted">
              <span className="flex gap-1.5 items-center"><span className="size-2.5 rounded-[3px] bg-accent" />Paid</span>
              <span className="flex gap-1.5 items-center"><span className="size-2.5 rounded-[3px] bg-tint-mid" />Free</span>
            </div>
          </div>
          <div className="h-[210px] mt-[18px]">
            {isLoading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 0, left: -24, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#EEF2F8" />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                    tick={{ fontSize: 11, fill: '#838B99' }}
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#838B99' }} />
                  <Tooltip
                    cursor={{ fill: '#F7F9FC' }}
                    contentStyle={{ borderRadius: 12, border: '1px solid #E2E9F3', fontSize: 12 }}
                    labelFormatter={(l) => `Week of ${l}`}
                  />
                  <Bar dataKey="free" name="Free" stackId="e" fill="#BFD7F7" radius={[0, 0, 4, 4]} />
                  <Bar dataKey="paid" name="Paid" stackId="e" fill="#2F6FDB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className={cn(CARD, 'flex-[1_1_300px] min-w-0 px-[22px] py-5')}>
          <div className="font-extrabold text-[17px]">Needs attention</div>
          <div className="flex flex-col gap-2 mt-3.5">
            {isLoading ? (
              Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-[58px] rounded-[14px]" />)
            ) : attention.length === 0 ? (
              <div className="flex items-center gap-3 p-3 rounded-[14px] bg-mint">
                <CheckCircle2 className="h-6 w-6 text-success shrink-0" />
                <div>
                  <div className="font-bold text-sm text-success-text">All good</div>
                  <div className="text-xs text-muted">Nothing needs your attention right now.</div>
                </div>
              </div>
            ) : (
              attention.map((a) => (
                <Link key={a.key} href={a.href} className={cn('flex items-center gap-3 p-3 rounded-[14px]', a.bg)}>
                  <span className="size-[34px] rounded-[10px] bg-white grid place-items-center font-extrabold text-sm shrink-0">
                    {a.n}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm">{a.t}</div>
                    <div className="text-xs text-muted">{a.d}</div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted shrink-0" />
                </Link>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Top courses + recent enrollments */}
      <div className="flex gap-3.5 mt-3.5 flex-wrap">
        <div className={cn(CARD, 'flex-[2_1_520px] min-w-0 overflow-hidden')}>
          <div className="flex justify-between items-center px-5 py-[18px]">
            <div className="font-extrabold text-[17px]">Top courses</div>
            <Link href="/admin/courses" className="text-[13px] font-bold text-accent">View all</Link>
          </div>
          <div className="overflow-x-auto">
            <div
              className="grid gap-3 px-5 py-[9px] bg-off text-[11px] font-bold tracking-[.08em] text-faint min-w-[640px]"
              style={{ gridTemplateColumns: 'minmax(220px,1fr) 90px 100px 70px 120px' }}
            >
              <span>COURSE</span><span>ENROLLED</span><span>REVENUE</span><span>RATING</span><span>COMPLETION</span>
            </div>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="px-5 py-3 border-t border-[#EEF2F8] min-w-[640px]"><Skeleton className="h-[30px] w-full" /></div>
              ))
            ) : data && data.topCourses.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-subtle border-t border-[#EEF2F8]">
                <BookOpen className="h-7 w-7 mx-auto mb-2 text-faint" />
                No courses yet.
              </div>
            ) : (
              data?.topCourses.map((c) => {
                const thumb = getImageUrl(c.thumbnail);
                return (
                  <Link
                    key={c.id}
                    href={`/admin/courses/${c.id}/edit`}
                    className="grid gap-3 px-5 py-2.5 border-t border-[#EEF2F8] items-center text-sm min-w-[640px] hover:bg-[#FAFBFD] transition-colors"
                    style={{ gridTemplateColumns: 'minmax(220px,1fr) 90px 100px 70px 120px' }}
                  >
                    <div className="flex gap-2.5 items-center min-w-0">
                      <div className="relative w-10 h-[30px] rounded-lg overflow-hidden bg-tint-strong shrink-0">
                        {thumb && <Image src={thumb} alt="" fill sizes="40px" className="object-cover" />}
                      </div>
                      <span className="font-bold truncate">{c.title}</span>
                    </div>
                    <span>{c.enrolled}</span>
                    <span className="font-bold">{formatPrice(c.revenue, { cents: true })}</span>
                    <span className="flex items-center gap-1">
                      {c.ratingCount > 0 ? (
                        <><Star className="h-3.5 w-3.5 fill-star text-star" />{c.ratingAvg.toFixed(1)}</>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <ProgressBar value={c.completionRate} size="sm" className="bg-success" />
                      <span className="text-xs text-subtle w-8 text-right">{c.completionRate}%</span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        <div className={cn(CARD, 'flex-[1_1_300px] min-w-0 overflow-hidden')}>
          <div className="flex justify-between items-center px-5 py-[18px]">
            <div className="font-extrabold text-[17px]">Recent enrolments</div>
            <Link href="/admin/enrollments" className="text-[13px] font-bold text-accent">View all</Link>
          </div>
          {isLoading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="px-5 py-2.5 border-t border-[#EEF2F8]"><Skeleton className="h-9 w-full" /></div>
            ))
          ) : data && data.recentEnrollments.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-subtle border-t border-[#EEF2F8]">No enrolments yet.</div>
          ) : (
            data?.recentEnrollments.map((e) => (
              <div key={e.id} className="flex items-center gap-3 px-5 py-2.5 border-t border-[#EEF2F8]">
                <Avatar name={e.user.name} profileImage={e.user.profileImage} size="sm" />
                <div className="flex-1 min-w-0">
                  <Link href="/admin/users" className="block font-bold text-sm truncate hover:text-accent transition-colors">
                    {e.user.name}
                  </Link>
                  <div className="text-xs text-subtle truncate">{e.user.email}</div>
                  <div className="text-xs text-muted truncate">{e.course.title}</div>
                </div>
                <div className="text-right shrink-0">
                  <StatusPill status={e.paymentStatus === 'PAID' ? 'PAID' : e.paymentStatus === 'COMPLIMENTARY' ? 'COMPLIMENTARY' : 'FREE'} className="px-2 py-0.5 text-[11px] font-bold" />
                  <div className="text-[11px] text-faint mt-[3px]">{timeAgo(e.enrolledAt)}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
