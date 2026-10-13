'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { resolveDateRange, type DateRangePreset, type DateRangeValue } from '@/lib/dateRange';

// Keeps a date range in the URL as ?preset=…&from=…&to=… so it survives a reload
// and can be shared. Other query parameters are left alone. The page using this
// hook must sit inside a <Suspense> boundary (useSearchParams requirement).
export function useDateRangeParams(
  fallback: Exclude<DateRangePreset, 'custom'> = 'month'
): [DateRangeValue, (next: DateRangeValue) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const preset = searchParams.get('preset');
  const from = searchParams.get('from');
  const to = searchParams.get('to');

  const value = useMemo(
    () => resolveDateRange({ preset, from, to }, fallback),
    [preset, from, to, fallback]
  );

  const setValue = useCallback(
    (next: DateRangeValue) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('preset', next.preset);
      // Presets are recomputed from today, so only a custom range stores dates.
      if (next.preset === 'custom') {
        params.set('from', next.from);
        params.set('to', next.to);
      } else {
        params.delete('from');
        params.delete('to');
      }
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [router, pathname, searchParams]
  );

  return [value, setValue];
}
