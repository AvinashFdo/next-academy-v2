import { cn } from '@/lib/utils';

interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedControlOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /** 'light' (default): active = white card, per the design rules. 'accent': active = brand-blue. */
  variant?: 'light' | 'accent';
}

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
  variant = 'light',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      className={cn('inline-flex items-center gap-0.5 rounded-xl bg-off p-1', className)}
    >
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors',
              active
                ? variant === 'accent'
                  ? 'bg-accent text-white shadow-sm'
                  : 'bg-white text-ink shadow-sm'
                : 'text-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
