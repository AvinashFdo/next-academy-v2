import type { LegalDoc } from './types';

// PLACEHOLDER TEXT. Replace every word of this with the real privacy policy, reviewed
// by a lawyer, before launch (Phase 10 checklist, including the retention periods).
// Write copy without em or en dashes.
export const privacy: LegalDoc = {
  slug: 'privacy',
  title: 'Privacy policy',
  updated: '2026-11-19',
  summary: 'What personal information Altitude Learning Lab collects, why, who sees it, how long we keep it and the choices you have.',
  intro: 'This policy explains what information we collect when you use Altitude Learning Lab, what we do with it and the choices you have.',
  inShort: [
    'We collect only what we need to run your account, your courses and your certificates.',
    'We never sell your personal information.',
    'Messages you send through the contact form are stored so we can reply to you.',
    'You can ask to see, correct or delete your information at any time.',
  ],
  sections: [
    {
      title: 'Who we are',
      blocks: [
        { p: 'Altitude Learning Lab Ltd runs this website and is responsible for your personal information. You can reach us using the details on the contact page.' },
      ],
    },
    {
      title: 'What we collect',
      blocks: [
        { p: 'We collect the information you give us and some that is created as you use the service:' },
        { ul: ['your name, email address and password (stored securely, never in plain text)', 'your course progress, quiz results, certificates and reviews', 'purchase details such as the order reference, amount and the last four digits of your card (the full card number goes only to our payment provider)', 'technical information such as your browser and device, to keep the service working and secure'] },
      ],
    },
    {
      title: 'How we use your information',
      blocks: [
        { p: 'We use your information to create and run your account, give you access to courses, save your progress, issue certificates, take payments, send receipts and service emails, and keep the service safe. We only send marketing emails if you have said you want them.' },
      ],
    },
    {
      title: 'Contact form messages',
      blocks: [
        { p: 'When you use the contact form we store your name, email address and message so that we can respond to your enquiry and keep a record of it. We email a copy of your message to you and to our support team, and we use it for nothing else.' },
      ],
    },
    {
      title: 'Who sees your information',
      blocks: [
        { p: 'Our staff see what they need to support you. We share information with a small number of providers who help us run the service, such as payment processing, email delivery and hosting. They may only use it for that purpose.' },
        { p: 'Your certificate number can be checked by anyone who has it. The check shows the name on the certificate and the course, and nothing else. Your reviews show your first name and the initial of your last name.' },
      ],
    },
    {
      title: 'Cookies and similar technology',
      blocks: [
        { p: 'We use only what is needed to keep you signed in and the service working. We do not use advertising cookies.' },
      ],
    },
    {
      title: 'How long we keep it',
      blocks: [
        { p: 'We keep your account information while your account is open. We keep purchase records for as long as the law requires. If you ask us to delete your account we will remove or anonymise your personal information, except where we must keep it.' },
      ],
    },
    {
      title: 'Your choices',
      blocks: [
        { p: 'You can ask us to give you a copy of your information, correct it, delete it or stop using it for marketing. Contact us and we will reply within a month. If you are unhappy with how we handle your information you can also complain to your data protection authority.' },
      ],
    },
  ],
};
