import {
  format,
  isAfter,
  isValid,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfYear,
  subDays,
} from 'date-fns';
import { enGB } from 'date-fns/locale';

// Date ranges travel as plain yyyy-mm-dd strings (in the URL, to the API), and
// as local-midnight Dates inside the picker. This file is the only place that
// converts between the two, so the rules below stay in one spot:
//   • weeks start on Monday, dates are UK style ("1 Sept – 24 Sept 2026")
//   • a range can never reach into the future
//   • "to" is inclusive (the API treats a bare date as the whole day)

export type DateRangePreset = 'month' | '30d' | 'year' | 'custom';

export interface DateRangeValue {
  preset: DateRangePreset;
  /** yyyy-mm-dd */
  from: string;
  /** yyyy-mm-dd, inclusive */
  to: string;
}

export const PRESET_LABELS: Record<DateRangePreset, string> = {
  month: 'This month',
  '30d': 'Last 30 days',
  year: 'This year',
  custom: 'Custom',
};

export const toIsoDate = (d: Date): string => format(d, 'yyyy-MM-dd');

export const fromIsoDate = (s: string | null | undefined): Date | undefined => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = parseISO(s);
  return isValid(d) ? d : undefined;
};

export const rangeForPreset = (
  preset: Exclude<DateRangePreset, 'custom'>,
  today: Date = new Date()
): { from: Date; to: Date } => {
  const to = startOfDay(today);
  if (preset === 'month') return { from: startOfMonth(to), to };
  if (preset === '30d') return { from: subDays(to, 29), to };
  return { from: startOfYear(to), to };
};

export const valueForPreset = (preset: Exclude<DateRangePreset, 'custom'>, today?: Date): DateRangeValue => {
  const { from, to } = rangeForPreset(preset, today);
  return { preset, from: toIsoDate(from), to: toIsoDate(to) };
};

// Reads whatever the URL holds and always returns something valid: unknown or
// malformed values fall back to the default preset instead of breaking the page.
export const resolveDateRange = (
  params: { preset?: string | null; from?: string | null; to?: string | null },
  fallback: Exclude<DateRangePreset, 'custom'> = 'month',
  today: Date = new Date()
): DateRangeValue => {
  const { preset } = params;
  if (preset === 'month' || preset === '30d' || preset === 'year') return valueForPreset(preset, today);

  if (preset === 'custom') {
    const from = fromIsoDate(params.from);
    const to = fromIsoDate(params.to);
    if (from && to && !isAfter(from, to) && !isAfter(to, startOfDay(today))) {
      return { preset: 'custom', from: toIsoDate(from), to: toIsoDate(to) };
    }
  }
  return valueForPreset(fallback, today);
};

const fmt = (d: Date, pattern: string) => format(d, pattern, { locale: enGB });

/** "1 Sept – 24 Sept 2026", "28 Dec 2025 – 3 Jan 2026" or "5 Sept 2026". */
export const formatRange = (from: Date | undefined, to: Date | undefined): string => {
  if (!from) return '';
  if (!to) return fmt(from, 'd MMM yyyy');
  if (toIsoDate(from) === toIsoDate(to)) return fmt(from, 'd MMM yyyy');
  if (from.getFullYear() === to.getFullYear()) return `${fmt(from, 'd MMM')} to ${fmt(to, 'd MMM yyyy')}`;
  return `${fmt(from, 'd MMM yyyy')} to ${fmt(to, 'd MMM yyyy')}`;
};

export const formatRangeValue = (value: DateRangeValue): string =>
  formatRange(fromIsoDate(value.from), fromIsoDate(value.to));

export const formatDay = (d: Date | undefined): string => (d ? fmt(d, 'd MMM yyyy') : 'Select a date');
