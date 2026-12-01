import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { rejectNulBytes } from '../../src/middlewares/input.middleware';
import { MAX_PAGE_SIZE, pagingParams, queryInt, querySearch, queryText } from '../../src/utils/validate';
import { bearer, cleanupThisFile, createUser, type TestUser } from '../helpers/db';
import { listRoutes, type RouteInfo } from '../helpers/routes';
import { AUTH_MATRIX, type Role } from './authMatrix';

afterAll(cleanupThisFile);

type Actor = 'guest' | Role;
const actorFor = (key: string): Actor => {
  const access = AUTH_MATRIX[key];
  if (access === 'public' || access === 'signature' || access === 'token') return 'guest';
  if (access === 'authenticated') return 'LEARNER';
  return access[0];
};

let people: Record<Role, TestUser>;
beforeAll(async () => {
  people = {
    LEARNER: await createUser({ role: 'LEARNER' }),
    FINANCE: await createUser({ role: 'FINANCE' }),
    ADMIN: await createUser({ role: 'ADMIN' }),
  };
});

const withParams: RouteInfo[] = listRoutes().filter((r) => r.method === 'GET' && r.path.includes(':') && AUTH_MATRIX[r.key] !== undefined);

describe('hostile values in the path of a GET route are never a 5xx', () => {
  const PATH_VALUES = ['%00', 'a'.repeat(3000), "'%20OR%201=1", '%2e%2e%2f%2e%2e%2f', '..%5c..%5c', '%ff%fe', '%'];

  it('covers the routes that take an id', () => {
    expect(withParams.length).toBeGreaterThan(30);
  });

  for (const route of withParams) {
    it(route.key, async () => {
      const actor = actorFor(route.key);
      const crashed: string[] = [];
      for (const value of PATH_VALUES) {
        const url = route.path.replace(/:[A-Za-z]+/g, value);
        let req = request(app).get(url);
        if (actor !== 'guest') req = req.set(bearer(people[actor]));
        const res = await req.buffer(true).parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
        if (res.status >= 500) crashed.push(`${value.slice(0, 20)} -> ${res.status} ${(res.body as Buffer).toString('utf8').slice(0, 100)}`);
      }
      expect(crashed, `${route.key} as ${actor} answered 5xx for: ${crashed.join(' | ')}`).toEqual([]);
    }, 60_000);
  }
});

describe('NUL characters are refused, not stored or searched for', () => {
  it('in a query string, with a plain 400 on any route', async () => {
    const res = await request(app).get('/api/courses?search=abc%00def');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('The request contains characters that are not allowed.');
  });

  it('in a JSON body, however deep, and in a key', async () => {
    for (const body of [{ name: 'a\u0000b' }, { nested: { list: ['ok', 'a\u0000b'] } }, { 'k\u0000ey': 'v' }]) {
      const res = await request(app).post('/api/auth/register').send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error).toBe('The request contains characters that are not allowed.');
    }
  });

  it('ordinary text, accents, emoji and tabs still go through', async () => {
    const res = await request(app).get(`/api/courses?search=${encodeURIComponent('café \u{1F600} tab\there')}`);
    expect(res.status).toBe(200);
  });

  it('the Stripe webhook (raw body, signed) is not affected', async () => {
    const res = await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json').send('{"a":"\\u0000"}');
    expect(res.status).toBe(400); // no signature, exactly as before
  });

  it('the middleware itself: clean requests pass, NUL anywhere is a 400 error, deep nesting is bounded', () => {
    const run = (req: object) => {
      let result: unknown = 'not called';
      rejectNulBytes(req as never, {} as never, ((err?: unknown) => { result = err ?? 'next'; }) as never);
      return result;
    };
    expect(run({ query: { a: 'b' }, body: { x: ['y'] } })).toBe('next');
    expect(run({ query: {}, body: undefined })).toBe('next');
    expect((run({ query: { a: '\u0000' }, body: {} }) as { statusCode: number }).statusCode).toBe(400);
    expect((run({ query: {}, body: { a: { b: { c: ['\u0000'] } } } }) as { statusCode: number }).statusCode).toBe(400);
    let deep: Record<string, unknown> = { v: '\u0000' };
    for (let i = 0; i < 20; i++) deep = { inner: deep };
    expect(run({ query: {}, body: deep })).toBe('next'); // beyond the depth limit it is not walked (a database error is still caught by the global handler)
  });
});

describe('query helpers', () => {
  it('queryText takes the first of a repeated value and ignores non-text', () => {
    expect(queryText('a')).toBe('a');
    expect(queryText(['a', 'b'])).toBe('a');
    expect(queryText({ a: 1 })).toBeUndefined();
    expect(queryText(undefined)).toBeUndefined();
    expect(queryText([1, 2])).toBeUndefined();
  });

  it('queryInt clamps, truncates, and gives undefined for anything that is not a number', () => {
    expect(queryInt('5', 1, 10)).toBe(5);
    expect(queryInt('0', 1, 10)).toBe(1);
    expect(queryInt('-7', 1, 10)).toBe(1);
    expect(queryInt('99999999999', 1, 10)).toBe(10);
    expect(queryInt('2.9', 1, 10)).toBe(2);
    expect(queryInt('1e1', 1, 100)).toBe(10);
    for (const bad of ['abc', '', ' ', 'NaN', 'Infinity', '-Infinity', undefined, null, {}, ['x']]) expect(queryInt(bad, 1, 10), String(bad)).toBeUndefined();
  });

  it('pagingParams: page at least 1, limit 1..100, absent stays absent', () => {
    expect(pagingParams('0', '0')).toEqual({ page: 1, limit: 1 });
    expect(pagingParams('-3', '-3')).toEqual({ page: 1, limit: 1 });
    expect(pagingParams('2', '999999')).toEqual({ page: 2, limit: MAX_PAGE_SIZE });
    expect(pagingParams(undefined, undefined)).toEqual({ page: undefined, limit: undefined });
    expect(pagingParams('abc', 'abc')).toEqual({ page: undefined, limit: undefined });
    expect(MAX_PAGE_SIZE).toBe(100);
  });

  it('querySearch trims and cuts very long text', () => {
    expect(querySearch('  hello  ')).toBe('hello');
    expect(querySearch('x'.repeat(5000))).toHaveLength(200);
    expect(querySearch('   ')).toBeUndefined();
    expect(querySearch(undefined)).toBeUndefined();
  });
});

describe('paging and years are clamped, not refused', () => {
  const asAdmin = (url: string) => request(app).get(url).set(bearer(people.ADMIN));
  const users = (body: { users?: unknown }) => JSON.stringify(body.users ?? body);

  it('page 0, negative, blank or text is page 1', async () => {
    const first = (await asAdmin('/api/users?page=1&limit=3')).body;
    for (const page of ['0', '-5', '', ' ', 'abc']) {
      const res = await asAdmin(`/api/users?page=${encodeURIComponent(page)}&limit=3`);
      expect(res.status, page).toBe(200);
      expect(users(res.body), page).toBe(users(first));
    }
  });

  it('a huge limit is capped at 100 and a zero or negative limit is 1', async () => {
    const huge = await asAdmin('/api/users?limit=999999');
    expect(huge.status).toBe(200);
    expect((huge.body.users ?? []).length).toBeLessThanOrEqual(100);
    for (const limit of ['0', '-4']) {
      const res = await asAdmin(`/api/users?limit=${limit}`);
      expect(res.status).toBe(200);
      expect((res.body.users ?? []).length).toBe(1);
    }
  });

  it('a repeated page value uses the first one', async () => {
    const a = await asAdmin('/api/users?page=1&page=2&limit=2');
    const b = await asAdmin('/api/users?page=1&limit=2');
    expect(users(a.body)).toBe(users(b.body));
  });

  it('the same clamping applies to courses, enrolments, certificates, reviews and finance lists', async () => {
    for (const url of ['/api/courses', '/api/courses/admin', '/api/enrollments/admin', '/api/certificates/admin', '/api/reviews/admin', '/api/finance/transactions']) {
      const who = url.startsWith('/api/finance') ? people.FINANCE : people.ADMIN;
      for (const q of ['page=0', 'page=-3', 'limit=0', 'limit=-1', 'limit=999999', 'page=abc&limit=abc']) {
        const res = await request(app).get(`${url}?${q}`).set(bearer(who));
        expect(res.status, `${url}?${q}`).toBe(200);
      }
    }
  });

  it('a finance year outside a sensible range is clamped and answers normally', async () => {
    for (const url of ['/api/finance/summary', '/api/finance/revenue/monthly', '/api/finance/revenue/by-course']) {
      for (const year of ['-1', '0', '1', '99999999', '1e9', 'abc', '2.5']) {
        expect((await asAdmin(`${url}?year=${year}`)).status, `${url} ${year}`).toBe(200);
      }
    }
  });
});
