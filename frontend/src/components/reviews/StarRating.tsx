'use client';

import { useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

export const RATING_LABELS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'] as const;

/** Read-only stars. */
export function Stars({ rating, className, size = 'size-4' }: { rating: number; className?: string; size?: string }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className={cn('inline-flex items-center gap-0.5 text-star', className)}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className={size} fill={i < rating ? 'currentColor' : 'none'} aria-hidden="true" />
      ))}
    </span>
  );
}

// Five star buttons as a radio group. Arrow keys move and select, hover previews, and
// the label beside it reads "{n} out of 5 · {label}".
export function StarInput({
  value,
  onChange,
  disabled,
  size = 44,
  showLabel = true,
  describedBy,
  invalid,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
  size?: 44 | 48;
  showLabel?: boolean;
  describedBy?: string;
  invalid?: boolean;
}) {
  const [hover, setHover] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = hover || value;

  const move = (to: number) => {
    const n = Math.min(5, Math.max(1, to));
    onChange(n);
    refs.current[n - 1]?.focus();
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div
        role="radiogroup"
        aria-label="Your rating"
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className="-ml-1 flex"
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            ref={(el) => { refs.current[n - 1] = el; }}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n === 1 ? '' : 's'}, ${RATING_LABELS[n - 1]}`}
            tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(n)}
            onMouseEnter={() => setHover(n)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); move((value || 0) + 1); }
              else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); move((value || 2) - 1); }
            }}
            style={{ width: size, height: size }}
            className="grid place-items-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-accent/40 disabled:opacity-50"
          >
            <Star className={cn(size === 48 ? 'size-9' : 'size-8', 'transition-colors', n <= shown ? 'text-star' : 'text-[#CBD5E3]')} fill={n <= shown ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        ))}
      </div>
      {showLabel && (
        <span aria-live="polite" className="text-sm font-semibold text-body">
          {value ? `${value} out of 5 · ${RATING_LABELS[value - 1]}` : 'Select a rating'}
        </span>
      )}
    </div>
  );
}
