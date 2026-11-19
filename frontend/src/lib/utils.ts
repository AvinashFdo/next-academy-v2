import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teaches tailwind-merge our radius and shadow tokens, so `rounded-full` or `rounded-lg`
// passed to a component still replaces the token it sets (rounded-control, shadow-card...).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      rounded: [{ rounded: ['frame', 'card', 'control', 'control-sm'] }],
      shadow: [{ shadow: ['card', 'modal'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(amount: number, options?: { cents?: boolean }): string {
  const cents = options?.cents ?? false;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(amount);
}

// Short form for chart labels, e.g. "$12.4k".
export function formatPriceCompact(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount);
}

// Dates are always en-GB: "5 Nov 2026", "5 November 2026", "5 Nov 2026, 14:30".
// Each helper takes an ISO string or Date and returns `fallback` for an empty value.
type DateInput = string | Date | null | undefined;
const dateFormatter = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-GB', options);
  return (date: DateInput, fallback = 'Not available'): string => (date ? f.format(new Date(date)) : fallback);
};

export const formatDate = dateFormatter({ day: 'numeric', month: 'short', year: 'numeric' });
export const formatDateLong = dateFormatter({ day: 'numeric', month: 'long', year: 'numeric' });
export const formatDateTime = dateFormatter({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
// Variants for tight spaces and greetings.
export const formatDayMonth = dateFormatter({ day: 'numeric', month: 'short' });
export const formatMonthYear = dateFormatter({ month: 'long', year: 'numeric' });
export const formatWeekdayDate = dateFormatter({ weekday: 'long', day: 'numeric', month: 'long' });

// A payment amount with its currency: USD in the house format, anything else as a plain figure.
export function money(amount: number, currency: string): string {
  return currency === 'USD' ? formatPrice(amount, { cents: true }) : `${amount.toFixed(2)} ${currency}`;
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return `${str.slice(0, length)}...`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getImageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  return `${baseUrl}${path}`;
}

// Countdown colour by share of time left: green above 60%, amber from 60% down to 30%, red below 30%.
export type TimerTone = 'ok' | 'warn' | 'danger';
export function timerTone(remainingSeconds: number, totalSeconds: number): TimerTone {
  if (totalSeconds <= 0) return 'ok';
  const share = remainingSeconds / totalSeconds;
  return share > 0.6 ? 'ok' : share >= 0.3 ? 'warn' : 'danger';
}
