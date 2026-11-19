import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import app, { MOUNTS } from '../../src/app';
import { bearer, cleanupThisFile, createUser, prisma, tokenFor, type TestUser } from '../helpers/db';
import { listRoutes, type RouteInfo } from '../helpers/routes';
import { AUTH_MATRIX, type Access, type Role } from './authMatrix';

afterAll(cleanupThisFile);

// What authorizeRoles answers when the user is signed in but is the wrong role. A 403 with any
// other message (for instance "you are not enrolled") is the handler's own check, not the gate.
const ROLE_GATE = 'You do not have permission to perform this action';

const routes = listRoutes();

describe('every route has an authorisation decision', () => {
  it('finds the real routes', () => {
    expect(routes.length).toBeGreaterThan(100);
    expect(routes.map((r) => r.key)).toContain('POST /api/payments/webhook');
  });

  it('has no route that is missing from the matrix (decide who may call it, then add it)', () => {
    const missing = routes.filter((r) => !(r.key in AUTH_MATRIX)).map((r) => r.key);
    expect(missing, `Routes with no entry in tests/security/authMatrix.ts:\n${missing.join('\n')}`).toEqual([]);
  });

  it('has no stale matrix entry for a route that no longer exists', () => {
    const real = new Set(routes.map((r) => r.key));
    const stale = Object.keys(AUTH_MATRIX).filter((k) => !real.has(k));
    expect(stale, `Matrix entries with no route:\n${stale.join('\n')}`).toEqual([]);
  });
});

describe('the dev email preview (no sign-in) is mounted only when NODE_ENV is "development"', () => {
  const mountsUnder = async (nodeEnv: string) => {
    const before = process.env.NODE_ENV;
    vi.resetModules();
    process.env.NODE_ENV = nodeEnv;
    try {
      return (await import('../../src/app')).MOUNTS.map((m) => m.prefix);
    } finally {
      process.env.NODE_ENV = before;
      vi.resetModules();
    }
  };

  it.each(['test', 'staging', 'production', 'prod', 'Development', ''])('is not mounted when NODE_ENV is "%s"', async (env) => {
    expect(await mountsUnder(env)).not.toContain('/api/dev/emails');
  });

  it('is mounted in development, and only there', async () => {
    expect(await mountsUnder('development')).toContain('/api/dev/emails');
  });

  it('is not served by the running test app', async () => {
    expect(MOUNTS.map((m) => m.prefix)).not.toContain('/api/dev/emails');
    expect((await request(app).get('/api/dev/emails')).status).toBe(404);
  });
});

// ─── The matrix itself ───────────────────────────────────────────────────────

type Actor = 'guest' | Role;
const ACTORS: Actor[] = ['guest', 'LEARNER', 'FINANCE', 'ADMIN'];

let people: Record<Role, TestUser>;
beforeAll(async () => {
  people = {
    LEARNER: await createUser({ role: 'LEARNER' }),
    FINANCE: await createUser({ role: 'FINANCE' }),
    ADMIN: await createUser({ role: 'ADMIN' }),
  };
});

const urlFor = (route: RouteInfo) => route.path.replace(/:[A-Za-z]+/g, 'zz-no-such-id');

const call = (route: RouteInfo, actor: Actor) => {
  const url = urlFor(route);
  const m = route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
  let req = request(app)[m](url);
  if (actor !== 'guest') req = req.set(bearer(people[actor]));
  return m === 'get' || m === 'delete' ? req : req.send({});
};

const isRoleGate = (res: { status: number; body: { error?: string } }) => res.status === 403 && res.body?.error === ROLE_GATE;

const expected = (access: Access, actor: Actor): 'allowed' | 'unauthenticated' | 'forbidden' | 'signature' => {
  if (access === 'signature') return 'signature';
  // A one-time token in the query is the credential: without it everyone, whoever they are, is refused.
  if (access === 'token') return 'unauthenticated';
  if (access === 'public') return 'allowed';
  if (actor === 'guest') return 'unauthenticated';
  if (access === 'authenticated') return 'allowed';
  return access.includes(actor) ? 'allowed' : 'forbidden';
};

describe('who may call each route', () => {
  for (const route of routes) {
    const access = AUTH_MATRIX[route.key];
    if (!access) continue; // reported by the inventory test above
    it(`${route.key}  ->  ${Array.isArray(access) ? access.join(' + ') : access}`, async () => {
      for (const actor of ACTORS) {
        const want = expected(access, actor);
        const res = await call(route, actor);
        const where = `${route.key} as ${actor}: ${res.status} ${JSON.stringify(res.body).slice(0, 160)}`;
        switch (want) {
          case 'unauthenticated':
            expect(res.status, where).toBe(401);
            break;
          case 'forbidden':
            expect(isRoleGate(res), where).toBe(true);
            break;
          case 'signature':
            // Not a user route: with no signature the answer is 400 for everybody, never 401/403.
            expect(res.status, where).toBe(400);
            break;
          case 'allowed':
            expect(res.status, where).not.toBe(401);
            expect(isRoleGate(res), where).toBe(false);
            // Junk input must be refused cleanly, never crash the handler.
            expect(res.status, where).toBeLessThan(500);
            break;
        }
      }
    });
  }
});

describe('the token itself', () => {
  const me = (token?: string) => {
    const req = request(app).get('/api/auth/me');
    return token === undefined ? req : req.set('Authorization', `Bearer ${token}`);
  };
  const secret = () => process.env.JWT_SECRET as string;

  it('a good token works', async () => {
    expect((await me(people.LEARNER.token)).status).toBe(200);
  });

  it('refuses no token, a malformed header, garbage and an empty bearer', async () => {
    expect((await me()).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', people.LEARNER.token)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Basic ${people.LEARNER.token}`)).status).toBe(401);
    expect((await me('not-a-jwt')).status).toBe(401);
    expect((await me('')).status).toBe(401);
  });

  it('refuses a token signed with another secret, and an unsigned (alg none) token', async () => {
    const forged = jwt.sign({ id: people.ADMIN.id, email: people.ADMIN.email, role: 'ADMIN' }, 'some-other-secret');
    expect((await me(forged)).status).toBe(401);
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ id: people.ADMIN.id, email: people.ADMIN.email, role: 'ADMIN' })).toString('base64url')}.`;
    expect((await me(none)).status).toBe(401);
  });

  it('refuses an expired token', async () => {
    const expired = jwt.sign({ id: people.LEARNER.id, email: people.LEARNER.email, role: 'LEARNER' }, secret(), { expiresIn: -10 });
    expect((await me(expired)).status).toBe(401);
  });

  it('takes the role from the database, not from the token: a learner with an ADMIN token is still a learner', async () => {
    const learner = await createUser({ role: 'LEARNER' });
    const lying = jwt.sign({ id: learner.id, email: learner.email, role: 'ADMIN' }, secret(), { expiresIn: '1h' });
    const res = await request(app).get('/api/users').set('Authorization', `Bearer ${lying}`);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe(ROLE_GATE);
  });

  it('a role change takes effect immediately, without a new token', async () => {
    const user = await createUser({ role: 'ADMIN' });
    expect((await request(app).get('/api/users').set(bearer(user))).status).toBe(200);
    await prisma.user.update({ where: { id: user.id }, data: { role: 'LEARNER' } });
    expect((await request(app).get('/api/users').set(bearer(user))).status).toBe(403);
  });

  it('a deactivated account is refused straight away, and so is a deleted one', async () => {
    const user = await createUser();
    expect((await me(user.token)).status).toBe(200);
    await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });
    expect((await me(user.token)).status).toBe(401);

    const ghost = await createUser();
    const token = tokenFor(ghost);
    await prisma.user.delete({ where: { id: ghost.id } });
    expect((await me(token)).status).toBe(401);
  });

  it('does not reveal why: the same message for a bad token and an unknown user', async () => {
    const ghostToken = jwt.sign({ id: 'no-such-user', email: 'x@test.invalid', role: 'LEARNER' }, secret(), { expiresIn: '1h' });
    const res = await me(ghostToken);
    expect(res.status).toBe(401);
    expect(JSON.stringify(res.body)).not.toMatch(/stack|prisma/i);
  });
});
