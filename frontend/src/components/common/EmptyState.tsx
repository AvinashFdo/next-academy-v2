import { type ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    /** "outline" is the ink-bordered button used in admin tables. Default "primary". */
    variant?: 'primary' | 'outline';
  };
  /** Background of the icon tile, e.g. "bg-mint". Default is the light blue tile. */
  tileClassName?: string;
  /** Small grey line under the description (e.g. the active date range). */
  note?: ReactNode;
  className?: string;
}

// Icon tile, title, one line of explanation and an optional action. Used for
// every "nothing here" state (tables, tabs, lists).
export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  tileClassName,
  note,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center py-16 px-6',
        className
      )}
    >
      {Icon && (
        <div className={cn('mb-4 flex size-14 items-center justify-center rounded-[18px] bg-[#EFF6FF]', tileClassName)}>
          <Icon className="size-6 text-ink" aria-hidden="true" />
        </div>
      )}
      <h3 className="text-lg font-extrabold text-ink mb-1.5">{title}</h3>
      {description && (
        <p className="text-sm text-subtle max-w-[420px] text-pretty leading-[1.55]">{description}</p>
      )}
      {note && <p className="mt-3 text-xs text-faint">{note}</p>}
      {action && (
        <Button
          type="button"
          variant={action.variant === 'outline' ? 'outline' : 'primary'}
          onClick={action.onClick}
          className="mt-5"
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}
