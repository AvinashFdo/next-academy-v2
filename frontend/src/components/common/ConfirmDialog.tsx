'use client';

import { useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useOpenSession } from '@/hooks/useOpenSession';
import { cn } from '@/lib/utils';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** One line under the title (also read out by screen readers). */
  description?: string;
  /** Form fields, summaries and warnings between the header and footer. */
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  isLoading?: boolean;
  /** Disables the primary button (e.g. a required field is empty). */
  confirmDisabled?: boolean;
  /** The red primary button, for Remove, Delete, Revoke and other hard-to-undo actions. */
  destructive?: boolean;
  /**
   * For irreversible actions: the admin must type this exact text (e.g. the course
   * title) before the confirm button enables. Implies `destructive`.
   */
  typeToConfirm?: string;
  /** Small left-aligned text in the footer (e.g. the file that will be downloaded). */
  footerNote?: ReactNode;
  className?: string;
}

// The one confirmation dialog: header, body and footer, with Cancel and the primary
// action right-aligned. 22px radius and the 42% ink overlay come from the shared Dialog.
export default function ConfirmDialog(props: ConfirmDialogProps) {
  const { open, onOpenChange, title, description, children, cancelLabel = 'Cancel', isLoading = false, footerNote, className } = props;
  // Typed text lives in its own component, keyed by the opening, so it starts empty every time.
  const session = useOpenSession(open);

  return (
    <Dialog open={open} onOpenChange={(next) => !isLoading && onOpenChange(next)}>
      <DialogContent showCloseButton={false} className={cn('gap-0 p-0 sm:max-w-[520px]', className)}>
        <div className="border-b border-hairline px-[22px] py-5">
          <DialogTitle className="text-lg font-extrabold leading-snug tracking-[-0.02em] text-ink">{title}</DialogTitle>
          {description && <DialogDescription className="mt-1 text-sm text-subtle">{description}</DialogDescription>}
        </div>
        <ConfirmBody key={session} {...props} cancelLabel={cancelLabel} isLoading={isLoading} footerNote={footerNote}>
          {children}
        </ConfirmBody>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmBody({
  onOpenChange,
  children,
  confirmLabel = 'Confirm',
  cancelLabel,
  onConfirm,
  isLoading,
  confirmDisabled = false,
  destructive = false,
  typeToConfirm,
  footerNote,
}: ConfirmDialogProps & { cancelLabel: string; isLoading: boolean }) {
  const [typed, setTyped] = useState('');
  const matches = typeToConfirm === undefined || typed.trim() === typeToConfirm.trim();
  const danger = destructive || typeToConfirm !== undefined;
  const canConfirm = matches && !confirmDisabled && !isLoading;

  return (
    <div>
      {(children || typeToConfirm !== undefined) && (
        <div className="flex max-h-[60vh] flex-col gap-3.5 overflow-y-auto px-[22px] py-[18px]">
          {children}
          {typeToConfirm !== undefined && (
            <div className="grid gap-2">
              <label htmlFor="type-to-confirm" className="text-sm text-body">
                Type <strong className="break-words font-bold text-ink">{typeToConfirm}</strong> to confirm.
              </label>
              <Input
                id="type-to-confirm"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  // Enter confirms once the phrase matches.
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (canConfirm) onConfirm();
                  }
                }}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={isLoading}
              />
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-end gap-2.5 border-t border-hairline px-[22px] py-4">
        {footerNote && <div className="mr-auto min-w-0 truncate text-xs text-subtle">{footerNote}</div>}
        <Button type="button" variant="outline-light" onClick={() => onOpenChange(false)} disabled={isLoading}>
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={onConfirm}
          disabled={!canConfirm}
          className={cn(danger && 'bg-danger shadow-none hover:bg-danger/90')}
        >
          {isLoading && <Loader2 className="animate-spin" aria-hidden="true" />}
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
