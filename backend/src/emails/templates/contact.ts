import { md } from '../markup';
import type { ContactMessageData, ContactReceiptData, TemplateDef } from '../types';

// Sent to SUPPORT_EMAIL when someone uses the contact form. Reply-To is set to the
// sender (by the caller), so "Reply" answers them.
export const contactMessage: TemplateDef<ContactMessageData> = {
  subject: (d) => `[${d.reference}] ${d.topic}: message from ${d.senderName}`,
  preheader: (d) => `${d.senderName} wrote in about "${d.topic}". Reply to this email to answer them.`,
  why: () => md`You're receiving this because someone used the contact form on the Altitude Learning Lab website.`,
  blocks: (d) => [
    { eyebrow: ['info', 'CONTACT FORM'] },
    { h1: 'New message from the website' },
    {
      kv: [
        ['Reference', d.reference],
        ['From', d.senderName],
        ['Email', d.senderEmail],
        ['Topic', d.topic],
        ['Received', d.receivedAt],
        ...(d.accountEmail ? [['Signed in as', d.accountEmail] as [string, string]] : []),
      ],
    },
    { quote: [d.senderName, d.message] },
    { small: md`Reply to this email to answer ${d.senderName}. Their address is already in the Reply-To header.` },
  ],
};

// The short copy sent back to the person who wrote in.
export const contactReceipt: TemplateDef<ContactReceiptData> = {
  subject: () => "We've got your message",
  preheader: (d) => `Your reference is ${d.reference}. We reply within 1 working day.`,
  why: (d) => md`You're receiving this because ${d.email} was used on the contact form at Altitude Learning Lab. If that wasn't you, you can ignore this email.`,
  blocks: (d) => [
    { h1: "We've got your message" },
    { p: md`Hi ${d.firstName}, thanks for getting in touch. We reply within 1 working day (Monday to Friday, 9:00 to 17:30 UK time).` },
    { kv: [['Reference', d.reference], ['Topic', d.topic]] },
    { quote: ['You', d.message] },
    { small: md`Need to add something? Reply to this email and quote your reference.` },
  ],
};
