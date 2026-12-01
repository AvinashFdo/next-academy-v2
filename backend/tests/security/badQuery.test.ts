import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { bearer, cleanupThisFile, createUser, type TestUser } from '../helpers/db';
import { listRoutes, type RouteInfo } from '../helpers/routes';
import { AUTH_MATRIX, type Role } from './authMatrix';

afterAll(cleanupThisFile);

// Every GET route is sent hostile query strings, as the role allowed to call it: paging values
// (zero, negative, huge, text, repeated), dates (unreadable, back-to-front), years, enum filters
// with unknown values, sort fields, and very long search text. The answer may be a 4xx or a
// normal result, but never a 5xx: a 5xx means a query value reached code that trusted it.

const NAMES = {
  paging: ['page', 'limit'],
  dates: ['from', 'to', 'year'],
  enums: ['status', 'type', 'level', 'role', 'scope', 'format', 'paymentStatus', 'sections', 'variant', 'category', 'subCategory', 'featured', 'attention', 'cascade', 'fresh'],
  ids: ['courseId', 'userId', 'token', 'number'],
  numbers: ['minPrice', 'maxPrice'],
  text: ['search', 'q'],
  sort: ['sort'],
};

const pairs = (names: string[], value: string) => names.map((n) => `${n}=${encodeURIComponent(value)}`).join('&');
const repeat = (names: string[], values: string[]) => names.flatMap((n) => values.map((v) => `${n}=${encodeURIComponent(v)}`)).join('&');

const ATTACKS: { label: string; query: string }[] = [
  ...['0', '-1', '-3', '999999999999', '1e9', 'abc', '0x10', '1.5', '', ' ', 'NaN', 'Infinity', '-Infinity', '9007199254740993'].flatMap((v) => [
    { label: `page and limit = ${JSON.stringify(v)}`, query: pairs(['page', 'limit'], v) },
    { label: `limit alone = ${JSON.stringify(v)}`, query: `limit=${encodeURIComponent(v)}` },
    { label: `page alone = ${JSON.stringify(v)}`, query: `page=${encodeURIComponent(v)}` },
  ]),
  { label: 'page 0 with limit 0', query: 'page=0&limit=0' },
  { label: 'page and limit repeated', query: 'page=1&page=2&limit=3&limit=4' },
  { label: 'page and limit as arrays', query: 'page[]=1&limit[]=5' },
  { label: 'nested objects', query: 'page[a]=b&limit[a][b]=c&search[x]=y&status[]=A&status[]=B' },
  { label: 'unreadable dates', query: pairs(['from', 'to'], 'not-a-date') },
  { label: 'impossible dates', query: pairs(['from', 'to'], '9999-99-99') },
  { label: 'from after to', query: 'from=2030-01-01&to=2000-01-01' },
  { label: 'dates with time and zone junk', query: 'from=2026-13-45T99:99:99Z&to=%00' },
  ...['abc', '-1', '0', '99999999', '1e9', '2.5', 'NaN', ''].map((v) => ({ label: `year = ${JSON.stringify(v)}`, query: `year=${encodeURIComponent(v)}` })),
  { label: 'unknown enum values', query: pairs(NAMES.enums, 'BOGUS') },
  { label: 'empty enum values', query: pairs(NAMES.enums, '') },
  { label: 'enum values repeated', query: repeat(NAMES.enums, ['A', 'B']) },
  { label: 'ids and tokens as junk', query: pairs(NAMES.ids, "' OR 1=1 --") },
  { label: 'prices as text and negatives', query: 'minPrice=abc&maxPrice=-1' },
  { label: 'prices reversed and huge', query: 'minPrice=99999999999&maxPrice=1' },
  { label: 'unknown sort fields', query: 'sort=BOGUS' },
  { label: 'sort fields that look like attacks', query: `sort=${encodeURIComponent('createdAt; DROP TABLE users')}` },
  { label: 'sort fields that are object keys', query: 'sort=__proto__&sort=constructor&sort=toString' },
  { label: 'very long search text', query: pairs(NAMES.text, 'x'.repeat(5000)) },
  { label: 'search with wildcard and control characters', query: `search=${encodeURIComponent('%_\\\u0000\u0007*')}&q=${encodeURIComponent('%%%%')}` },
  { label: 'search with only spaces', query: 'search=%20%20%20&q=%20' },
  { label: 'every parameter very long', query: pairs([...NAMES.paging, ...NAMES.dates, ...NAMES.enums, ...NAMES.ids, ...NAMES.numbers, ...NAMES.text, ...NAMES.sort], 'z'.repeat(2000)) },
];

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

const gets: RouteInfo[] = listRoutes().filter((r) => r.method === 'GET' && AUTH_MATRIX[r.key] !== undefined);

describe('no query string can make a GET route crash', () => {
  it('covers every GET route', () => {
    expect(gets.length).toBeGreaterThan(50);
  });

  for (const route of gets) {
    it(route.key, async () => {
      const actor = actorFor(route.key);
      const url = route.path.replace(/:[A-Za-z]+/g, 'zz-no-such-id');
      const crashed: string[] = [];
      for (const attack of ATTACKS) {
        let req = request(app).get(`${url}?${attack.query}`);
        if (actor !== 'guest') req = req.set(bearer(people[actor]));
        const res = await req.buffer(true).parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
        if (res.status >= 500) crashed.push(`${attack.label} -> ${res.status} ${(res.body as Buffer).toString('utf8').slice(0, 100)}`);
      }
      expect(crashed, `${route.key} as ${actor} answered 5xx for:\n${crashed.join('\n')}`).toEqual([]);
    }, 120_000);
  }
});
