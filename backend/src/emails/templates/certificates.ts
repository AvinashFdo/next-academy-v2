import { md, mdLink } from '../markup';
import type { CertificateData, EmailAttachment, TemplateDef } from '../types';

const THUMB_CID = 'certificate-thumbnail';

// The certificate image travels inside the email (CID attachment): it keeps working
// if the certificate is revoked later and needs no public address for the API.
const thumbnail = (d: CertificateData): EmailAttachment[] =>
  d.thumbnailPng ? [{ filename: 'certificate.png', content: d.thumbnailPng, cid: THUMB_CID, contentType: 'image/png' }] : [];

const verifyLine = (d: CertificateData) => mdLink(d.verifyUrl.replace(/^https?:\/\//, ''), d.verifyUrl);

// 4.7 Certificate issued (automatic on completion, or issued manually by an admin)
export const certificateIssued: TemplateDef<CertificateData> = {
  attachments: thumbnail,
  subject: (d) => `You've earned your certificate for ${d.courseTitle}`,
  preheader: (d) => `Congratulations on finishing the course. Certificate ${d.certificateNumber} is ready to view and share.`,
  why: (d) => md`You're receiving this because a certificate was issued to ${d.email} on Altitude Learning Lab.`,
  blocks: (d) => [
    { cert: { name: d.fullName, course: d.courseTitle, date: d.issuedAt, number: d.certificateNumber, img: d.thumbnailPng ? `cid:${THUMB_CID}` : null } },
    { h1: `Congratulations, ${d.firstName}!` },
    { p: md`You've completed **${d.courseTitle}**. Your certificate is ready to download, print and share.` },
    { btns: [['View certificate', d.certificateUrl], ['Add to LinkedIn', d.linkedInUrl]] },
    { small: md`Anyone can check it's genuine at ${verifyLine(d)}.` },
  ],
};

// 4.8 Certificate resend
export const certificateResend: TemplateDef<CertificateData> = {
  attachments: thumbnail,
  subject: (d) => `Your certificate for ${d.courseTitle}`,
  preheader: (d) => `Here's certificate ${d.certificateNumber} again, with links to view and share it.`,
  why: (d) => md`You're receiving this because the Altitude Learning Lab team resent your certificate to ${d.email}.`,
  blocks: (d) => [
    ...(d.thumbnailPng ? [{ cert: { name: d.fullName, course: d.courseTitle, date: d.issuedAt, number: d.certificateNumber, img: `cid:${THUMB_CID}` } } as const] : []),
    { eyebrow: ['butter', 'YOUR CERTIFICATE'] },
    { h1: "Here's your certificate" },
    { p: md`Hi ${d.firstName}, here's another copy of your certificate for **${d.courseTitle}**.` },
    {
      kv: [
        ['Certificate number', d.certificateNumber],
        ['Awarded to', d.fullName],
        ['Issued', d.issuedAt],
      ],
    },
    { btns: [['View certificate', d.certificateUrl], ['Add to LinkedIn', d.linkedInUrl]] },
    { small: md`The links are the same as before. Anyone can check it's genuine at ${verifyLine(d)}.` },
  ],
};
