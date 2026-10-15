import { md } from '../markup';
import type { TemplateDef, VerifyEmailData, WelcomeData, WelcomeGoogleData } from '../types';
import type { Block } from '../blocks';

const WHAT_NEXT: Block[] = [
  { h2: 'What you can do next' },
  {
    kv: [
      ['Browse', 'Find a course in business, tech, design and more'],
      ['Learn', 'Short lessons that save your progress as you go'],
      ['Earn', 'Get a certificate when you finish a course'],
    ],
  },
];

// 4.10 Welcome (email sign-up). `verify` set = the "With verification" variant.
export const welcome: TemplateDef<WelcomeData> = {
  subject: () => 'Welcome to Altitude Learning Lab',
  preheader: (d) =>
    d.verify ? 'Confirm your email to finish setting up, then pick your first course.' : "Your account is ready. Here's how to get started.",
  why: (d) => md`You're receiving this because you created an Altitude Learning Lab account with ${d.email}.`,
  blocks: (d) => [
    { eyebrow: ['info', 'WELCOME'] },
    { h1: `Welcome, ${d.firstName}!` },
    { p: md`Thanks for joining Altitude Learning Lab. We're glad you're here.` },
    ...(d.verify
      ? ([{ note: ['info', md`**One quick step first.** Confirm **${d.email}** so we can send your receipts and certificates. The link works for ${d.verify.expiresInHours} hours.`] }] as Block[])
      : []),
    ...WHAT_NEXT,
    d.verify
      ? { btns: [['Verify your email', d.verify.verifyUrl], ['Browse courses', d.browseUrl]] }
      : { btn: ['Browse courses', d.browseUrl] },
    ...(d.verify ? ([{ fallback: d.verify.verifyUrl }] as Block[]) : ([{ small: md`You can sign in any time with your email and password.` }] as Block[])),
  ],
};

// 4.11 Welcome (first Google sign-in that creates the account)
export const welcomeGoogle: TemplateDef<WelcomeGoogleData> = {
  subject: () => 'Welcome to Altitude Learning Lab',
  preheader: () => 'Your account is ready. Sign in with Google any time to pick up where you left off.',
  why: (d) => md`You're receiving this because you created an Altitude Learning Lab account by signing in with Google as ${d.email}.`,
  blocks: (d) => [
    { eyebrow: ['info', 'WELCOME'] },
    { h1: `Welcome, ${d.firstName}!` },
    { p: md`Thanks for joining Altitude Learning Lab. We're glad you're here.` },
    { note: ['info', md`You signed up with **Google** (${d.email}). Use **Continue with Google** whenever you sign in.`] },
    ...WHAT_NEXT,
    { btn: ['Browse courses', d.browseUrl] },
  ],
};

// 4.12 Verify your email (template only for now: nothing sends it yet, see Phase 10 checklist)
export const verifyEmail: TemplateDef<VerifyEmailData> = {
  subject: () => 'Confirm your email address',
  preheader: (d) => `This link works for ${d.expiresInHours} hours. Didn't create an account? You can ignore this email.`,
  why: (d) => md`You're receiving this because someone used ${d.email} to create or update an Altitude Learning Lab account.`,
  blocks: (d) => [
    { h1: 'Confirm your email address' },
    { p: md`Hi ${d.firstName}, please confirm that **${d.email}** is your email address.` },
    { btn: ['Verify your email', d.verifyUrl] },
    { small: md`This link expires in ${d.expiresInHours} hours and can only be used once.` },
    { note: ['info', md`**Didn't create an account?** You can ignore this email. Nothing happens unless you use the link.`] },
    { fallback: d.verifyUrl },
  ],
};
