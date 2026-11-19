import { cn } from '@/lib/utils';

interface ProgressBarProps {
  value: number; // 0-100
  className?: string;
  trackClassName?: string;
  size?: 'sm' | 'md';
  /** What is progressing, for screen readers ("Course progress"). */
  label?: string;
}

export default function ProgressBar({ value, className, trackClassName, size = 'md', label = 'Progress' }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const isComplete = clamped >= 100;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        'w-full rounded-full bg-track overflow-hidden',
        size === 'sm' ? 'h-1.5' : 'h-2',
        trackClassName,
      )}
    >
      <div
        className={cn(
          'h-full rounded-full transition-all duration-300',
          isComplete ? 'bg-success' : 'bg-accent',
          className,
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
