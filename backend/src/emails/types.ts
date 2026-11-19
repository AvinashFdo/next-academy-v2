import type { Block } from './blocks';
import type { MdText } from './markup';

/** Fields every template has. `supportEmail` is added by renderEmail. */
export interface Recipient {
  /** Falls back to "there" (use firstNameOf). */
  firstName: string;
  email: string;
}

/** What a template function receives: its data plus the support address. */
export type WithContext<D> = D & { supportEmail: string };

/** A file sent inside the email and referenced from its HTML as <img src="cid:...">. */
export interface EmailAttachment {
  filename: string;
  content: Buffer;
  cid: string;
  contentType: string;
}

export interface TemplateDef<D> {
  subject(d: WithContext<D>): string;
  preheader(d: WithContext<D>): string;
  /** The footer's "why you are getting this" line. */
  why(d: WithContext<D>): MdText;
  blocks(d: WithContext<D>): Block[];
  /** Send from the alerts address instead of the normal one. */
  from?: 'alerts';
  /** Inline images (CID) the HTML refers to. */
  attachments?(d: WithContext<D>): EmailAttachment[];
}

export type Course = { courseTitle: string; courseMeta: string; courseImageUrl?: string | null; learnUrl: string };

export type CardInfo = { cardBrand?: string | null; cardLast4?: string | null };

// ─── Data for each template ───────────────────────────────────────────────────

export type PasswordResetData = Recipient & { resetUrl: string; expiresInMinutes: number };

export type StaffInviteData = Recipient & {
  inviterName: string;
  roleLabel: 'Admin' | 'Finance';
  roleDescription: string;
  inviteNote?: string | null;
  acceptUrl: string;
  /** "21 Oct 2026" */
  expiresAt: string;
};

export type PasswordChangedData = Recipient & { changedAt: string; device?: string | null; resetUrl: string };

/** `email` is the OLD address (the recipient). */
export type EmailChangedData = Recipient & { newEmailMasked: string; changedAt: string; changedBy: 'You' | 'The Altitude team' };

/** A password account had Google sign-in linked (security notice). */
export type GoogleLinkedData = Recipient & { googleEmail: string; linkedAt: string; device?: string | null; resetUrl: string };

export type AccountDeactivatedData = Recipient & { deactivatedAt: string };

export type WelcomeData = Recipient & { browseUrl: string; verify?: { verifyUrl: string; expiresInHours: number } | null };

export type WelcomeGoogleData = Recipient & { browseUrl: string };

export type VerifyEmailData = Recipient & { verifyUrl: string; expiresInHours: number };

export type PurchaseReceiptData = Recipient &
  Course &
  CardInfo & {
    orderRef: string;
    paidAt: string;
    originalAmount: string;
    /** Null when there was no discount (the Price and Discount rows are hidden). */
    discount?: { amount: string; label: string } | null;
    amountPaid: string;
    receiptUrl: string;
  };

export type EnrolmentConfirmationData = Recipient & Course & { source: 'free' | 'complimentary' };

export type RefundConfirmationData = Recipient &
  CardInfo & {
    /** 'duplicate': the refunded payment was a duplicate charge; access is unaffected. */
    kind: 'full' | 'partial' | 'duplicate';
    courseTitle: string;
    orderRef: string;
    refundedAt: string;
    originalAmount: string;
    refundAmount: string;
    /** Partial only: what the learner has paid after this refund. */
    remainingAmount?: string | null;
    receiptUrl: string;
    /** Partial and duplicate. */
    learnUrl?: string | null;
  };

export type CertificateData = Recipient & {
  fullName: string;
  courseTitle: string;
  certificateNumber: string;
  issuedAt: string;
  certificateUrl: string;
  linkedInUrl: string;
  verifyUrl: string;
  /** The rendered certificate thumbnail (PNG), embedded in the email; null when it is not rendered yet (the email then shows a text card). */
  thumbnailPng?: Buffer | null;
};

export type FinanceAlertData = Recipient & {
  kind: 'mismatch' | 'duplicate' | 'refund-failed';
  orderRef: string;
  learnerName: string;
  learnerEmail: string;
  courseTitle: string;
  expectedAmount?: string | null;
  amountPaid?: string | null;
  relatedOrderRef?: string | null;
  refundAmount?: string | null;
  stripeFailureReason?: string | null;
  stripePaymentIntentId: string;
  flaggedAt: string;
  adminUrl: string;
};

export type CertificateAttentionData = Recipient & {
  certificateNumber: string;
  learnerName: string;
  learnerEmail: string;
  courseTitle: string;
  /** Which text has the problem: "name", "course title" or "name and course title". */
  field: string;
  problemCharacters: string;
  flaggedAt: string;
  adminUrl: string;
};

export type ContactMessageData = Recipient & {
  reference: string;
  senderName: string;
  senderEmail: string;
  topic: string;
  message: string;
  receivedAt: string;
  /** The account the sender was signed in as, when they were. */
  accountEmail?: string | null;
};

export type ContactReceiptData = Recipient & { reference: string; topic: string; message: string };
