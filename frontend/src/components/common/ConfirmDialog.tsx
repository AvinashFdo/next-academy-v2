'use client';

import { type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** One line under the title (also read out by screen readers). */
  description: string;
  /** Form fields, summaries and warnings between the header and footer. */
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  isLoading?: boolean;
  /** Disables the primary button (e.g. a required field is empty). */
  confirmDisabled?: boolean;
  /** "danger" is the red primary button used by Revoke and Remove. */
  tone?: 'default' | 'danger';
  /** Small left-aligned text in the footer (e.g. the file that will be downloaded). */
  footerNote?: ReactNode;
  className?: string;
}

// Header / body / footer dialog with Cancel and the primary action right-aligned.
// 22px radius and the 42% ink overlay come from the shared Dialog.
export default function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  isLoading = false,
  confirmDisabled = false,
  tone = 'default',
  footerNote,
  className,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !isLoading && onOpenChange(next)}>
      <DialogContent showCloseButton={false} className={cn('gap-0 p-0 sm:max-w-[520px]', className)}>
        <div className="border-b border-[#EEF2F8] px-[22px] py-5">
          <DialogTitle className="text-lg font-extrabold leading-snug tracking-[-0.02em] text-ink">{title}</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-subtle">{description}</DialogDescription>
        </div>
        {children && <div className="flex max-h-[60vh] flex-col gap-3.5 overflow-y-auto px-[22px] py-[18px]">{children}</div>}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#EEF2F8] px-[22px] py-4">
          {footerNote && <div className="mr-auto min-w-0 truncate text-xs text-subtle">{footerNote}</div>}
          <Button type="button" variant="outline-light" onClick={() => onOpenChange(false)} disabled={isLoading}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={onConfirm}
            disabled={isLoading || confirmDisabled}
            className={cn(tone === 'danger' && 'bg-danger shadow-none hover:bg-danger/90')}
          >
            {isLoading && <Loader2 className="animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
