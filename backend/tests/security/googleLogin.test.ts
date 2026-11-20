import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { cleanupThisFile, createUser, prisma, TAG } from '../helpers/db';
import { settledLogs } from '../helpers/payments';

// Only the two network calls to Google are replaced; account matching and linking run for real.
const google = vi.hoisted(() => ({
  payload: null as null | Record<string, unknown>,
  exchangeError: null as null | Error,
  verifyError: null as null | Error,
  audiences: [] as unknown[],
}));

vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    async getToken() {
      if (google.exchangeError) throw google.exchangeError;
      return { tokens: { id_token: 'fake-id-token' } };
    }
    async verifyIdToken(opts: { audience: unknown }) {
      google.audiences.push(opts.audience);
      if (google.verifyError) throw google.verifyError;
      return { getPayload: () => google.payload };
    }
  },
}));

afterAll(cleanupThisFile);
beforeEach(() => {
  google.payload = null;
  google.exchangeError = null;
  google.verifyError = null;
  google.audiences = [];
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

let n = 0;
const identity = (over: Record<string, unknown> = {}) => ({
  sub: `google-${TAG}-${++n}`,
  email: `${TAG}-g${n}@test.invalid`,
  email_verified: true,
  name: 'Gina Google',
  picture: 'https://example.invalid/pic.png',
  ...over,
});
const signIn = (payload: Record<string, unknown>) => {
  google.payload = payload;
  return request(app).post('/api/auth/google').send({ code: 'one-time-code' });
};

describe('a brand-new Google sign-in', () => {
  it('creates a learner (never staff), verified email required, and sends one welcome', async () => {
    const g = identity();
    const res = await signIn(g);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.user).toMatchObject({ email: g.email, role: 'LEARNER', status: 'ACTIVE' });
    expect(res.body.token).toBeTruthy();
    const row = await prisma.user.findUniqueOrThrow({ where: { email: g.email } });
    expect(row).toMatchObject({ googleId: g.sub, authProvider: 'GOOGLE', role: 'LEARNER', password: null });
    expect(await settledLogs({ template: 'welcome-google', toEmail: g.email }, 1)).toHaveLength(1);
    expect(google.audiences).toEqual([process.env.GOOGLE_CLIENT_ID]);
  });

  it('stores the address lower-cased even if Google sends capitals', async () => {
    const g = identity();
    const res = await signIn({ ...g, email: g.email.toUpperCase() });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.user.email).toBe(g.email);
    expect((await prisma.user.findUniqueOrThrow({ where: { googleId: g.sub } })).email).toBe(g.email);
  });

  it('is refused when Google has not verified the email, and creates nothing', async () => {
    const g = identity({ email_verified: false });
    const res = await signIn(g);
    expect(res.status).toBe(403);
    expect(await prisma.user.count({ where: { email: g.email } })).toBe(0);
  });

  it('two first sign-ins at the same moment make one account and one welcome', async () => {
    const g = identity();
    google.payload = g;
    const [a, b] = await Promise.all([
      request(app).post('/api/auth/google').send({ code: 'c1' }),
      request(app).post('/api/auth/google').send({ code: 'c2' }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await prisma.user.count({ where: { email: g.email } })).toBe(1);
    expect(await settledLogs({ template: 'welcome-google', toEmail: g.email }, 1)).toHaveLength(1);
  });
});

describe('an existing account with the same email', () => {
  it('is linked when Google verified the email, with one notice, and keeps its role and password', async () => {
    const user = await createUser();
    const g = identity({ email: user.email.toUpperCase() }); // matched case-insensitively
    const res = await signIn(g);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.user.id).toBe(user.id);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.googleId).toBe(g.sub);
    expect(row.password).not.toBeNull();
    expect(row.authProvider).toBe('LOCAL');
    expect(await settledLogs({ template: 'google-linked', toEmail: user.email }, 1)).toHaveLength(1);

    // Signing in again is by Google id and sends no second notice.
    expect((await signIn(g)).status).toBe(200);
    expect(await settledLogs({ template: 'google-linked', toEmail: user.email }, 1)).toHaveLength(1);
  });

  it('is NOT linked when Google has not verified the email (that would hand over the account)', async () => {
    const user = await createUser();
    const res = await signIn(identity({ email: user.email, email_verified: false }));
    expect(res.status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).googleId).toBeNull();
  });

  it('never overwrites a Google id it already has', async () => {
    const user = await createUser({ googleId: `original-${TAG}` });
    const res = await signIn(identity({ email: user.email }));
    expect(res.status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).googleId).toBe(`original-${TAG}`);
  });

  it('a Google id already attached to one account cannot be linked to another', async () => {
    const first = await createUser();
    const second = await createUser();
    const g = identity({ email: first.email });
    expect((await signIn(g)).status).toBe(200);
    const res = await signIn({ ...g, email: second.email });
    // The Google id belongs to `first`: the sign-in is to that account, `second` is untouched.
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(first.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: second.id } })).googleId).toBeNull();
  });

  it('sign-in by Google id ignores a changed email on Google\'s side', async () => {
    const g = identity();
    const created = await signIn(g);
    const again = await signIn({ ...g, email: `${TAG}-changed@test.invalid` });
    expect(again.body.user.id).toBe(created.body.user.id);
    expect(again.body.user.email).toBe(g.email);
  });
});

describe('who may use Google at all', () => {
  it('staff accounts are refused even when the Google id matches', async () => {
    for (const role of ['ADMIN', 'FINANCE'] as const) {
      const staff = await createUser({ role, googleId: `staff-${TAG}-${role}` });
      expect((await signIn(identity({ sub: `staff-${TAG}-${role}`, email: staff.email }))).status, role).toBe(403);
      const byEmail = await createUser({ role });
      expect((await signIn(identity({ email: byEmail.email }))).status, `${role} by email`).toBe(403);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: byEmail.id } })).googleId).toBeNull();
    }
  });

  it('a deactivated account is refused', async () => {
    const off = await createUser({ status: 'INACTIVE', googleId: `off-${TAG}` });
    expect((await signIn(identity({ sub: `off-${TAG}`, email: off.email }))).status).toBe(403);
  });
});

describe('Google answering badly', () => {
  it('a failed code exchange, a failed token check, and an incomplete token are all 400', async () => {
    google.exchangeError = new Error('invalid_grant');
    expect((await request(app).post('/api/auth/google').send({ code: 'x' })).status).toBe(400);
    google.exchangeError = null;

    google.verifyError = new Error('Wrong recipient');
    expect((await request(app).post('/api/auth/google').send({ code: 'x' })).status).toBe(400);
    google.verifyError = null;

    expect((await signIn({ email: 'no-subject@test.invalid', email_verified: true })).status).toBe(400);
    expect((await signIn({ sub: 'no-email', email_verified: true })).status).toBe(400);
  });

  it('answers 503 when Google sign-in is not configured, and 400 without a code', async () => {
    expect((await request(app).post('/api/auth/google').send({})).status).toBe(400);
    const secret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_SECRET;
    try {
      expect((await signIn(identity())).status).toBe(503);
    } finally {
      process.env.GOOGLE_CLIENT_SECRET = secret;
    }
  });
});
