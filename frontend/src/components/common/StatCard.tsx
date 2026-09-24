import { type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type StatCardTint = 'tint' | 'butter' | 'lavender' | 'mint';

const TINT_BG: Record<StatCardTint, string> = {
  tint: 'bg-tint-strong',
  butter: 'bg-butter',
  lavender: 'bg-lavender',
  mint: 'bg-mint',
};

interface StatCardProps {
  label: string;
  value: number | string;
  icon?: LucideIcon;
  tint?: StatCardTint;
  delta?: string; // e.g. "+12% vs last month"
  deltaTone?: 'positive' | 'negative' | 'neutral';
  isLoading?: boolean;
  className?: string;
}

export default function StatCard({
  label,
  value,
  icon: Icon,
  tint = 'tint',
  delta,
  deltaTone = 'neutral',
  isLoading,
  className,
}: StatCardProps) {
  if (isLoading) {
    return (
      <div className={cn('rounded-[28px] p-6', TINT_BG[tint], className)}>
        <div className="animate-pulse">
          <div className="flex items-center justify-between mb-5">
            <div className="h-3 w-24 rounded bg-white/50" />
            {Icon && <div className="h-8 w-8 rounded-full bg-white/50" />}
          </div>
          <div className="h-8 w-20 rounded bg-white/50" />
        </div>
      </div>
    );
  }

  return (
    <div className={cn('rounded-[28px] p-6', TINT_BG[tint], className)}>
      <div className="flex items-center justify-between mb-5">
        <span className="text-xs font-semibold uppercase tracking-wide text-subtle">{label}</span>
        {Icon && (
          <span className="flex size-8 items-center justify-center rounded-full bg-white/70 shrink-0">
            <Icon className="h-4 w-4 text-ink" />
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-2">
        <span className="text-[30px] font-extrabold text-ink leading-none tracking-tight">{value}</span>
        {delta && (
          <span
            className={cn(
              'shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-semibold',
              deltaTone === 'positive' && 'text-success-text',
              deltaTone === 'negative' && 'text-danger',
              deltaTone === 'neutral' && 'text-muted',
            )}
          >
            {delta}
          </span>
        )}
      </div>
    </div>
  );
}
