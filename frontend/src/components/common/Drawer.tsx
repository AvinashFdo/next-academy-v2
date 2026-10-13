'use client';

import { type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Small uppercase label above the title, e.g. "ORDER". */
  eyebrow?: string;
  title: ReactNode;
  /** Plain-text description for screen readers. */
  description: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

// Right-hand detail sheet, 470px wide: header with a 32px close button, a
// scrolling body and an optional pinned footer.
export default function Drawer({ open, onOpenChange, eyebrow, title, description, children, footer, className }: DrawerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        className={cn('w-full gap-0 p-0 data-[side=right]:sm:max-w-[470px] bg-white shadow-[-30px_0_80px_-30px_rgba(20,35,70,.45)]', className)}
      >
        <div className="flex items-start gap-3 border-b border-[#EEF2F8] px-[22px] py-5">
          <div className="min-w-0 flex-1">
            {eyebrow && <div className="text-xs font-bold tracking-[.1em] text-faint uppercase">{eyebrow}</div>}
            <SheetTitle className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">{title}</SheetTitle>
            <SheetDescription className="sr-only">{description}</SheetDescription>
          </div>
          <SheetClose render={<Button variant="outline-light" size="icon-sm" aria-label="Close" className="touch-target shrink-0" />}>
            <X aria-hidden="true" />
          </SheetClose>
        </div>
        <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-[22px] py-[18px]">{children}</div>
        {footer && <div className="flex flex-col gap-2.5 border-t border-[#EEF2F8] px-[22px] py-4">{footer}</div>}
      </SheetContent>
    </Sheet>
  );
}
