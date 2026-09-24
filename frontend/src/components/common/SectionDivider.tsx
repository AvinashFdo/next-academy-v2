import { cn } from '@/lib/utils';

interface SectionDividerProps {
  /** Background colour of the angled panel, e.g. "bg-off" or "bg-tint" */
  className?: string;
}

/**
 * Absolutely-positioned angled panel used inside a `position: relative` section
 * to create the alternating-band look between big public sections.
 */
export default function SectionDivider({ className }: SectionDividerProps) {
  return <div className={cn('absolute inset-0 angled-divider', className)} />;
}
