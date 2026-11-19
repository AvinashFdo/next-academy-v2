// Module mocks applied to every test file. They sit at the edges of the app: Stripe, SMTP and
// the rate limiters. Everything between them (routes, services, Prisma, the database) is real.
import { vi, beforeEach } from 'vitest';
import { stripeFake } from './fakeStripe';
import { captureSendMail, resetMail } from './mail';

// Stripe: the app asks for the client through getStripe(); give it the in-memory one.
vi.mock('../../src/utils/stripe', async () => {
  const { stripeFake: fake } = await import('./fakeStripe');
  return { STRIPE_API_VERSION: '2026-06-24.dahlia', getStripe: () => fake.client };
});

// SMTP: nodemailer's transport captures messages in memory.
vi.mock('nodemailer', async () => {
  const { captureSendMail: capture } = await import('./mail');
  const createTransport = () => ({ sendMail: capture, verify: async () => true });
  return { default: { createTransport }, createTransport };
});

// Rate limiters: off, so a suite making hundreds of requests from one address is not blocked.
// The limits themselves are asserted in rateLimiters.test.ts against the real module.
vi.mock('../../src/middlewares/rateLimiter.middleware', async (importActual) => {
  const actual = await importActual<Record<string, unknown>>();
  const open = (_req: unknown, _res: unknown, next: () => void) => next();
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(actual)) out[key] = typeof actual[key] === 'function' ? open : actual[key];
  return out;
});

beforeEach(() => {
  stripeFake.reset();
  resetMail();
});
