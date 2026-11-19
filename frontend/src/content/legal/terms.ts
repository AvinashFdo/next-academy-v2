import type { LegalDoc } from './types';

// PLACEHOLDER TEXT. Replace every word of this with the real terms, reviewed by a
// lawyer, before launch (Phase 10 checklist). Keep the "Reviews" section: the review
// form links to it (#terms-reviews). Write copy without em or en dashes.
export const terms: LegalDoc = {
  slug: 'terms',
  title: 'Terms of use',
  updated: '2026-11-19',
  summary: 'The rules for using Altitude Learning Lab: your account, buying courses, reviews, certificates and how we handle problems.',
  intro: 'These terms explain how Altitude Learning Lab works and what we expect from each other. Please read them before you create an account or buy a course.',
  inShort: [
    'You are responsible for your account and for keeping your password safe.',
    'Courses are for your own learning. Please do not share your login or copy our content.',
    'Reviews are moderated before they appear on a course page.',
    'If something goes wrong, contact us and we will put it right where we can.',
  ],
  sections: [
    {
      title: 'About these terms',
      blocks: [
        { p: 'Altitude Learning Lab provides online courses, quizzes and certificates through this website. By creating an account or buying a course you agree to these terms.' },
        { p: 'If you do not agree with them, please do not use the service. You can contact us at any time with questions.' },
      ],
    },
    {
      title: 'Your account',
      blocks: [
        { p: 'You need an account to buy or take a course. You must give accurate details and keep them up to date.' },
        { ul: ['Keep your password private and tell us straight away if you think someone else has used your account.', 'You are responsible for what happens under your account.', 'One account is for one person.'] },
      ],
    },
    {
      title: 'Buying a course',
      blocks: [
        { p: 'Prices are shown in US dollars and include everything you pay for the course. Payments are handled securely by our payment provider, and we do not store your card details.' },
        { p: 'When your payment is confirmed you get access to the course, and we email you a receipt. If a payment fails or is flagged for a check, we will contact you.' },
      ],
    },
    {
      title: 'Refunds and problems',
      blocks: [
        { p: 'If you were charged by mistake, charged twice, or the course is not what we described, contact us and we will look into it. Where we agree a refund, it goes back to the original payment method and your access to that course ends.' },
      ],
    },
    {
      title: 'Acceptable use',
      blocks: [
        { p: 'Please use Altitude Learning Lab fairly and lawfully. You must not:' },
        { ul: ['share your login or let others use your access', 'copy, record, resell or republish course content', 'try to break, overload or gain unauthorised access to the service', 'use the service to harass others or to post anything unlawful'] },
        { p: 'We may suspend an account that breaks these rules.' },
      ],
    },
    {
      title: 'Reviews',
      blocks: [
        { p: 'Reviews are moderated before they appear on a course page. Once you have completed a lesson, you can rate a course and write a short review about your own experience.' },
        { ul: ['Be honest, respectful and specific. Write about the course, not about people.', 'Do not include personal details, links, advertising or anything unlawful.', 'Reviews show your first name and the initial of your last name.', 'We may decline or remove a review that does not follow these guidelines.', 'You can edit or delete your own review at any time. A change to a published review is checked before it replaces the version people see.'] },
      ],
    },
    {
      title: 'Our content',
      blocks: [
        { p: 'The courses, videos, quizzes, text and designs on Altitude Learning Lab belong to us or our instructors. You get a personal, non-transferable licence to use them for your own learning while you have access.' },
      ],
    },
    {
      title: 'Certificates',
      blocks: [
        { p: 'When you complete a course you receive a certificate with its own number. Anyone can check that number on our verify page. A certificate may be withdrawn if it was issued in error or if access to the course was refunded, and the verify page will then show that it was revoked.' },
      ],
    },
    {
      title: 'Changes and ending',
      blocks: [
        { p: 'We may update these terms from time to time. The date at the top of this page shows when they last changed, and we will tell you about important changes.' },
        { p: 'You can stop using the service at any time. We may suspend or close an account that breaks these terms, and we will explain why where we can.' },
      ],
    },
  ],
};
