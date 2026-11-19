import { appUrl, assetBase, fromAddress, supportEmail } from './config';
import { renderHtml, renderText } from './layout';
import { oneLine } from './markup';
import type { Block } from './blocks';
import { accountDeactivated, emailChanged, googleLinked, passwordChanged, passwordReset, staffInvite } from './templates/account';
import { certificateIssued, certificateResend } from './templates/certificates';
import { financeAlert } from './templates/finance';
import { certificateAttention } from './templates/certificateAttention';
import { contactMessage, contactReceipt } from './templates/contact';
import { enrolmentConfirmation, purchaseReceipt, refundConfirmation } from './templates/purchases';
import { verifyEmail, welcome, welcomeGoogle } from './templates/signup';
import type * as T from './types';

// One render function per template: renderEmail(name, data) → { subject, html, text }.
// Layout, block renderers and escaping live in layout.ts / blocks.ts / markup.ts;
// each template (templates/*.ts) only says what goes in the blocks.

export interface EmailData {
  'password-reset': T.PasswordResetData;
  'staff-invite': T.StaffInviteData;
  'password-changed': T.PasswordChangedData;
  'email-changed': T.EmailChangedData;
  'account-deactivated': T.AccountDeactivatedData;
  'google-linked': T.GoogleLinkedData;
  welcome: T.WelcomeData;
  'welcome-google': T.WelcomeGoogleData;
  'verify-email': T.VerifyEmailData;
  'purchase-receipt': T.PurchaseReceiptData;
  'enrolment-confirmation': T.EnrolmentConfirmationData;
  'refund-confirmation': T.RefundConfirmationData;
  'certificate-issued': T.CertificateData;
  'certificate-resend': T.CertificateData;
  'finance-alert': T.FinanceAlertData;
  'certificate-attention': T.CertificateAttentionData;
  'contact-message': T.ContactMessageData;
  'contact-receipt': T.ContactReceiptData;
}
export type EmailName = keyof EmailData;

const TEMPLATES: { [K in EmailName]: T.TemplateDef<EmailData[K]> } = {
  'password-reset': passwordReset,
  'staff-invite': staffInvite,
  'password-changed': passwordChanged,
  'email-changed': emailChanged,
  'account-deactivated': accountDeactivated,
  'google-linked': googleLinked,
  welcome,
  'welcome-google': welcomeGoogle,
  'verify-email': verifyEmail,
  'purchase-receipt': purchaseReceipt,
  'enrolment-confirmation': enrolmentConfirmation,
  'refund-confirmation': refundConfirmation,
  'certificate-issued': certificateIssued,
  'certificate-resend': certificateResend,
  'finance-alert': financeAlert,
  'certificate-attention': certificateAttention,
  'contact-message': contactMessage,
  'contact-receipt': contactReceipt,
};

export const EMAIL_NAMES = Object.keys(TEMPLATES) as EmailName[];

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  /** Full From header when this template uses a non-default sender (alerts). */
  from?: string;
  /** Inline (CID) images for the HTML. */
  attachments?: T.EmailAttachment[];
}

export const renderEmail = <K extends EmailName>(name: K, data: EmailData[K]): RenderedEmail => {
  const def = TEMPLATES[name] as T.TemplateDef<EmailData[K]>;
  const ctx = { ...data, supportEmail: supportEmail() };
  const layout = {
    subject: oneLine(def.subject(ctx)),
    preheader: oneLine(def.preheader(ctx)),
    why: def.why(ctx),
    blocks: def.blocks(ctx) as Block[],
    supportEmail: ctx.supportEmail,
    assetBase: assetBase(),
    year: new Date().getFullYear(),
  };
  const attachments = def.attachments?.(ctx) ?? [];
  return {
    subject: layout.subject,
    html: renderHtml(layout),
    text: renderText(layout),
    ...(def.from ? { from: fromAddress(def.from) } : {}),
    ...(attachments.length ? { attachments } : {}),
  };
};

export { appUrl };
