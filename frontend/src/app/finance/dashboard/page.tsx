'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { downloadCsv, toCsv } from '@/lib/csv';
import { cn, formatPrice, formatPriceCompact } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface Summary {
  revenueThisMonth: number;
  revenueYtd: number;
  revenuePrevYtd: number;
  yoyChangePercent: number | null;
  grossRevenueThisMonth: number;
  grossRevenueYtd: number;
  refundAmountThisMonth: number;
  refundAmount: number;
  refundCount: number;
  transactionCount: number;
}

interface MonthRow {
  month: number;
  gross: number;
  refunds: number;
  revenue: number; // net of refunds
}

interface CourseRevenue {
  courseId: string;
  courseTitle: string;
  revenue: number; // net of refunds
  count: number;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MAX_COURSES = 8;

export default function FinanceDashboardPage() {
  const currentYear = new Date().getFullYear();
  const years = useMemo(() => Array.from({ length: 5 }, (_, i) => currentYear - i), [currentYear]);

  const [year, setYear] = useState(currentYear);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [months, setMonths] = useState<MonthRow[]>([]);
  const [courses, setCourses] = useState<CourseRevenue[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [s, m, c] = await Promise.all([
          apiGet<Summary>(`/api/finance/summary?year=${year}`),
          apiGet<{ months: MonthRow[] }>(`/api/finance/revenue/monthly?year=${year}`),
          apiGet<{ courses: CourseRevenue[] }>(`/api/finance/revenue/by-course?year=${year}`),
        ]);
        if (!active) return;
        setSummary(s.data);
        setMonths(m.data.months);
        setCourses(c.data.courses);
      } catch {
        if (active) setError('We couldn’t load the finance figures.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, [year, fetchKey]);

  const exportReport = () => {
    if (!summary) return;
    const rows: (string | number)[][] = [
      [`Finance report ${year}`],
      [],
      ['Summary', 'Amount (USD)'],
      ['Net revenue this month', summary.revenueThisMonth],
      [`Net revenue ${year}`, summary.revenueYtd],
      [`Gross revenue ${year}`, summary.grossRevenueYtd],
      [`Refunds ${year}`, summary.refundAmount],
      [`Payments ${year}`, summary.transactionCount],
      [`Refund count ${year}`, summary.refundCount],
      [],
      ['Month', 'Gross', 'Refunds', 'Net'],
      ...months.map((m) => [MONTH_LABELS[m.month - 1], m.gross, m.refunds, m.revenue]),
      [],
      ['Course', 'Payments', 'Net revenue'],
      ...courses.map((c) => [c.courseTitle, c.count, c.revenue]),
    ];
    downloadCsv(`finance-report-${year}.csv`, toCsv(rows));
  };

  // Bars scale to the biggest month. The current month is highlighted for the
  // current year; for earlier years the strongest month is.
  const maxMonth = Math.max(0, ...months.map((m) => m.revenue));
  const highlightMonth =
    year === currentYear
      ? new Date().getMonth() + 1
      : (months.reduce<MonthRow | null>((best, m) => (!best || m.revenue > best.revenue ? m : best), null)?.month ?? 0);
  const yearHasRevenue = months.some((m) => m.gross > 0 || m.refunds > 0);

  const maxCourse = Math.max(0, ...courses.map((c) => c.revenue));
  const shownCourses = courses.slice(0, MAX_COURSES);

  const yoy = summary?.yoyChangePercent;
  const kpis = summary
    ? [
        {
          label: 'Net revenue this month',
          value: formatPrice(summary.revenueThisMonth, { cents: true }),
          note: new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date()),
          bg: 'bg-tint-strong',
        },
        {
          label: `Net revenue ${year}`,
          value: formatPrice(summary.revenueYtd, { cents: true }),
          pill: yoy == null ? null : `${yoy > 0 ? '+' : ''}${yoy}% vs ${year - 1}`,
          pillTone: yoy == null ? '' : yoy >= 0 ? 'text-success-text' : 'text-danger',
          note: 'After refunds',
          bg: 'bg-mint',
        },
        {
          label: `Gross revenue ${year}`,
          value: formatPrice(summary.grossRevenueYtd, { cents: true }),
          note: `${summary.transactionCount.toLocaleString('en-GB')} payment${summary.transactionCount !== 1 ? 's' : ''}`,
          bg: 'bg-butter',
        },
        {
          label: `Refunds ${year}`,
          value: formatPrice(summary.refundAmount, { cents: true }),
          note: `${summary.refundCount.toLocaleString('en-GB')} refund${summary.refundCount !== 1 ? 's' : ''}`,
          bg: 'bg-lavender',
        },
      ]
    : [];

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Finance overview</h1>
          <p className="text-sm text-subtle mt-1">Read-only for Finance users · payments via Stripe</p>
        </div>
        <div className="flex gap-2">
          <Select
            value={String(year)}
            onValueChange={(v) => v && setYear(Number(v))}
            items={years.map((y) => ({ value: String(y), label: String(y) }))}
          >
            <SelectTrigger className="h-10 min-w-24 bg-white" aria-label="Year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" onClick={exportReport} disabled={!summary || isLoading}>
            <Download className="h-4 w-4" />
            Export report
          </Button>
        </div>
      </div>

      {error ? (
        <div className="mt-5 rounded-2xl border border-border bg-white py-14 text-center">
          <p className="text-sm text-muted">{error}</p>
          <Button type="button" variant="outline-light" className="mt-3" onClick={() => setFetchKey((k) => k + 1)}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <div className="grid gap-3.5 mt-5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
            {isLoading || !summary
              ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[112px] rounded-[22px]" />)
              : kpis.map((k) => (
                  <div key={k.label} className={cn('rounded-[22px] px-5 py-[18px]', k.bg)}>
                    <div className="flex justify-between items-start gap-2">
                      <span className="text-[13px] font-bold text-body">{k.label}</span>
                      {k.pill && (
                        <span className={cn('shrink-0 rounded-full bg-white px-2 py-[3px] text-xs font-bold', k.pillTone)}>
                          {k.pill}
                        </span>
                      )}
                    </div>
                    <div className="text-[30px] font-extrabold tracking-[-0.02em] mt-3.5 leading-none tabular-nums">{k.value}</div>
                    <div className="text-xs text-subtle mt-2">{k.note}</div>
                  </div>
                ))}
          </div>

          <div className="flex gap-3.5 mt-3.5 flex-wrap">
            <section className="flex-[2_1_520px] min-w-0 bg-white border border-[#E4EAF2] rounded-[22px] px-[22px] py-5">
              <h2 className="font-extrabold text-[17px]">Monthly revenue</h2>
              <p className="text-[13px] text-subtle">Net of refunds</p>
              {isLoading ? (
                <Skeleton className="h-[220px] mt-[18px] rounded-xl" />
              ) : !yearHasRevenue ? (
                <div className="h-[220px] mt-[18px] grid place-items-center text-sm text-subtle">
                  No revenue recorded for {year}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <div className="min-w-[460px]">
                    <div className="h-[220px] flex items-end gap-3 mt-[18px] border-b border-[#EEF2F8]">
                      {months.map((m) => {
                        const heightPct = maxMonth > 0 ? Math.max(0, (m.revenue / maxMonth) * 100) : 0;
                        return (
                          <div key={m.month} className="flex-1 flex flex-col justify-end items-center h-full gap-1.5">
                            <span className="text-[11px] font-bold text-body whitespace-nowrap tabular-nums">
                              {m.revenue === 0 ? '' : formatPriceCompact(m.revenue)}
                            </span>
                            <div
                              className={cn(
                                'w-full rounded-t-lg rounded-b-[3px]',
                                m.month === highlightMonth ? 'bg-accent' : 'bg-tint-mid',
                              )}
                              style={{ height: `${heightPct}%`, minHeight: m.revenue > 0 ? 3 : 0 }}
                              title={`${MONTH_LABELS[m.month - 1]}: ${formatPrice(m.revenue, { cents: true })} net`}
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex gap-3 mt-2">
                      {months.map((m) => (
                        <span key={m.month} className="flex-1 text-center text-[11px] text-faint">
                          {MONTH_LABELS[m.month - 1]}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="flex-[1_1_300px] min-w-0 bg-white border border-[#E4EAF2] rounded-[22px] px-[22px] py-5">
              <h2 className="font-extrabold text-[17px]">Revenue by course</h2>
              <p className="text-[13px] text-subtle">{year}, net of refunds</p>
              {isLoading ? (
                <div className="flex flex-col gap-3.5 mt-4">
                  {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9 rounded-lg" />)}
                </div>
              ) : shownCourses.length === 0 ? (
                <p className="mt-6 text-sm text-subtle">No course revenue recorded for {year}.</p>
              ) : (
                <div className="flex flex-col gap-3.5 mt-4">
                  {shownCourses.map((c) => (
                    <div key={c.courseId}>
                      <div className="flex justify-between gap-3 text-[13px]">
                        <span className="font-semibold truncate" title={c.courseTitle}>{c.courseTitle}</span>
                        <b className="tabular-nums shrink-0">{formatPrice(c.revenue)}</b>
                      </div>
                      <div className="h-[7px] rounded-full bg-[#EEF3FA] mt-1.5 overflow-hidden">
                        <div
                          className="h-full bg-accent rounded-full"
                          style={{ width: `${maxCourse > 0 ? Math.max(0, (c.revenue / maxCourse) * 100) : 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  {courses.length > MAX_COURSES && (
                    <p className="text-xs text-subtle">
                      +{courses.length - MAX_COURSES} more in the exported report
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
