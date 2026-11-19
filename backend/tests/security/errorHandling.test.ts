import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { Prisma } from '../../src/generated/prisma';
import { bearer, cleanupThisFile, createCategory, createUser, prisma } from '../helpers/db';

afterAll(cleanupThisFile);
afterEach(() => {
  vi.restoreAllMocks();
  process.env.NODE_ENV = 'test';
});

const SECRET_TEXT = 'boom: password=hunter2 at /srv/app/src/secret.ts:42';

describe('a bad token is a 401, never a 500', () => {
  const me = (token: string) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  const secret = () => process.env.JWT_SECRET as string;

  it('garbage, wrong secret, expired and not-yet-valid tokens all get one plain 401', async () => {
    const user = await createUser();
    const claims = { id: user.id, email: user.email, role: 'LEARNER' };
    const tokens = {
      garbage: 'not-a-jwt',
      'wrong secret': jwt.sign(claims, 'some-other-secret'),
      expired: jwt.sign(claims, secret(), { expiresIn: -10 }),
      'not yet valid': jwt.sign(claims, secret(), { notBefore: '1h' }),
    };
    for (const [name, token] of Object.entries(tokens)) {
      const res = await me(token);
      expect(res.status, name).toBe(401);
      expect(res.body, name).toEqual({ error: 'Invalid or expired token' });
    }
  });

  // KNOWN FAILING, reported and waiting for approval: verifyToken does not pin the algorithm, so a
  // token signed with the right secret using HS384 or HS512 is accepted. Not exploitable without
  // the secret; pinning HS256 in utils/jwt.ts is the one-line hardening.
  it('only the algorithm the app signs with (HS256) is accepted', async () => {
    const user = await createUser();
    const claims = { id: user.id, email: user.email, role: 'LEARNER' };
    for (const algorithm of ['HS384', 'HS512'] as const) {
      const res = await me(jwt.sign(claims, secret(), { algorithm, expiresIn: '1h' }));
      expect(res.status, algorithm).toBe(401);
    }
  });

  it('the staff routes answer the same way, so the app signs the user out', async () => {
    const res = await request(app).get('/api/finance/summary').set('Authorization', 'Bearer not-a-jwt');
    expect(res.status).toBe(401);
  });

  it('a valid token for a missing or inactive user is also 401', async () => {
    const user = await createUser();
    await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });
    expect((await me(user.token)).status).toBe(401);
  });
});

describe('the global error handler never shows internals in production', () => {
  const asProduction = () => { process.env.NODE_ENV = 'production'; };

  it('an unexpected error becomes a fixed sentence, with none of its text or stack', async () => {
    const user = await createUser();
    asProduction();
    vi.spyOn(prisma.user, 'findUnique').mockRejectedValueOnce(new Error(SECRET_TEXT));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await request(app).get('/api/auth/me').set(bearer(user));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Something went wrong' });
    expect(JSON.stringify(res.body) + res.text).not.toMatch(/hunter2|secret\.ts|boom|stack/i);
  });

  it('an unknown database error is "Database error", without its code or meta', async () => {
    const user = await createUser();
    asProduction();
    vi.spyOn(prisma.user, 'findUnique').mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError(`${SECRET_TEXT} invalid column`, { code: 'P2999', clientVersion: 'x', meta: { table: 'users' } })
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await request(app).get('/api/auth/me').set(bearer(user));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Database error' });
  });

  it('a malformed Prisma query is "Invalid request data", without the validation text', async () => {
    const user = await createUser();
    asProduction();
    vi.spyOn(prisma.user, 'findUnique').mockRejectedValueOnce(new Prisma.PrismaClientValidationError(`${SECRET_TEXT} Unknown argument`, { clientVersion: 'x' }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await request(app).get('/api/auth/me').set(bearer(user));
    expect(res.body).toEqual({ error: 'Invalid request data' });
  });

  it('a unique-constraint clash reports the field, not the database message', async () => {
    const category = await createCategory();
    const admin = await createUser({ role: 'ADMIN' });
    asProduction();
    vi.spyOn(prisma.category, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.category, 'create').mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError(`${SECRET_TEXT}`, { code: 'P2002', clientVersion: 'x', meta: { target: ['slug'] } })
    );
    const res = await request(app).post('/api/categories').set(bearer(admin)).send({ name: category.name });
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).not.toMatch(/hunter2|secret\.ts/);
  });
});

describe('a body the parser cannot read is a 4xx with a plain sentence', () => {
  const post = (raw: string, type = 'application/json') =>
    request(app).post('/api/auth/login').set('Content-Type', type).send(raw);

  it('broken JSON: 400', async () => {
    const res = await post('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'The request body is not valid JSON.' });
  });

  it('a bare JSON string: 400 (the parser is strict)', async () => {
    expect((await post('"text"')).status).toBe(400);
  });

  it('a body over the size limit: 413, and nothing about limits or paths is shown', async () => {
    const res = await post(JSON.stringify({ email: 'x'.repeat(200_000) }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'The request is too large.' });
  });

  it('an unsupported charset or encoding is a 4xx, not a 500', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json; charset=utf-7').send('{"a":1}');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});
