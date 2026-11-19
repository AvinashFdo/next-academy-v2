'use client';

import { useRef } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: string;
  /** Optional count badge shown after the label. */
  count?: number;
  /** "warning" is the amber badge used for items that need attention (e.g. Needs review). */
  tone?: 'default' | 'warning';
}

interface SegmentedTabsProps<T extends string> {
  options: SegmentedTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  'aria-label': string;
  className?: string;
}

// Segmented tabs: a 40px container (3px padding + 1px border) holding 32px
// items, so the whole control lines up with SearchInput, Select and Button md
// on the same row. Left/Right/Home/End move between tabs.
export default function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  'aria-label': ariaLabel,
  className,
}: SegmentedTabsProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = index;
    if (e.key === 'ArrowRight') next = (index + 1) % options.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;
    else return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        // shrink-0: in a toolbar row the strip keeps its natural width (and wraps as
        // a whole to the next line) instead of squeezing into a stack of items.
        'box-border inline-flex min-h-10 max-w-full shrink-0 flex-wrap items-center gap-1 rounded-control border border-border-strong bg-white p-[3px]',
        className,
      )}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => { refs.current[index] = el; }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              'box-border inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-bold leading-none transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
              active ? 'bg-accent text-white' : 'text-muted hover:text-ink',
            )}
          >
            {option.label}
            {option.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-[7px] py-px text-[11px] font-extrabold leading-4',
                  option.tone === 'warning'
                    ? 'bg-sun text-butter-text'
                    : active
                      ? 'bg-white text-accent-deep'
                      : 'bg-off text-muted',
                )}
              >
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
