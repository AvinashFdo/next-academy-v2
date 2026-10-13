import { cn } from '@/lib/utils';

interface ChipProps {
  label: string;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

export default function Chip({ label, active, onClick, className }: ChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'box-border inline-flex h-10 items-center justify-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors',
        active
          ? 'bg-ink text-white'
          : 'bg-transparent text-ink border-[1.5px] border-border-strong hover:bg-off',
        className,
      )}
    >
      {label}
    </button>
  );
}
