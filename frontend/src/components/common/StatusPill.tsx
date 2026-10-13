import { cn } from '@/lib/utils';

export type StatusPillStatus =
  | 'PUBLISHED' | 'PAID' | 'COMPLETED' | 'PASSED'
  | 'DRAFT' | 'REFUNDED' | 'HIDDEN'
  | 'UNPUBLISHED' | 'PENDING' | 'ARCHIVED' | 'REVOKED' | 'COMPLIMENTARY'
  | 'FAILED' | 'ABANDONED' | 'NEEDS_REVIEW' | 'NOT_ENROLLED'
  | 'FREE'
  | 'ADMIN'
  | 'FINANCE';

const STYLES: Record<StatusPillStatus, string> = {
  PUBLISHED: 'bg-mint text-success-text',
  PAID: 'bg-mint text-success-text',
  COMPLETED: 'bg-mint text-success-text',
  PASSED: 'bg-mint text-success-text',

  DRAFT: 'bg-[#EEF2F8] text-muted',
  REFUNDED: 'bg-[#EEF2F8] text-muted',
  HIDDEN: 'bg-[#EEF2F8] text-muted',
  ARCHIVED: 'bg-[#EEF2F8] text-muted',

  UNPUBLISHED: 'bg-warning-bg text-warning-text',
  PENDING: 'bg-warning-bg text-warning-text',

  FAILED: 'bg-danger-bg text-danger',
  // A checkout that was never paid: neutral, not an error.
  ABANDONED: 'bg-white text-subtle ring-1 ring-inset ring-border-strong',
  NEEDS_REVIEW: 'bg-sun text-[#5C3D00]',
  // Payment arrived but the learner was not enrolled (amount mismatch).
  NOT_ENROLLED: 'bg-warning-bg text-warning-text',
  REVOKED: 'bg-danger-bg text-danger',

  FREE: 'bg-tint text-accent',
  COMPLIMENTARY: 'bg-lavender text-[#4B3AA8]',

  ADMIN: 'bg-ink text-white',
  FINANCE: 'bg-lavender text-[#4B3AA8]',
};

const LABELS: Record<StatusPillStatus, string> = {
  PUBLISHED: 'Published',
  PAID: 'Paid',
  COMPLETED: 'Completed',
  PASSED: 'Passed',
  DRAFT: 'Draft',
  REFUNDED: 'Refunded',
  HIDDEN: 'Hidden',
  ARCHIVED: 'Archived',
  UNPUBLISHED: 'Unpublished',
  PENDING: 'Pending',
  FAILED: 'Failed',
  ABANDONED: 'Abandoned',
  NEEDS_REVIEW: 'Needs review',
  NOT_ENROLLED: 'Not enrolled',
  REVOKED: 'Revoked',
  FREE: 'Free',
  COMPLIMENTARY: 'Complimentary',
  ADMIN: 'Admin',
  FINANCE: 'Finance',
};

interface StatusPillProps {
  status: StatusPillStatus;
  label?: string;
  className?: string;
}

export default function StatusPill({ status, label, className }: StatusPillProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
        STYLES[status],
        className,
      )}
    >
      {label ?? LABELS[status]}
    </span>
  );
}
