'use client';

import { useState } from 'react';
import { useOpenSession } from '@/hooks/useOpenSession';
import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

interface TypeToConfirmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** The exact text the admin must type before the confirm button enables. */
  confirmPhrase: string;
  confirmLabel: string;
  onConfirm: () => void;
  isLoading?: boolean;
}

// For irreversible actions: the confirm button stays disabled until the admin
// has typed the exact phrase (e.g. the course title).
export default function TypeToConfirmModal({
  open,
  onOpenChange,
  title,
  description,
  confirmPhrase,
  confirmLabel,
  onConfirm,
  isLoading = false,
}: TypeToConfirmModalProps) {
  const session = useOpenSession(open);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!isLoading) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {/* The input state lives here so it resets each time the dialog opens. */}
        <ConfirmForm
          key={session}
          confirmPhrase={confirmPhrase}
          confirmLabel={confirmLabel}
          onConfirm={onConfirm}
          onCancel={() => onOpenChange(false)}
          isLoading={isLoading}
        />
      </DialogContent>
    </Dialog>
  );
}

function ConfirmForm({
  confirmPhrase,
  confirmLabel,
  onConfirm,
  onCancel,
  isLoading,
}: {
  confirmPhrase: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading: boolean;
}) {
  const [typed, setTyped] = useState('');
  const matches = typed.trim() === confirmPhrase.trim();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (matches && !isLoading) onConfirm();
      }}
      className="grid gap-2"
    >
      <label htmlFor="type-to-confirm" className="text-sm text-body">
        Type <strong className="font-bold text-ink break-words">{confirmPhrase}</strong> to confirm.
      </label>
      <Input
        id="type-to-confirm"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        disabled={isLoading}
      />
      <DialogFooter className="gap-2 sm:gap-0 mt-2">
        <Button type="button" variant="outline-light" onClick={onCancel} disabled={isLoading}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!matches || isLoading}
          className="bg-danger text-white hover:bg-danger/90 disabled:opacity-40"
        >
          {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
