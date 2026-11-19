import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** Tailwind width class, e.g. "w-40" */
  widthClassName?: string;
  align?: 'left' | 'right' | 'center';
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyState?: ReactNode;
  /** Shows skeleton rows (or cards on a phone) in place of the data while it loads. */
  isLoading?: boolean;
  onRowClick?: (row: T) => void;
  /** Extra classes for a row, e.g. to highlight the selected one. */
  rowClassName?: (row: T) => string | undefined;
  /** Minimum row width in px before the table scrolls horizontally instead of squashing columns. */
  minWidth?: number;
}

export default function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyState,
  isLoading,
  onRowClick,
  rowClassName,
  minWidth = 720,
}: DataTableProps<T>) {
  // Flexible (no widthClassName) columns get a real minimum track size —
  // 'minmax(0,1fr)' lets a grid track shrink to 0 and squash its content
  // when the row is narrower than its natural content width, instead of
  // scrolling. `rowStyle` additionally pins the row to `minWidth` so the
  // whole table overflows (and scrolls) rather than compressing.
  const gridTemplate = columns.map((c) => c.widthClassName ? 'auto' : 'minmax(160px,1fr)').join(' ');
  const rowStyle = { gridTemplateColumns: gridTemplate, minWidth };

  // A plain string gets a padded line; an element (normally an EmptyState) is shown as it is.
  const empty =
    emptyState === undefined || typeof emptyState === 'string' ? (
      <div className="px-4 py-12 text-center text-sm text-muted">{emptyState ?? 'No results found.'}</div>
    ) : (
      emptyState
    );

  return (
    <div className="rounded-2xl border border-border bg-white overflow-hidden">
      {/* Phones: each row becomes a card (first column as the title, the row's
          actions top right, the other columns as label and value pairs), so
          nothing important sits off-screen behind a sideways swipe. */}
      <div className="md:hidden">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="border-t first:border-t-0 border-hairline p-4 flex flex-col gap-3">
              <div className="h-5 w-2/3 rounded bg-off animate-pulse" />
              <div className="h-4 w-1/2 rounded bg-off animate-pulse" />
            </div>
          ))
        ) : rows.length === 0 ? (
          empty
        ) : (
          rows.map((row) => {
            const [titleColumn, ...rest] = columns;
            const actionColumns = rest.filter((c) => c.header === '');
            const detailColumns = rest.filter((c) => c.header !== '');
            return (
              <div
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                className={cn(
                  'border-t first:border-t-0 border-hairline p-4 flex flex-col gap-3 text-sm text-body',
                  onRowClick && 'cursor-pointer active:bg-row-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
                  rowClassName?.(row),
                )}
              >
                <div className="min-w-0">{titleColumn.render(row)}</div>
                {detailColumns.length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                    {detailColumns.map((col) => (
                      <div key={col.key} className="min-w-0">
                        <dt className="text-[11px] font-semibold uppercase tracking-[.08em] text-faint">{col.header}</dt>
                        <dd className="mt-1 min-w-0 flex items-center">{col.render(row)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {actionColumns.length > 0 && (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3" onClick={(e) => e.stopPropagation()}>
                    {actionColumns.map((col) => (
                      <div key={col.key} className="flex items-center gap-2">{col.render(row)}</div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="overflow-x-auto hidden md:block">
        <div className="min-w-full">
          {/* Header row */}
          <div
            className="grid gap-x-3 bg-off text-[11px] font-semibold uppercase tracking-[.08em] text-faint"
            style={rowStyle}
          >
            {columns.map((col) => (
              <div
                key={col.key}
                className={cn(
                  'px-4 py-3 whitespace-nowrap',
                  col.align === 'right' && 'text-right',
                  col.align === 'center' && 'text-center',
                  col.widthClassName,
                )}
              >
                {col.header}
              </div>
            ))}
          </div>

          {/* Body rows */}
          {isLoading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="grid gap-x-3 border-t border-hairline"
                style={rowStyle}
              >
                {columns.map((col) => (
                  <div key={col.key} className={cn('px-4 py-3.5', col.widthClassName)}>
                    <div className="h-4 w-3/4 rounded bg-off animate-pulse" />
                  </div>
                ))}
              </div>
            ))
          ) : rows.length === 0 ? (
            empty
          ) : (
            rows.map((row) => (
              <div
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                // Clickable rows are reachable and operable from the keyboard too.
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                className={cn(
                  'grid gap-x-3 border-t border-hairline text-sm text-body transition-colors',
                  onRowClick && 'cursor-pointer hover:bg-row-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
                  rowClassName?.(row),
                )}
                style={rowStyle}
              >
                {columns.map((col) => (
                  <div
                    key={col.key}
                    className={cn(
                      'px-4 py-3.5 flex items-center min-w-0',
                      col.align === 'right' && 'justify-end text-right',
                      col.align === 'center' && 'justify-center text-center',
                      col.widthClassName,
                    )}
                  >
                    {col.render(row)}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
