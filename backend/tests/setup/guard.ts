import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

// The safety guard. The suite writes to a database, so before anything is imported it must be
// certain that database is the disposable test branch and nothing else. Every check here
// refuses (throws) rather than warns. The checks are pure functions of their inputs so
// guard.test.ts can prove each refusal.

export const BACKEND_DIR = path.resolve(__dirname, '..', '..');

export class UnsafeTestEnvironment extends Error {
  constructor(reason: string) {
    super(`Refusing to run the tests: ${reason}`);
    this.name = 'UnsafeTestEnvironment';
  }
}

/** The part of a Neon host that identifies the database, ignoring the pooled/direct difference. */
export const endpointOf = (host: string): string =>
  host.toLowerCase().split('.')[0].replace(/-pooler$/, '');

const parseUrl = (value: string, label: string): URL => {
  try {
    return new URL(value.trim().replace(/^["']|["']$/g, ''));
  } catch {
    throw new UnsafeTestEnvironment(`${label} is not a valid database URL`);
  }
};

/** DATABASE_URL values that mean "the real database": backend/.env and the launching shell. */
export const devDatabaseUrls = (backendDir: string, shellDatabaseUrl: string | undefined): string[] => {
  const urls: string[] = [];
  const envFile = path.join(backendDir, '.env');
  if (fs.existsSync(envFile)) {
    const parsed = dotenv.parse(fs.readFileSync(envFile));
    if (parsed.DATABASE_URL) urls.push(parsed.DATABASE_URL);
  }
  if (shellDatabaseUrl) urls.push(shellDatabaseUrl);
  return urls;
};

export interface GuardInput {
  nodeEnv: string | undefined;
  testDatabaseUrl: string | undefined;
  devDatabaseUrls: string[];
  stripeKey?: string | undefined;
}

export const assertSafeTestEnvironment = (input: GuardInput): { host: string; database: string } => {
  if (input.nodeEnv !== 'test') {
    throw new UnsafeTestEnvironment(`NODE_ENV is "${input.nodeEnv ?? ''}", it must be "test"`);
  }
  if (!input.testDatabaseUrl) {
    throw new UnsafeTestEnvironment('backend/.env.test has no DATABASE_URL (copy .env.test.example and fill it in)');
  }
  const test = parseUrl(input.testDatabaseUrl, 'the test DATABASE_URL');
  for (const dev of input.devDatabaseUrls) {
    const other = parseUrl(dev, 'the dev DATABASE_URL');
    if (endpointOf(other.host) === endpointOf(test.host) || other.host.toLowerCase() === test.host.toLowerCase()) {
      throw new UnsafeTestEnvironment(`the test database host (${test.host}) is the same database as the dev DATABASE_URL`);
    }
  }
  if (input.stripeKey && /^(sk|rk)_live_/.test(input.stripeKey)) {
    throw new UnsafeTestEnvironment('a live Stripe key is present in the environment');
  }
  return { host: test.host, database: test.pathname.replace(/^\//, '') };
};

/** Values the app needs that tests must control (never read from a real .env). */
export const TEST_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  JWT_SECRET: 'test-jwt-secret-not-used-anywhere-else-0123456789',
  JWT_EXPIRES_IN: '1h',
  FRONTEND_URL: 'http://localhost:3000',
  PAYMENT_CURRENCY: 'USD',
  STRIPE_SECRET_KEY: 'sk_test_000000000000000000000000_fake',
  STRIPE_WEBHOOK_SECRET: 'whsec_test_secret_for_the_suite',
  EMAIL_HOST: 'smtp.test.invalid',
  EMAIL_PORT: '25',
  EMAIL_FROM: 'Altitude Learning Lab <noreply@test.invalid>',
  SUPPORT_EMAIL: 'support@test.invalid',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
};

/** Variables that must not leak in from the shell or a real .env into a test run. */
export const CLEARED_ENV = ['EMAIL_USER', 'EMAIL_PASS', 'EMAIL_SECURE', 'FINANCE_ALERT_EMAIL', 'PUBLIC_API_URL', 'STRIPE_PUBLISHABLE_KEY'];

/**
 * Loads backend/.env.test, runs the guard, then applies the fixed test values. Returns the
 * database it will talk to. Call before anything else is imported.
 */
export const prepareTestEnvironment = (backendDir = BACKEND_DIR) => {
  const shellDatabaseUrl = process.env.DATABASE_URL;
  const stripeKeyBefore = process.env.STRIPE_SECRET_KEY;
  const file = path.join(backendDir, '.env.test');
  if (!fs.existsSync(file)) {
    throw new UnsafeTestEnvironment('backend/.env.test does not exist (copy .env.test.example and fill it in)');
  }
  const fromFile = dotenv.parse(fs.readFileSync(file));
  const db = assertSafeTestEnvironment({
    nodeEnv: process.env.NODE_ENV,
    testDatabaseUrl: fromFile.DATABASE_URL,
    devDatabaseUrls: devDatabaseUrls(backendDir, shellDatabaseUrl),
    stripeKey: stripeKeyBefore,
  });
  process.env.DATABASE_URL = fromFile.DATABASE_URL;
  for (const key of CLEARED_ENV) delete process.env[key];
  Object.assign(process.env, TEST_ENV);
  return db;
};
