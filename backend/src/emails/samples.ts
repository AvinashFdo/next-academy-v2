import zlib from 'zlib';
import { appUrl } from './config';
import type { EmailData, EmailName } from './index';

// Sample data for every template and variant. Used by the dev-only preview route
// and by `npm run emails:check`. Never used to send anything.

// A plain pale-blue 480x339 PNG standing in for the rendered thumbnail (the dev preview
// replaces it with a real render when Chromium is available).
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const solidPng = (width: number, height: number, [r, g, b]: [number, number, number]): Buffer => {
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};

type Samples = { [K in EmailName]: Record<string, EmailData[K]> };

export const buildSamples = (): Samples => {
  const origin = appUrl();
  const person = { firstName: 'Sarah', email: 'sarah.mitchell@email.com' };
  const course = {
    courseTitle: 'Advanced Leadership',
    courseMeta: 'Lifetime access · 12 lessons',
    courseImageUrl: `${origin}/images/marketing/catalog-1.jpg`,
    learnUrl: `${origin}/learner/courses/crs_18/learn`,
  };
  const cert = {
    ...person,
    fullName: 'Sarah Mitchell',
    courseTitle: 'Advanced Leadership',
    certificateNumber: 'ALL-2026-004817',
    issuedAt: '24 Sep 2026',
    certificateUrl: `${origin}/learner/certificates`,
    linkedInUrl:
      'https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=Advanced%20Leadership&organizationName=Altitude%20Learning%20Lab&issueYear=2026&issueMonth=9&certId=ALL-2026-004817&certUrl=https%3A%2F%2Fexample.com',
    verifyUrl: `${origin}/certificates/verify/ALL-2026-004817`,
    thumbnailPng: solidPng(480, 339, [220, 234, 251]),
  };
  const finance = {
    firstName: 'Rachel',
    email: 'finance@altitudelearninglab.com',
    orderRef: 'ALL-ORD-10485',
    learnerName: 'Daniel Kovac',
    learnerEmail: 'd.kovac@email.com',
    courseTitle: 'Data Analysis with Excel',
    stripePaymentIntentId: 'pi_3Q8b11LkT9wXa9Zr',
    flaggedAt: '23 Sep 2026, 16:03 BST',
    adminUrl: `${origin}/finance/transactions?order=ALL-ORD-10485`,
  };

  return {
    'password-reset': { default: { ...person, resetUrl: `${origin}/reset-password?token=8f3c1be21a`, expiresInMinutes: 30 } },
    'staff-invite': {
      default: {
        firstName: 'Rachel',
        email: 'rachel.green@altitudelearninglab.com',
        inviterName: 'Avinash F.',
        roleLabel: 'Finance',
        roleDescription: 'Finance overview and transactions. Read-only.',
        inviteNote: "Hi Rachel, you'll use this to check monthly revenue and Stripe payments.",
        acceptUrl: `${origin}/reset-password?token=c71e90ab`,
        expiresAt: '21 Oct 2026',
      },
      'no-note': {
        firstName: 'Rachel',
        email: 'rachel.green@altitudelearninglab.com',
        inviterName: 'Avinash F.',
        roleLabel: 'Admin',
        roleDescription: 'Full access: courses, learners, certificates, finance and settings.',
        acceptUrl: `${origin}/reset-password?token=c71e90ab`,
        expiresAt: '21 Oct 2026',
      },
    },
    'password-changed': {
      default: { ...person, changedAt: '14 Oct 2026, 09:42 BST', device: 'Chrome on macOS', resetUrl: `${origin}/forgot-password` },
      'unknown-device': { ...person, changedAt: '14 Oct 2026, 09:42 BST', device: null, resetUrl: `${origin}/forgot-password` },
    },
    'email-changed': { default: { ...person, newEmailMasked: 's***@gmail.com', changedAt: '14 Oct 2026, 09:42 BST', changedBy: 'The Altitude team' } },
    'account-deactivated': { default: { ...person, deactivatedAt: '14 Oct 2026' } },
    'google-linked': { default: { ...person, googleEmail: 'sarah.mitchell@email.com', linkedAt: '14 Oct 2026, 09:42 BST', device: 'Chrome on macOS', resetUrl: `${origin}/forgot-password` } },
    welcome: {
      default: { ...person, browseUrl: `${origin}/catalog` },
      verify: { ...person, browseUrl: `${origin}/catalog`, verify: { verifyUrl: `${origin}/verify-email?token=4b9ea07c`, expiresInHours: 24 } },
    },
    'welcome-google': { default: { ...person, browseUrl: `${origin}/catalog` } },
    'verify-email': { default: { ...person, verifyUrl: `${origin}/verify-email?token=4b9ea07c`, expiresInHours: 24 } },
    'purchase-receipt': {
      discount: {
        ...person,
        ...course,
        orderRef: 'ALL-ORD-10488',
        paidAt: '24 Sep 2026',
        originalAmount: '$199.00',
        discount: { amount: '−$50.00', label: '25% off' },
        amountPaid: '$149.00',
        cardBrand: 'Visa',
        cardLast4: '4242',
        receiptUrl: `${origin}/learner/profile?tab=purchases&receipt=txn_10488`,
      },
      plain: {
        ...person,
        ...course,
        courseTitle: 'Digital Marketing Fundamentals',
        courseMeta: 'Lifetime access · 11 lessons',
        courseImageUrl: null,
        orderRef: 'ALL-ORD-10489',
        paidAt: '24 Sep 2026',
        originalAmount: '$79.00',
        discount: null,
        amountPaid: '$79.00',
        cardBrand: null,
        cardLast4: null,
        receiptUrl: `${origin}/learner/profile?tab=purchases&receipt=txn_10489`,
      },
    },
    'enrolment-confirmation': {
      free: { ...person, ...course, courseTitle: 'Python for Beginners', courseMeta: 'Free · 20 lessons', source: 'free' },
      complimentary: { ...person, ...course, courseTitle: 'UX Design Foundations', courseMeta: 'Lifetime access · 16 lessons', source: 'complimentary' },
    },
    'refund-confirmation': {
      full: {
        ...person,
        kind: 'full',
        courseTitle: 'Advanced Leadership',
        orderRef: 'ALL-ORD-10471',
        refundedAt: '22 Sep 2026',
        originalAmount: '$149.00',
        refundAmount: '$149.00',
        cardBrand: 'Visa',
        cardLast4: '3184',
        receiptUrl: `${origin}/learner/profile?tab=purchases&receipt=txn_10471`,
      },
      partial: {
        ...person,
        kind: 'partial',
        courseTitle: 'Advanced Leadership',
        orderRef: 'ALL-ORD-10471',
        refundedAt: '22 Sep 2026',
        originalAmount: '$149.00',
        refundAmount: '$50.00',
        remainingAmount: '$99.00',
        cardBrand: 'Visa',
        cardLast4: '3184',
        receiptUrl: `${origin}/learner/profile?tab=purchases&receipt=txn_10471`,
        learnUrl: `${origin}/learner/courses/crs_18/learn`,
      },
      duplicate: {
        ...person,
        kind: 'duplicate',
        courseTitle: 'Advanced Leadership',
        orderRef: 'ALL-ORD-10492',
        refundedAt: '22 Sep 2026',
        originalAmount: '$149.00',
        refundAmount: '$149.00',
        cardBrand: 'Visa',
        cardLast4: '3184',
        receiptUrl: `${origin}/learner/profile?tab=purchases&receipt=txn_10492`,
        learnUrl: `${origin}/learner/courses/crs_18/learn`,
      },
    },
    'certificate-issued': { default: cert },
    'certificate-resend': { default: cert },
    'finance-alert': {
      mismatch: { ...finance, kind: 'mismatch', expectedAmount: '$89.00', amountPaid: '$8.90' },
      duplicate: { ...finance, kind: 'duplicate', amountPaid: '$129.00', relatedOrderRef: 'ALL-ORD-10478', learnerName: 'Priya Nair', learnerEmail: 'priya.nair@email.com', courseTitle: 'UX Design Foundations' },
      'refund-failed': { ...finance, kind: 'refund-failed', refundAmount: '$149.00', stripeFailureReason: 'expired_or_canceled_card' },
    },
    'certificate-attention': {
      default: {
        firstName: 'Avinash',
        email: 'admin@altitudelearninglab.com',
        certificateNumber: 'ALL-2026-004817',
        learnerName: '王小明',
        learnerEmail: 'xiaoming@email.com',
        courseTitle: 'Advanced Leadership',
        field: 'name',
        problemCharacters: '王 小 明',
        flaggedAt: '15 Oct 2026, 14:32',
        adminUrl: `${origin}/admin/certificates?search=ALL-2026-004817`,
      },
    },
    'contact-message': {
      default: {
        firstName: 'Support',
        email: 'support@altitudelearninglab.com',
        reference: 'CT-104827',
        senderName: 'Sarah Mitchell',
        senderEmail: 'sarah.mitchell@email.com',
        topic: 'Certificates',
        message: 'Hi, my certificate shows my middle name but not my surname. Could you check it for me? Thanks.',
        receivedAt: '19 Nov 2026, 10:42 GMT',
        accountEmail: 'sarah.mitchell@email.com',
      },
    },
    'contact-receipt': {
      default: {
        ...person,
        reference: 'CT-104827',
        topic: 'Certificates',
        message: 'Hi, my certificate shows my middle name but not my surname. Could you check it for me? Thanks.',
      },
    },
  };
};
