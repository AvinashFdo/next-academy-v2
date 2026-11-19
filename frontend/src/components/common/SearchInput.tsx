import { forwardRef, type InputHTMLAttributes } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Required: a search field has no visible label, so it needs an accessible name. */
  'aria-label': string;
  /** Classes for the outer box, for flex sizing only (e.g. "flex-1 min-w-60"). Never set a height. */
  className?: string;
}

// The one search field: 40px high, 1px border-strong, 11px radius, icon inside.
// Height is fixed on the box (never padding) so it lines up with Button md,
// Select and the date-range trigger on the same row. The wrapper gets the focus
// ring because the native input is borderless.
const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { className, ...props },
  ref
) {
  return (
    <div
      className={cn(
        'box-border flex h-10 items-center gap-2 rounded-control border border-border-strong bg-white px-3 transition-colors focus-within:border-accent',
        className,
      )}
    >
      <Search className="size-4 shrink-0 text-faint" aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        autoComplete="off"
        className="min-w-0 flex-1 border-none bg-transparent text-sm text-ink outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
    </div>
  );
});

export default SearchInput;
