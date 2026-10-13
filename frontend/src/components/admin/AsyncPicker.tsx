'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, Loader2, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PickerOption {
  id: string;
  label: string;
  description?: string;
  /** Courses only: lets a form warn that the chosen course is a paid one. */
  isPaid?: boolean;
}

interface AsyncPickerProps {
  label: string;
  placeholder: string;
  value: PickerOption | null;
  onChange: (option: PickerOption | null) => void;
  /** Called with the typed text (debounced); return at most a screenful of matches. */
  search: (query: string) => Promise<PickerOption[]>;
  disabled?: boolean;
  emptyText?: string;
  /** Keep the label for screen readers only (e.g. when used as a toolbar filter). */
  hideLabel?: boolean;
}

// A searchable picker for lists that are too long to preload (learners,
// courses). Nothing is capped client-side: the server does the searching, so
// any learner or course can be found by typing a few letters.
export default function AsyncPicker({
  label,
  placeholder,
  value,
  onChange,
  search,
  disabled,
  emptyText = 'No matches',
  hideLabel,
}: AsyncPickerProps) {
  const inputId = useId();
  const listId = `${inputId}-list`;
  const containerRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<PickerOption[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  // Debounced server search whenever the list is open.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const result = await search(query.trim());
        if (!cancelled) {
          setOptions(result);
          setActive(0);
        }
      } catch {
        if (!cancelled) setOptions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, search]);

  // Close when clicking elsewhere.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const choose = (option: PickerOption) => {
    onChange(option);
    setOpen(false);
    setQuery('');
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && open && options[active]) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === 'Escape' && open) {
      // Close the list without also closing a surrounding dialog.
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={inputId} className={cn('block text-sm font-semibold text-ink mb-1.5', hideLabel && 'sr-only')}>
        {label}
      </label>

      {value ? (
        <div className="flex items-center gap-2 rounded-xl border-[1.5px] border-border-strong bg-white px-3 py-2">
          <Check className="h-4 w-4 text-success-text shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-ink truncate">{value.label}</div>
            {value.description && <div className="text-xs text-subtle truncate">{value.description}</div>}
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            disabled={disabled}
            aria-label={`Clear ${label.toLowerCase()}`}
            className="shrink-0 size-7 grid place-items-center rounded-lg text-subtle hover:bg-off hover:text-ink transition-colors disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-faint pointer-events-none" aria-hidden="true" />
          <input
            id={inputId}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            autoComplete="off"
            value={query}
            disabled={disabled}
            placeholder={placeholder}
            onFocus={() => setOpen(true)}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
            onKeyDown={onKeyDown}
            className="h-10 w-full rounded-xl border-[1.5px] border-border-strong bg-white pl-9 pr-9 text-sm outline-none focus:border-accent disabled:opacity-60"
          />
          {loading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-faint" aria-hidden="true" />}
        </div>
      )}

      {open && !value && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-xl border border-border bg-white p-1 shadow-[0_30px_60px_-30px_rgba(20,35,70,.4)]"
        >
          {!loading && options.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-subtle">{emptyText}</li>
          ) : (
            options.map((o, i) => (
              <li
                key={o.id}
                role="option"
                aria-selected={i === active}
                onPointerDown={(e) => { e.preventDefault(); choose(o); }}
                onMouseEnter={() => setActive(i)}
                className={cn('cursor-pointer rounded-lg px-3 py-2', i === active && 'bg-tint')}
              >
                <div className="text-sm font-semibold text-ink truncate">{o.label}</div>
                {o.description && <div className="text-xs text-subtle truncate">{o.description}</div>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
