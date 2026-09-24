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
  isLoading?: boolean;
  onRowClick?: (row: T) => void;
}

export default function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyState,
  isLoading,
  onRowClick,
}: DataTableProps<T>) {
  const gridTemplate = columns.map((c) => c.widthClassName ? undefined : '1fr').join(' ');

  return (
    <div className="rounded-2xl border border-border bg-white overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-full">
          {/* Header row */}
          <div
            className="grid bg-off text-[11px] font-semibold uppercase tracking-[.08em] text-faint"
            style={{ gridTemplateColumns: columns.map((c) => c.widthClassName ? 'auto' : 'minmax(0,1fr)').join(' ') || gridTemplate }}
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
                className="grid border-t border-[#EEF2F8]"
                style={{ gridTemplateColumns: columns.map((c) => c.widthClassName ? 'auto' : 'minmax(0,1fr)').join(' ') || gridTemplate }}
              >
                {columns.map((col) => (
                  <div key={col.key} className={cn('px-4 py-3.5', col.widthClassName)}>
                    <div className="h-4 w-3/4 rounded bg-off animate-pulse" />
                  </div>
                ))}
              </div>
            ))
          ) : rows.length === 0 ? (
            <div className="px-4 py-12 text-center text-sm text-muted">
              {emptyState ?? 'No results found.'}
            </div>
          ) : (
            rows.map((row) => (
              <div
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'grid border-t border-[#EEF2F8] text-sm text-body transition-colors',
                  onRowClick && 'cursor-pointer hover:bg-[#FAFBFD]',
                )}
                style={{ gridTemplateColumns: columns.map((c) => c.widthClassName ? 'auto' : 'minmax(0,1fr)').join(' ') || gridTemplate }}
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
