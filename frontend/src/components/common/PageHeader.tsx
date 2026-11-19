import { cn } from '@/lib/utils';

interface PageHeaderProps {
  /** The page's one H1. */
  title: string;
  /** One line of context under the title: counts, a short hint. */
  description?: React.ReactNode;
  /** A small line above the title, e.g. today's date. */
  eyebrow?: React.ReactNode;
  /** The page's main actions (buttons), on the right; they drop below the title on a phone. */
  action?: React.ReactNode;
  className?: string;
}

// The standard header for admin and finance pages: title in the `heading-page`
// style, an optional one-line description, and actions on the right. Spacing below
// it is set by the page (usually mt-5 on the next block).
export default function PageHeader({ title, description, eyebrow, action, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {eyebrow && <div className="min-h-5 text-sm font-semibold text-subtle">{eyebrow}</div>}
        <h1 className="heading-page">{title}</h1>
        {description && <p className="mt-1 text-sm text-subtle">{description}</p>}
      </div>
      {action && <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">{action}</div>}
    </div>
  );
}
