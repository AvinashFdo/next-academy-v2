import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

// The shared setup switches the limiters off so the other tests can make hundreds of requests.
// These tests load the REAL limiters, put each on a small app of its own, and check the numbers
// that protect sign-in, checkout, contact and the certificate lookup.

type Limiters = typeof import('../../src/middlewares/rateLimiter.middleware');
const real = () => vi.importActual<Limiters>('../../src/middlewares/rateLimiter.middleware');

const appWith = (limiter: express.RequestHandler) => {
  const server = express();
  server.use(limiter);
  server.all('/', (_req, res) => void res.json({ ok: true }));
  return server;
};

const hit = async (limiter: express.RequestHandler, times: number) => {
  const server = appWith(limiter);
  const statuses: number[] = [];
  for (let i = 0; i < times; i++) statuses.push((await request(server).get('/')).status);
  return statuses;
};

describe('the real rate limits', () => {
  it.each([
    ['authRateLimiter', 20, 'sign-in and password attempts'],
    ['checkoutRateLimiter', 10, 'checkout sessions'],
    ['receiptEmailRateLimiter', 10, 'receipt emails'],
    ['reviewWriteRateLimiter', 30, 'review writes'],
    ['contactRateLimiter', 5, 'contact form messages'],
    ['certificateLookupRateLimiter', 30, 'certificate lookups'],
  ] as const)('%s lets %s requests through and then answers 429 (%s)', async (name, max, _what) => {
    const limiter = (await real())[name] as express.RequestHandler;
    const statuses = await hit(limiter, max + 2);
    expect(statuses.slice(0, max).every((s) => s === 200)).toBe(true);
    expect(statuses[max]).toBe(429);
    expect(statuses[max + 1]).toBe(429);
  }, 60_000);

  it('the general limiter allows 500 requests and then answers 429', async () => {
    const limiter = (await real()).generalRateLimiter as express.RequestHandler;
    const statuses = await hit(limiter, 502);
    expect(statuses.slice(0, 500).every((x) => x === 200)).toBe(true);
    expect(statuses[500]).toBe(429);
  }, 60_000);

  it('a 429 says so in plain words and tells the client when to retry', async () => {
    const limiter = (await real()).contactRateLimiter as express.RequestHandler;
    const server = appWith(limiter);
    for (let i = 0; i < 5; i++) await request(server).get('/');
    const res = await request(server).get('/');
    expect(res.status).toBe(429);
    expect(JSON.stringify(res.body)).toMatch(/too many|try again/i);
    expect(res.headers['retry-after'] ?? res.headers['ratelimit-reset']).toBeTruthy();
  });
});
