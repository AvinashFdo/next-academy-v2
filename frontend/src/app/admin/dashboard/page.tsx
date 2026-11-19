'use client';

import { Suspense, useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, Award, BookOpen, CheckCircle2, CreditCard, FilePen, ImageOff, MessageSquareText, Plus, Star } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import ErrorMessage from '@/components/common/ErrorMessage';
import Avatar from '@/components/common/Avatar';
import ProgressBar from '@/components/common/ProgressBar';
import StatusPill from '@/components/common/StatusPill';
import DateRangePicker from '@/components/common/DateRangePicker';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useDateRangeParams } from '@/hooks/useDateRangeParams';
import { apiGet } from '@/lib/api';
import { PRESET_LABELS, formatRangeValue } from '@/lib/dateRange';
import { cn, formatPrice, getImageUrl, formatDayMonth, formatWeekdayDate } from '@/lib/utils';

interface DashboardData {
  range: { from: string; to: string; days: number };
  kpis: {
    revenue: number;
    revenuePrevious: number;
    revenueDeltaPercent: number | null;
    newEnrollments: { total: number; paid: number; free: number };
    activeLearners: number;
    publishedCourses: number;
    draftCourses: number;
  };
  chart: { granularity: 'day' | 'week'; points: { start: string; paid: number; free: number }[] };
  needsAttention: {
    counts: {
      draftCourses: number;
      pendingReviews: number;
      coursesWithoutThumbnail: number;
      transactionsNeedingReview: number;
      certificatesNeedingAttention: number;
    };
    items: {
      draftCourses: { id: string; title: string }[];
      pendingReviews: { id: string; rating: number; learner: string; course: string }[];
      coursesWithoutThumbnail: { id: string; title: string }[];
      transactions: { orderRef: string; reason: string | null; learner: string; course: string }[];
      certificates: { certificateNumber: string; learner: string; course: string }[];
    };
  };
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


const CARD = 'bg-white border border-border rounded-card';

// "Needs attention": each row opens the specific thing that needs doing. A kind shows
// its first two items; if there are more, a final row opens the full list.
const ITEMS_SHOWN = 2;

interface AttentionRow {
  key: string;
  icon: LucideIcon;
  bg: string;
  title: string;
  desc: string;
  href: string;
}

const TRANSACTION_REASON: Record<string, string> = {
  AMOUNT_MISMATCH: 'Amount does not match the price',
  DUPLICATE_PAYMENT: 'Paid twice for the same course',
};

function buildAttention(n: DashboardData['needsAttention']): AttentionRow[] {
  const rows: AttentionRow[] = [];
  const more = (key: string, icon: LucideIcon, bg: string, count: number, noun: string, href: string) => {
    if (count > ITEMS_SHOWN) {
      rows.push({ key: `${key}-more`, icon, bg, title: `${count - ITEMS_SHOWN} more ${noun}`, desc: 'See the full list', href });
    }
  };

  n.items.transactions.slice(0, ITEMS_SHOWN).forEach((t) =>
    rows.push({
      key: `tx-${t.orderRef}`, icon: CreditCard, bg: 'bg-butter',
      title: `${t.learner}: ${t.course}`,
      desc: (t.reason && TRANSACTION_REASON[t.reason]) || 'Payment to review',
      href: `/finance/transactions?order=${encodeURIComponent(t.orderRef)}`,
    })
  );
  more('tx', CreditCard, 'bg-butter', n.counts.transactionsNeedingReview, 'payments to review', '/finance/transactions');

  n.items.certificates.slice(0, ITEMS_SHOWN).forEach((c) =>
    rows.push({
      key: `cert-${c.certificateNumber}`, icon: Award, bg: 'bg-butter',
      title: `${c.learner}: ${c.course}`,
      desc: 'Certificate could not be created',
      href: `/admin/certificates?search=${encodeURIComponent(c.certificateNumber)}`,
    })
  );
  more('cert', Award, 'bg-butter', n.counts.certificatesNeedingAttention, 'certificates to fix', '/admin/certificates');

  n.items.pendingReviews.slice(0, ITEMS_SHOWN).forEach((r) =>
    rows.push({
      key: `review-${r.id}`, icon: MessageSquareText, bg: 'bg-lavender',
      title: `${r.rating} star review of ${r.course}`,
      desc: `From ${r.learner}, waiting for approval`,
      href: `/admin/reviews?status=PENDING&review=${encodeURIComponent(r.id)}`,
    })
  );
  more('review', MessageSquareText, 'bg-lavender', n.counts.pendingReviews, 'reviews to moderate', '/admin/reviews?status=PENDING');

  n.items.draftCourses.slice(0, ITEMS_SHOWN).forEach((c) =>
    rows.push({ key: `draft-${c.id}`, icon: FilePen, bg: 'bg-tint-strong', title: c.title, desc: 'Draft, finish and publish', href: `/admin/courses/${c.id}/edit` })
  );
  more('draft', FilePen, 'bg-tint-strong', n.counts.draftCourses, 'draft courses', '/admin/courses?status=Draft');

  n.items.coursesWithoutThumbnail.slice(0, ITEMS_SHOWN).forEach((c) =>
    rows.push({ key: `thumb-${c.id}`, icon: ImageOff, bg: 'bg-tint-strong', title: c.title, desc: 'Add a thumbnail', href: `/admin/courses/${c.id}/edit` })
  );
  more('thumb', ImageOff, 'bg-tint-strong', n.counts.coursesWithoutThumbnail, 'courses without an image', '/admin/courses');

  return rows;
}

interface KpiCardProps {
  label: string;
  value: string;
  sub: React.ReactNode;
  pill?: React.ReactNode;
  bg: string;
}

function KpiCard({ label, value, sub, pill, bg }: KpiCardProps) {
  return (
    <div className={cn('rounded-card px-5 py-[18px]', bg)}>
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

// useDateRangeParams reads the URL, so the page needs a Suspense boundary.
export default function AdminDashboardPage() {
  return (
    <Suspense fallback={null}>
      <AdminDashboardContent />
    </Suspense>
  );
}

function AdminDashboardContent() {
  const { user } = useAuth();
  const [range, setRange] = useDateRangeParams('30d');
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
        const res = await apiGet<DashboardData>(`/api/admin/dashboard?${new URLSearchParams({ from: range.from, to: range.to })}`);
        if (active) setData(res.data);
      } catch {
        if (active) setError('We couldn’t load the dashboard.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, [fetchKey, range.from, range.to]);

  const chartData = useMemo(
    () => (data?.chart.points ?? []).map((p) => ({ ...p, label: formatDayMonth(p.start) })),
    [data],
  );

  const firstName = user?.name?.split(' ')[0] ?? '';

  if (error) {
    return <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />;
  }

  const kpis = data?.kpis;
  const delta = kpis?.revenueDeltaPercent;
  const attention = data ? buildAttention(data.needsAttention) : [];

  return (
    <div>
      {/* Header */}
      <div className="flex justify-between items-end gap-4 flex-wrap">
        <div>
          <div className="text-sm text-subtle font-semibold min-h-5">
            {formatWeekdayDate(now)}
          </div>
          <h1 className="mt-1 text-[32px] tracking-[-0.03em] font-extrabold">
            {greeting(now)}{firstName ? `, ${firstName}` : ''}
          </h1>
        </div>
        {/* Below sm the two controls stack, each full width; from sm up they sit side by side. */}
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <DateRangePicker value={range} onChange={setRange} className="w-full sm:w-auto min-w-0 justify-start" />
          <Link
            href="/admin/courses/create"
            className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-full sm:w-auto justify-center')}
          >
            <Plus className="h-4 w-4" strokeWidth={3} /> New course
          </Link>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid gap-3.5 mt-[22px]" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {isLoading || !kpis ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[118px] rounded-card" />)
        ) : (
          <>
            <KpiCard
              bg="bg-tint-strong"
              label="Revenue"
              value={formatPrice(kpis.revenue, { cents: true })}
              sub={`Previous period ${formatPrice(kpis.revenuePrevious, { cents: true })}`}
              pill={
                delta === null || delta === undefined ? (
                  <WhitePill className="text-subtle">n/a</WhitePill>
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
              pill={<WhitePill>{PRESET_LABELS[range.preset]}</WhitePill>}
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
              value={String(kpis.activeLearners)}
              pill={<WhitePill>{PRESET_LABELS[range.preset]}</WhitePill>}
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
              <div className="text-[13px] text-subtle">{formatRangeValue(range)} · paid and free, by {data?.chart.granularity ?? "day"}</div>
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
                  <CartesianGrid vertical={false} stroke="var(--color-chip)" />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                    tick={{ fontSize: 11, fill: 'var(--color-faint)' }}
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--color-faint)' }} />
                  <Tooltip
                    cursor={{ fill: 'var(--color-off)' }}
                    contentStyle={{ borderRadius: 12, border: '1px solid #E2E9F3', fontSize: 12 }}
                    labelFormatter={(l) => (data?.chart.granularity === "week" ? `Week of ${l}` : String(l))}
                  />
                  <Bar dataKey="free" name="Free" stackId="e" fill="var(--color-tint-mid)" radius={[0, 0, 4, 4]} />
                  <Bar dataKey="paid" name="Paid" stackId="e" fill="var(--color-accent)" radius={[4, 4, 0, 0]} />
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
                  <span className="size-[34px] rounded-[10px] bg-white grid place-items-center shrink-0">
                    <a.icon className="h-4 w-4 text-ink" aria-hidden="true" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm truncate">{a.title}</div>
                    <div className="text-xs text-muted truncate">{a.desc}</div>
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
              className="grid gap-3 px-5 py-[9px] bg-off text-[11px] font-bold tracking-[.08em] text-faint grid-cols-[minmax(0,1fr)_64px_84px] sm:grid-cols-[minmax(220px,1fr)_90px_100px_70px_120px] sm:min-w-[640px]"
            >
              <span>COURSE</span><span>ENROLLED</span><span>REVENUE</span><span className="hidden sm:inline">RATING</span><span className="hidden sm:inline">COMPLETION</span>
            </div>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="px-5 py-3 border-t border-hairline sm:min-w-[640px]"><Skeleton className="h-[30px] w-full" /></div>
              ))
            ) : data && data.topCourses.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-subtle border-t border-hairline">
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
                    className="grid gap-3 px-5 py-2.5 border-t border-hairline items-center text-sm hover:bg-row-hover transition-colors grid-cols-[minmax(0,1fr)_64px_84px] sm:grid-cols-[minmax(220px,1fr)_90px_100px_70px_120px] sm:min-w-[640px]"
                  >
                    <div className="flex gap-2.5 items-center min-w-0">
                      <div className="relative w-10 h-[30px] rounded-lg overflow-hidden bg-tint-strong shrink-0">
                        {thumb && <Image src={thumb} alt="" fill sizes="40px" className="object-cover" />}
                      </div>
                      <span className="font-bold truncate">{c.title}</span>
                    </div>
                    <span>{c.enrolled}</span>
                    <span className="font-bold">{formatPrice(c.revenue, { cents: true })}</span>
                    <span className="hidden sm:flex items-center gap-1">
                      {c.ratingCount > 0 ? (
                        <><Star className="h-3.5 w-3.5 fill-star text-star" />{c.ratingAvg.toFixed(1)}</>
                      ) : (
                        <span className="text-faint">No ratings</span>
                      )}
                    </span>
                    <div className="hidden sm:flex items-center gap-2">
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
              <div key={i} className="px-5 py-2.5 border-t border-hairline"><Skeleton className="h-9 w-full" /></div>
            ))
          ) : data && data.recentEnrollments.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-subtle border-t border-hairline">No enrolments yet.</div>
          ) : (
            data?.recentEnrollments.map((e) => (
              <div key={e.id} className="flex items-center gap-3 px-5 py-2.5 border-t border-hairline">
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
