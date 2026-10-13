'use client';

import { MoreHorizontal } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface RowMenuItem {
  key: string;
  label: string;
  onSelect?: () => void;
  /** A disabled item stays visible; `reason` is shown under it (never a tooltip). */
  disabled?: boolean;
  reason?: string;
  tone?: 'default' | 'danger' | 'success';
  /** Nested choices (e.g. Change role ›). */
  children?: RowMenuItem[];
  /** Draw a divider above this item. */
  separatorBefore?: boolean;
}

interface RowMenuProps {
  items: RowMenuItem[];
  /** Accessible name, e.g. "Actions for Priya Nair". */
  label: string;
  className?: string;
}

const TONE: Record<NonNullable<RowMenuItem['tone']>, string> = {
  default: 'text-ink',
  danger: 'text-danger',
  success: 'text-success-text',
};

function ItemBody({ item }: { item: RowMenuItem }) {
  return (
    <span className="flex min-w-0 flex-col items-start gap-0.5 text-left">
      <span className={cn('text-sm font-semibold', item.disabled ? 'text-faint' : TONE[item.tone ?? 'default'])}>{item.label}</span>
      {item.disabled && item.reason && <span className="text-xs font-normal text-faint whitespace-normal">{item.reason}</span>}
    </span>
  );
}

// The ⋯ row menu: a 32px trigger, and disabled items that explain themselves.
export default function RowMenu({ items, label, className }: RowMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className={cn(buttonVariants({ variant: 'outline-light', size: 'icon-sm' }), className)}
        onClick={(e) => e.stopPropagation()}
      >
        <MoreHorizontal aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 min-w-64 rounded-[14px] p-1.5 shadow-[0_30px_60px_-30px_rgba(20,35,70,.4)]">
        {items.map((item) => (
          <div key={item.key}>
            {item.separatorBefore && <DropdownMenuSeparator />}
            {item.children ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={item.disabled} className="rounded-[10px] px-2.5 py-2">
                  <ItemBody item={item} />
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="min-w-44 rounded-[14px] p-1.5">
                  {item.children.map((child) => (
                    <DropdownMenuItem
                      key={child.key}
                      disabled={child.disabled}
                      onClick={child.onSelect}
                      className="rounded-[10px] px-2.5 py-2"
                    >
                      <ItemBody item={child} />
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : (
              <DropdownMenuItem disabled={item.disabled} onClick={item.onSelect} className="rounded-[10px] px-2.5 py-2">
                <ItemBody item={item} />
              </DropdownMenuItem>
            )}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
