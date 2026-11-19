import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  UnsafeTestEnvironment, assertSafeTestEnvironment, devDatabaseUrls, endpointOf, prepareTestEnvironment,
} from './guard';

const DEV = 'postgresql://u:p@ep-dev-aaaa-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
const TEST = 'postgresql://u:p@ep-test-bbbb-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';

describe('the safety guard refuses to run', () => {
  it('when NODE_ENV is not "test"', () => {
    for (const nodeEnv of ['development', 'production', '', undefined]) {
      expect(() => assertSafeTestEnvironment({ nodeEnv, testDatabaseUrl: TEST, devDatabaseUrls: [DEV] })).toThrow(UnsafeTestEnvironment);
    }
  });

  it('when the test database host equals the dev DATABASE_URL host', () => {
    expect(() => assertSafeTestEnvironment({ nodeEnv: 'test', testDatabaseUrl: DEV, devDatabaseUrls: [DEV] })).toThrow(/same database as the dev/);
  });

  it('when only the pooled/direct form of the dev host differs', () => {
    const direct = 'postgresql://u:p@ep-dev-aaaa.ap-southeast-1.aws.neon.tech/neondb';
    expect(() => assertSafeTestEnvironment({ nodeEnv: 'test', testDatabaseUrl: direct, devDatabaseUrls: [DEV] })).toThrow(UnsafeTestEnvironment);
    expect(endpointOf('ep-dev-aaaa-pooler.x.neon.tech')).toBe(endpointOf('ep-dev-aaaa.x.neon.tech'));
  });

  it('when the host matches a DATABASE_URL set in the launching shell', () => {
    expect(() => assertSafeTestEnvironment({ nodeEnv: 'test', testDatabaseUrl: TEST, devDatabaseUrls: [TEST] })).toThrow(UnsafeTestEnvironment);
  });

  it('when there is no test database URL, or it is not a URL', () => {
    expect(() => assertSafeTestEnvironment({ nodeEnv: 'test', testDatabaseUrl: undefined, devDatabaseUrls: [DEV] })).toThrow(/no DATABASE_URL/);
    expect(() => assertSafeTestEnvironment({ nodeEnv: 'test', testDatabaseUrl: 'not a url', devDatabaseUrls: [DEV] })).toThrow(UnsafeTestEnvironment);
  });

  it('when a live Stripe key is present', () => {
    expect(() => assertSafeTestEnvironment({ nodeEnv: 'test', testDatabaseUrl: TEST, devDatabaseUrls: [DEV], stripeKey: 'sk_live_abc' })).toThrow(/live Stripe key/);
    expect(() => assertSafeTestEnvironment({ nodeEnv: 'test', testDatabaseUrl: TEST, devDatabaseUrls: [DEV], stripeKey: 'rk_live_abc' })).toThrow(/live Stripe key/);
  });

  it('allows a different database with NODE_ENV=test', () => {
    expect(assertSafeTestEnvironment({ nodeEnv: 'test', testDatabaseUrl: TEST, devDatabaseUrls: [DEV], stripeKey: 'sk_test_x' }).host).toContain('ep-test-bbbb');
  });
});

describe('reading the environment files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));

  it('collects the dev DATABASE_URL from backend/.env without loading it', () => {
    fs.writeFileSync(path.join(dir, '.env'), `DATABASE_URL="${DEV}"\n`);
    expect(devDatabaseUrls(dir, undefined)).toEqual([DEV]);
    expect(process.env.DATABASE_URL).not.toBe(DEV);
  });

  it('refuses when .env.test is missing', () => {
    expect(() => prepareTestEnvironment(path.join(dir, 'nowhere'))).toThrow(/\.env\.test does not exist/);
  });
});

describe('the environment this run is actually using', () => {
  it('is the test branch, never the dev database', () => {
    expect(process.env.NODE_ENV).toBe('test');
    const real = devDatabaseUrls(path.resolve(__dirname, '..', '..'), undefined);
    const current = new URL(process.env.DATABASE_URL as string);
    for (const dev of real) expect(endpointOf(new URL(dev).host)).not.toBe(endpointOf(current.host));
  });

  it('has fake keys and no real mail server', () => {
    expect(process.env.STRIPE_SECRET_KEY).toMatch(/^sk_test_0+_fake$/);
    expect(process.env.EMAIL_HOST).toBe('smtp.test.invalid');
    expect(process.env.EMAIL_USER).toBeUndefined();
  });
});
