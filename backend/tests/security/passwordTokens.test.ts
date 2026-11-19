import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { sentMail, waitUntil } from '../setup/mail';
import { bearer, cleanupThisFile, createUser, PASSWORD, prisma, TAG, type TestUser } from '../helpers/db';
import { emailLogs, settledLogs } from '../helpers/payments';

afterAll(cleanupThisFile);
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const NEW_PASSWORD = 'Brand-new-pass-77';
const MINUTE = 60_000;

const forgot = (email: string) => request(app).post('/api/auth/forgot-password').send({ email });
const reset = (token: string, password = NEW_PASSWORD) => request(app).post('/api/auth/reset-password').send({ token, password });
const validate = (token: string) => request(app).get('/api/auth/reset-password/validate').query({ token });
const login = (email: string, password: string) => request(app).post('/api/auth/login').send({ email, password });

/** The raw token from the most recent email to `address` (it is only ever sent, never stored). */
const tokenSentTo = async (address: string, after = 0): Promise<string> => {
  let token = '';
  await waitUntil(() => {
    const mail = sentMail.slice(after).filter((m) => m.to === address).at(-1);
    token = /token=([0-9a-f]{64})/.exec(`${mail?.html ?? ''} ${mail?.text ?? ''}`)?.[1] ?? '';
    return !!token;
  }, `a reset link emailed to ${address}`);
  return token;
};

const stored = (id: string) => prisma.user.findUniqueOrThrow({ where: { id }, select: { passwordResetToken: true, passwordResetExpires: true, password: true } });

/** A learner with a reset link in hand. */
const withResetLink = async () => {
  const user = await createUser();
  const before = sentMail.length;
  expect((await forgot(user.email)).status).toBe(200);
  return { user, token: await tokenSentTo(user.email, before) };
};

describe('requesting a reset', () => {
  it('answers the same way for a known and an unknown address, and emails only the known one', async () => {
    const known = await createUser();
    const ghost = `${TAG}-nobody@test.invalid`;
    const a = await forgot(known.email);
    const b = await forgot(ghost);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body).toEqual(b.body);
    await tokenSentTo(known.email);
    expect(sentMail.filter((m) => m.to === ghost)).toHaveLength(0);
    expect(await prisma.user.count({ where: { email: ghost } })).toBe(0);
  });

  it('stores only a SHA-256 hash of the token, never the token', async () => {
    const { user, token } = await withResetLink();
    const row = await stored(user.id);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(row.passwordResetToken).toBe(sha256(token));
    expect(row.passwordResetToken).not.toBe(token);
  });

  it('expires after 30 minutes', async () => {
    const { user } = await withResetLink();
    const row = await stored(user.id);
    const minutes = (row.passwordResetExpires!.getTime() - Date.now()) / MINUTE;
    expect(minutes).toBeGreaterThan(28);
    expect(minutes).toBeLessThanOrEqual(30.1);
  });

  it('a Google-only account gets nothing to reset', async () => {
    const google = await createUser({ password: null, googleId: `g-${TAG}-1` });
    await forgot(google.email);
    expect((await stored(google.id)).passwordResetToken).toBeNull();
    expect(sentMail.filter((m) => m.to === google.email)).toHaveLength(0);
  });

  it('a new request replaces the old link: only the newest works', async () => {
    const user = await createUser();
    let before = sentMail.length;
    await forgot(user.email);
    const first = await tokenSentTo(user.email, before);
    before = sentMail.length;
    await forgot(user.email);
    const second = await tokenSentTo(user.email, before);
    expect(second).not.toBe(first);
    expect((await validate(first)).body).toEqual({ valid: false });
    expect((await reset(first)).status).toBe(400);
    expect((await validate(second)).body).toEqual({ valid: true });
    expect((await reset(second)).status).toBe(200);
  });
});

describe('using a reset link', () => {
  it('sets the new password, ends the old one, and tells the owner', async () => {
    const { user, token } = await withResetLink();
    expect((await validate(token)).body).toEqual({ valid: true });
    const res = await reset(token);
    expect(res.status).toBe(200);

    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
    expect((await login(user.email, PASSWORD)).status).toBe(401);
    const row = await stored(user.id);
    expect(row.passwordResetToken).toBeNull();
    expect(row.passwordResetExpires).toBeNull();
    await settledLogs({ template: 'password-changed', toEmail: user.email }, 1);
    expect(await emailLogs({ template: 'password-changed', toEmail: user.email })).toHaveLength(1);
  });

  it('is single-use: the same link a second time is refused and changes nothing', async () => {
    const { user, token } = await withResetLink();
    expect((await reset(token, NEW_PASSWORD)).status).toBe(200);
    const again = await reset(token, 'Another-pass-1234');
    expect(again.status).toBe(400);
    expect(again.body.error).toMatch(/expired or has already been used/);
    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
    expect((await login(user.email, 'Another-pass-1234')).status).toBe(401);
    expect((await validate(token)).body).toEqual({ valid: false });
  });

  it('an expired link is refused, and the password is untouched', async () => {
    const { user, token } = await withResetLink();
    await prisma.user.update({ where: { id: user.id }, data: { passwordResetExpires: new Date(Date.now() - 1000) } });
    expect((await validate(token)).body).toEqual({ valid: false });
    expect((await reset(token)).status).toBe(400);
    expect((await login(user.email, PASSWORD)).status).toBe(200);
  });

  it('a too-short password is refused and does not use the link up', async () => {
    const { token } = await withResetLink();
    expect((await reset(token, 'short')).status).toBe(400);
    expect((await validate(token)).body).toEqual({ valid: true });
    expect((await reset(token)).status).toBe(200);
  });

  it('two requests at the same moment: exactly one wins, and the password is the winner\'s', async () => {
    const { user, token } = await withResetLink();
    const [a, b] = await Promise.all([reset(token, 'Winner-pass-AAAA1'), reset(token, 'Winner-pass-BBBB2')]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);
    const winner = a.status === 200 ? 'Winner-pass-AAAA1' : 'Winner-pass-BBBB2';
    const loser = a.status === 200 ? 'Winner-pass-BBBB2' : 'Winner-pass-AAAA1';
    expect((await login(user.email, winner)).status).toBe(200);
    expect((await login(user.email, loser)).status).toBe(401);
  });

  it('refuses missing, empty, made-up and non-text tokens', async () => {
    for (const token of ['', 'f'.repeat(64), 'short', sha256('guess')]) {
      expect((await reset(token)).status, token).toBe(400);
    }
    expect((await request(app).post('/api/auth/reset-password').send({ password: NEW_PASSWORD })).status).toBe(400);
    expect((await request(app).post('/api/auth/reset-password').send({ token: { $ne: null }, password: NEW_PASSWORD })).status).toBe(400);
  });

  it('the stored hash is not a usable token (a database leak cannot reset passwords)', async () => {
    const { user } = await withResetLink();
    const hash = (await stored(user.id)).passwordResetToken!;
    expect((await reset(hash)).status).toBe(400);
  });

  it('the link is not a login credential', async () => {
    const { token } = await withResetLink();
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
  });
});

describe('staff invites use the same single-use token, valid for seven days', () => {
  const invite = async (admin: TestUser) => {
    const email = `${TAG}-invitee-${Math.random().toString(36).slice(2, 8)}@test.invalid`;
    const before = sentMail.length;
    const res = await request(app).post('/api/users').set(bearer(admin)).send({ name: 'New Finance Person', email, role: 'FINANCE' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return { email, id: res.body.user.id as string, token: await tokenSentTo(email, before) };
  };

  it('an invite lasts seven days, sets the first password once, and sends no "password changed" notice', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const { email, id, token } = await invite(admin);
    const days = ((await stored(id)).passwordResetExpires!.getTime() - Date.now()) / (24 * 60 * MINUTE);
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7.01);
    expect((await stored(id)).password).toBeNull();

    expect((await reset(token, 'My-first-password-1')).status).toBe(200);
    expect((await login(email, 'My-first-password-1')).status).toBe(200);
    expect((await reset(token, 'Second-try-password-2')).status).toBe(400);
    expect(await emailLogs({ template: 'password-changed', toEmail: email })).toHaveLength(0);
  });

  it('sending the invite again replaces the earlier link', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const { id, token: first } = await invite(admin);
    const before = sentMail.length;
    expect((await request(app).post(`/api/users/${id}/password-reset`).set(bearer(admin)).send({})).status).toBe(200);
    const email = (await prisma.user.findUniqueOrThrow({ where: { id } })).email;
    const second = await tokenSentTo(email, before);
    expect(second).not.toBe(first);
    expect((await reset(first)).status).toBe(400);
    expect((await reset(second)).status).toBe(200);
  });

  it('a deactivated account cannot be sent a reset, and only admins can send one', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const off = await createUser({ status: 'INACTIVE' });
    expect((await request(app).post(`/api/users/${off.id}/password-reset`).set(bearer(admin)).send({})).status).toBe(400);
    const learner = await createUser();
    expect((await request(app).post(`/api/users/${off.id}/password-reset`).set(bearer(learner)).send({})).status).toBe(403);
  });
});
