import { md, mdLink } from '../markup';
import type { CertificateData, TemplateDef } from '../types';

const verifyLine = (d: CertificateData) => mdLink(d.verifyUrl.replace(/^https?:\/\//, ''), d.verifyUrl);

// 4.7 Certificate issued (automatic on completion, or issued manually by an admin)
export const certificateIssued: TemplateDef<CertificateData> = {
  subject: (d) => `You've earned your certificate for ${d.courseTitle}`,
  preheader: (d) => `Congratulations on finishing the course. Certificate ${d.certificateNumber} is ready to view and share.`,
  why: (d) => md`You're receiving this because a certificate was issued to ${d.email} on Altitude Learning Lab.`,
  blocks: (d) => [
    { cert: { name: d.fullName, course: d.courseTitle, date: d.issuedAt, number: d.certificateNumber, img: d.thumbnailUrl } },
    { h1: `Congratulations, ${d.firstName}!` },
    { p: md`You've completed **${d.courseTitle}**. Your certificate is ready to download, print and share.` },
    { btns: [['View certificate', d.certificateUrl], ['Add to LinkedIn', d.linkedInUrl]] },
    { small: md`Anyone can check it's genuine at ${verifyLine(d)}.` },
  ],
};

// 4.8 Certificate resend
export const certificateResend: TemplateDef<CertificateData> = {
  subject: (d) => `Your certificate for ${d.courseTitle}`,
  preheader: (d) => `Here's certificate ${d.certificateNumber} again, with links to view and share it.`,
  why: (d) => md`You're receiving this because the Altitude Learning Lab team resent your certificate to ${d.email}.`,
  blocks: (d) => [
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
