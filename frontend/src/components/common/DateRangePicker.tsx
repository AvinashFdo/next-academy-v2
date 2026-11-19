'use client';

import { useState, useSyncExternalStore } from 'react';
import { CalendarDays, Check, ChevronDown } from 'lucide-react';
import { addMonths, startOfDay } from 'date-fns';
import { DayPicker, type DateRange } from 'react-day-picker';
import { enGB } from 'react-day-picker/locale';
import 'react-day-picker/style.css';
import { cn } from '@/lib/utils';
import {
  PRESET_LABELS,
  formatDay,
  formatRange,
  formatRangeValue,
  fromIsoDate,
  rangeForPreset,
  toIsoDate,
  type DateRangePreset,
  type DateRangeValue,
} from '@/lib/dateRange';
import { Button, buttonVariants } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

// Calendar geometry and colours from the mockup: 32 x 34 day cells, 10px
// selected-day radius, accent range colours.
export const RDP_VARS = {
  '--rdp-accent-color': 'var(--color-accent)',
  '--rdp-accent-background-color': 'var(--color-tint)',
  '--rdp-day-height': '34px',
  '--rdp-day-width': '32px',
  '--rdp-day_button-height': '34px',
  '--rdp-day_button-width': '32px',
  '--rdp-day_button-border-radius': '10px',
  '--rdp-months-gap': '22px',
  '--rdp-nav_button-height': '28px',
  '--rdp-nav_button-width': '28px',
  '--rdp-nav-height': '30px',
  fontSize: 13,
} as React.CSSProperties;

// Two months side by side only where there is room (640px and up); one month on a phone.
const WIDE = '(min-width: 640px)';
const subscribeWide = (notify: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};
const useIsWide = () =>
  useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);

const PRESETS: DateRangePreset[] = ['month', '30d', 'year', 'custom'];

interface DateRangePickerProps {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  className?: string;
}

interface Draft {
  preset: DateRangePreset;
  range: DateRange | undefined;
}

// Presets plus a two-month calendar: Monday start, no future dates, today
// ringed. Changes stay a draft until Apply, and Apply stays disabled until an
// end date exists. The trigger is a 40px control that lines up with SearchInput
// and Select. Keep the value in the URL with useDateRangeParams.
export default function DateRangePicker({ value, onChange, className }: DateRangePickerProps) {
  const today = startOfDay(new Date());
  const wide = useIsWide();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({ preset: value.preset, range: undefined });
  const [month, setMonth] = useState<Date>(today);

  const openWith = () => {
    const from = fromIsoDate(value.from);
    const to = fromIsoDate(value.to);
    setDraft({ preset: value.preset, range: from && to ? { from, to } : undefined });
    // Two months are shown, so start one month back to keep the end month visible.
    setMonth(addMonths(to ?? today, -1));
    setOpen(true);
  };

  const pickPreset = (preset: DateRangePreset) => {
    if (preset === 'custom') {
      setDraft((d) => ({ ...d, preset: 'custom' }));
      return;
    }
    const range = rangeForPreset(preset, today);
    setDraft({ preset, range });
    setMonth(addMonths(range.to, -1));
  };

  // First click starts a range, second completes it (either way round), a
  // third starts again. Any day click turns the preset into "Custom".
  const clickDay = (day: Date) => {
    setDraft((d) => {
      const r = d.range;
      if (!r?.from || r.to) return { preset: 'custom', range: { from: day, to: undefined } };
      return {
        preset: 'custom',
        range: day < r.from ? { from: day, to: r.from } : { from: r.from, to: day },
      };
    });
  };

  const complete = !!(draft.range?.from && draft.range?.to);
  const apply = () => {
    if (!draft.range?.from || !draft.range.to) return;
    onChange({ preset: draft.preset, from: toIsoDate(draft.range.from), to: toIsoDate(draft.range.to) });
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={(next) => (next ? openWith() : setOpen(false))}>
      <PopoverTrigger
        aria-label={`Date range: ${PRESET_LABELS[value.preset]} ${formatRangeValue(value)}`}
        className={cn(
          buttonVariants({ variant: 'outline-light', size: 'md' }),
          'font-semibold text-ink',
          open && 'border-accent',
          className,
        )}
      >
        <CalendarDays className="shrink-0 text-muted" aria-hidden="true" />
        <b className="shrink-0 font-bold">{PRESET_LABELS[value.preset]}</b>{" "}
        <span className="min-w-0 truncate text-muted">{formatRangeValue(value)}</span>
        <ChevronDown className="ml-auto shrink-0 text-faint sm:ml-0" aria-hidden="true" />
      </PopoverTrigger>

      <PopoverContent align="end" className="w-[700px] max-w-[calc(100vw-2rem)] lg:max-w-[calc(100vw-320px)] overflow-hidden">
        <div className="flex flex-col sm:flex-row">
          <div className="flex w-full sm:w-[168px] shrink-0 flex-row flex-wrap sm:flex-col gap-1 sm:gap-0.5 border-b sm:border-b-0 sm:border-r border-hairline bg-row-hover p-2.5 sm:p-3">
            {PRESETS.map((preset) => {
              const active = draft.preset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickPreset(preset)}
                  className={cn(
                    'flex items-center justify-between gap-1.5 rounded-[10px] px-[11px] py-[9px] text-left text-sm font-bold transition-colors',
                    active ? 'bg-tint text-accent-deep' : 'text-ink hover:bg-white',
                  )}
                >
                  {PRESET_LABELS[preset]}
                  {active && <Check className="size-4" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="min-w-0 flex-1 px-3 sm:px-[18px] py-3.5 flex flex-col items-center sm:items-stretch">
            {draft.preset === 'custom' && (
              <div className="mb-3.5 grid grid-cols-2 gap-2.5 self-stretch">
                {([
                  // The field being filled in gets the accent ring.
                  ['Start date', draft.range?.from, !draft.range?.from],
                  ['End date', draft.range?.to, !!draft.range?.from && !draft.range.to],
                ] as const).map(([label, date, active]) => (
                  <div key={label} className="flex flex-col gap-[5px] text-xs font-bold text-muted">
                    {label}
                    <span
                      className={cn(
                        'box-border flex h-10 items-center rounded-control border-[1.5px] px-3 text-sm font-semibold',
                        date ? 'text-ink' : 'text-faint',
                        active ? 'border-accent shadow-[0_0_0_3px_rgba(47,111,219,.15)]' : 'border-border-strong',
                      )}
                    >
                      {formatDay(date)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <DayPicker
              mode="range"
              numberOfMonths={wide ? 2 : 1}
              weekStartsOn={1}
              locale={enGB}
              selected={draft.range}
              onDayClick={clickDay}
              month={month}
              onMonthChange={setMonth}
              endMonth={today}
              disabled={{ after: today }}
              // Set on the calendar's own root: it declares these variables
              // itself, so values set on a wrapper would be overridden.
              style={RDP_VARS}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-t border-hairline px-4 py-3">
          <div className="flex-1 text-[13px] text-muted">
            {complete ? (
              <>
                Showing <b className="text-ink">{formatRange(draft.range?.from, draft.range?.to)}</b>
              </>
            ) : (
              'Choose an end date'
            )}
          </div>
          <Button type="button" variant="outline-light" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="button" variant="primary" size="sm" onClick={apply} disabled={!complete}>
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
