import { cn } from '@/lib/utils';

interface ChipProps {
  label: string;
  active?: boolean;
  onClick?: () => void;
  /** md = 40px (default). sm = 32px, for dense sidebars. */
  size?: 'md' | 'sm';
  className?: string;
}

export default function Chip({ label, active, onClick, size = 'md', className }: ChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'box-border inline-flex items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors',
        size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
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
