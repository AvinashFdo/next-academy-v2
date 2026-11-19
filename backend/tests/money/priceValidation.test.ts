import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { currencyDecimals, priceProblem } from '../../src/utils/money';
import { bearer, cleanupThisFile, createCategory, createCourse, createUser, prisma, TAG, type TestUser } from '../helpers/db';

afterAll(cleanupThisFile);
afterEach(() => {
  process.env.PAYMENT_CURRENCY = 'USD';
});

let admin: TestUser;
let categoryId: string;
let counter = 0;

beforeAll(async () => {
  admin = await createUser({ role: 'ADMIN' });
  categoryId = (await createCategory()).id;
});

const body = (extra: Record<string, unknown>) => ({
  title: `${TAG} price rule ${++counter}`,
  shortDescription: 'A short description',
  description: 'A longer description of the test course',
  type: 'PAID',
  level: 'BEGINNER',
  duration: '1 hour',
  categoryId,
  ...extra,
});
const create = (extra: Record<string, unknown>) => request(app).post('/api/courses').set(bearer(admin)).send(body(extra));
const update = (id: string, extra: Record<string, unknown>) => request(app).put(`/api/courses/${id}`).set(bearer(admin)).send(extra);

describe('priceProblem (the rule itself)', () => {
  it.each([
    [49.99, 'USD', null],
    [49.9, 'USD', null],
    [50, 'USD', null],
    [0, 'USD', null],
    [0.01, 'USD', null],
    [4.35, 'USD', null], // float noise: 4.35 * 100 = 434.99999999999994
    [19.99, 'GBP', null],
    [1500, 'JPY', null],
  ])('accepts %s in %s', (value, currency, expected) => {
    expect(priceProblem(value, 'Price', currency)).toBe(expected);
  });

  it.each([
    [49.995, 'USD'],
    [49.999, 'USD'],
    [0.001, 'USD'],
    [1500.5, 'JPY'],
    [-1, 'USD'],
    [-0.01, 'USD'],
    [Number.NaN, 'USD'],
    [Number.POSITIVE_INFINITY, 'USD'],
    ['49.99', 'USD'],
    [null, 'USD'],
    [undefined, 'USD'],
  ])('rejects %s in %s', (value, currency) => {
    expect(priceProblem(value, 'Price', currency)).toMatch(/Price/);
  });

  it('knows each currency\'s decimals', () => {
    expect(currencyDecimals('USD')).toBe(2);
    expect(currencyDecimals('AED')).toBe(2);
    expect(currencyDecimals('GBP')).toBe(2);
    expect(currencyDecimals('JPY')).toBe(0);
  });

  it('says what is wrong in a sentence', () => {
    expect(priceProblem(49.995, 'Price', 'USD')).toBe('Price can have at most 2 decimal places (USD).');
    expect(priceProblem(1500.5, 'Price', 'JPY')).toBe('Price must be a whole number (JPY has no decimal places).');
    expect(priceProblem(-5, 'Compare-at price', 'USD')).toBe('Compare-at price cannot be negative.');
  });
});

describe('creating a course', () => {
  it('accepts 49.99 and 49.9', async () => {
    for (const price of [49.99, 49.9]) {
      const res = await create({ price });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body.course.price).toBe(price);
    }
  });

  it('rejects 49.995 with a clear message and creates nothing', async () => {
    const before = await prisma.course.count({ where: { slug: { startsWith: `${TAG}-` } } });
    const res = await create({ price: 49.995 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Price can have at most 2 decimal places (USD).');
    expect(await prisma.course.count({ where: { slug: { startsWith: `${TAG}-` } } })).toBe(before);
  });

  it('rejects a negative price and a negative compare-at price', async () => {
    const price = await create({ price: -10 });
    expect(price.status).toBe(400);
    expect(price.body.error).toMatch(/cannot be negative/);
    const compare = await create({ price: 10, compareAtPrice: -1 });
    expect(compare.status).toBe(400);
    expect(compare.body.error).toMatch(/Compare-at price cannot be negative/);
  });

  it('rejects a compare-at price with too many decimals, and reports both problems', async () => {
    const one = await create({ price: 10, compareAtPrice: 99.999 });
    expect(one.status).toBe(400);
    expect(one.body.error).toBe('Compare-at price can have at most 2 decimal places (USD).');
    const both = await create({ price: 10.555, compareAtPrice: 99.999 });
    expect(both.body.error).toContain('Price can have');
    expect(both.body.error).toContain('Compare-at price can have');
  });

  it('rejects a price that is not a number', async () => {
    const res = await create({ price: '49.99' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Price must be a number.');
  });

  it('does not check the price of a free course, which is always stored as 0', async () => {
    const res = await create({ type: 'FREE', price: 49.995 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.course.price).toBe(0);
  });

  it('applies the configured currency: JPY takes 1500 and rejects 1500.5', async () => {
    process.env.PAYMENT_CURRENCY = 'JPY';
    const ok = await create({ price: 1500 });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const bad = await create({ price: 1500.5 });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Price must be a whole number (JPY has no decimal places).');
    // 49.99 is fine in USD but not in a zero-decimal currency.
    expect((await create({ price: 49.99 })).status).toBe(400);
  });
});

describe('updating a course', () => {
  it('accepts 49.99 and 49.9, rejects 49.995 and negatives, and changes nothing when it rejects', async () => {
    const course = await createCourse({ price: 20 });
    for (const price of [49.99, 49.9]) {
      const res = await update(course.id, { price });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
    for (const price of [49.995, -5]) {
      const res = await update(course.id, { price });
      expect(res.status).toBe(400);
    }
    expect((await prisma.course.findUniqueOrThrow({ where: { id: course.id } })).price).toBe(49.9);
  });

  it('checks the compare-at price on update too', async () => {
    const course = await createCourse({ price: 20 });
    expect((await update(course.id, { compareAtPrice: 29.999 })).status).toBe(400);
    expect((await update(course.id, { compareAtPrice: 29.99 })).status).toBe(200);
    expect((await update(course.id, { compareAtPrice: null })).status).toBe(200);
  });

  it('applies the configured currency on update', async () => {
    const course = await createCourse({ price: 20 });
    process.env.PAYMENT_CURRENCY = 'JPY';
    expect((await update(course.id, { price: 1500 })).status).toBe(200);
    expect((await update(course.id, { price: 1500.5 })).status).toBe(400);
  });

  it('lets an unrelated edit through even when the stored price is untouched', async () => {
    const course = await createCourse({ price: 20 });
    expect((await update(course.id, { shortDescription: 'New short description' })).status).toBe(200);
  });

  it('only admins can change a price', async () => {
    const course = await createCourse({ price: 20 });
    const learner = await createUser();
    const finance = await createUser({ role: 'FINANCE' });
    expect((await request(app).put(`/api/courses/${course.id}`).set(bearer(learner)).send({ price: 1 })).status).toBe(403);
    expect((await request(app).put(`/api/courses/${course.id}`).set(bearer(finance)).send({ price: 1 })).status).toBe(403);
    expect((await request(app).put(`/api/courses/${course.id}`).send({ price: 1 })).status).toBe(401);
    expect((await prisma.course.findUniqueOrThrow({ where: { id: course.id } })).price).toBe(20);
  });
});
