import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

// Loading states: skeletons for pages, tables and cards; spinners only inside buttons
// (and the one-moment session check in RequireAuth, before any layout exists).

type Variant = 'list' | 'cards' | 'form' | 'focus';

interface PageSkeletonProps {
  variant?: Variant;
  /** Leave out the title bar (when the page's own header is already on screen). */
  bare?: boolean;
  className?: string;
}

function Header() {
  return (
    <div className="space-y-2.5">
      <Skeleton className="h-8 w-48 rounded-control" />
      <Skeleton className="h-4 w-72 max-w-full rounded-md" />
    </div>
  );
}

/** A page-sized placeholder shaped like what is loading. */
export default function PageSkeleton({ variant = 'list', bare = false, className }: PageSkeletonProps) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className={cn(variant === 'focus' && 'min-h-screen bg-off', className)}>
      <span className="sr-only">Loading</span>
      <div className={cn(variant === 'focus' && 'focus-wrap py-8')}>
        {!bare && <Header />}
        {variant === 'list' && (
          <div className={cn('space-y-2.5', !bare && 'mt-6')}>
            <Skeleton className="h-10 w-full rounded-control" />
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-2xl" />
            ))}
          </div>
        )}
        {variant === 'cards' && (
          <div className={cn('grid gap-4 sm:grid-cols-2 lg:grid-cols-3', !bare && 'mt-6')}>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-44 rounded-card" />
            ))}
          </div>
        )}
        {variant === 'form' && (
          <div className={cn('grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]', !bare && 'mt-6')}>
            <div className="space-y-4">
              <Skeleton className="h-40 rounded-card" />
              <Skeleton className="h-64 rounded-card" />
            </div>
            <Skeleton className="h-56 rounded-card" />
          </div>
        )}
        {variant === 'focus' && (
          <div className="mt-6 space-y-4">
            <Skeleton className="h-52 rounded-frame" />
            <Skeleton className="h-72 rounded-frame" />
          </div>
        )}
      </div>
    </div>
  );
}

/** Rows inside a panel or dialog (purchase history, notification settings, a receipt). */
export function RowsSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className={cn('space-y-3 py-4', className)}>
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}
