import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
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
        <div className="h-12 w-12 rounded-2xl bg-[#EFF6FF] flex items-center justify-center mb-4">
          <Icon className="h-6 w-6 text-[#2563EB]" />
        </div>
      )}
      <h3 className="text-base font-semibold text-[#0D0F1F] mb-1">{title}</h3>
      {description && (
        <p className="text-sm text-[#475569] max-w-sm mb-6">{description}</p>
      )}
      {action && (
        <button
          onClick={action.onClick}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-[#2563EB] text-white font-medium text-sm hover:bg-[#1D4ED8] transition-colors"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
