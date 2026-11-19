import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { sentMail } from '../setup/mail';
import { bearer, cleanupThisFile, createUser, prisma, TAG, type TestUser } from '../helpers/db';
import { emailLogs, settledLogs } from '../helpers/payments';

afterAll(cleanupThisFile);
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

const role = (who: TestUser, id: string, body: object) => request(app).patch(`/api/users/${id}/role`).set(bearer(who)).send(body);
const state = (who: TestUser, id: string, body: object) => request(app).patch(`/api/users/${id}/status`).set(bearer(who)).send(body);
const put = (who: TestUser, id: string, body: object) => request(app).put(`/api/users/${id}`).set(bearer(who)).send(body);
const row = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

describe('an admin cannot lock themselves out', () => {
  it("can't change their own role", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    for (const to of ['LEARNER', 'FINANCE']) {
      const res = await role(admin, admin.id, { role: to });
      expect(res.status, to).toBe(400);
      expect(res.body.error).toMatch(/own role/);
    }
    expect((await row(admin.id)).role).toBe('ADMIN');
  });

  it("can't deactivate their own account", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const res = await state(admin, admin.id, { status: 'INACTIVE' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/own account/);
    expect((await row(admin.id)).status).toBe('ACTIVE');
  });

  it('can still re-state their own role or status without changing anything', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    expect((await role(admin, admin.id, { role: 'ADMIN' })).status).toBe(200);
    expect((await state(admin, admin.id, { status: 'ACTIVE' })).status).toBe(200);
  });

  it('the edit-user form cannot be used to get round those rules (role, status and credentials are not editable there)', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const res = await put(admin, admin.id, {
      name: 'Renamed Admin', role: 'LEARNER', status: 'INACTIVE', password: 'plain-text-password', googleId: 'g-1', passwordResetToken: 'abc', authProvider: 'GOOGLE',
    });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(500);
    const after = await row(admin.id);
    expect(after.role).toBe('ADMIN');
    expect(after.status).toBe('ACTIVE');
    expect(after.googleId).toBeNull();
    expect(after.passwordResetToken).toBeNull();
    expect(after.authProvider).toBe('LOCAL');
    expect(after.password).not.toBe('plain-text-password');
  });

  it('nor can it be used to demote or deactivate another admin, or change credentials', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const other = await createUser({ role: 'ADMIN' });
    const before = await row(other.id);
    await put(admin, other.id, { name: 'Edited', role: 'LEARNER', status: 'INACTIVE', password: 'plain-text-password' });
    const after = await row(other.id);
    expect(after.role).toBe('ADMIN');
    expect(after.status).toBe('ACTIVE');
    expect(after.password).toBe(before.password);
  });

  // The "only active admin" rule (assertNotLastActiveAdmin) is reached over HTTP only when two admins
  // act on each other at the same moment (an admin acting on someone else always leaves themselves
  // as another admin). It needs a database where these two are the only admins, which is true on a
  // fresh CI database; on a branch holding copied real admins the test reports itself as skipped.
  it('two admins demoting each other at the same moment never leave the system without an admin', async (ctx) => {
    const { default: db } = await import('../../src/utils/prisma');
    const others = await db.user.count({ where: { role: 'ADMIN', status: 'ACTIVE', email: { not: { startsWith: `${TAG}-` } } } });
    const mine = await db.user.count({ where: { role: 'ADMIN', status: 'ACTIVE', email: { startsWith: `${TAG}-` } } });
    if (others > 0) return ctx.skip(`${others} other active admin(s) exist in this database, so the rule cannot be reached`);
    expect(mine).toBe(0); // nothing tagged is left over from this file yet

    const a = await createUser({ role: 'ADMIN' });
    const b = await createUser({ role: 'ADMIN' });
    await Promise.all([role(a, b.id, { role: 'LEARNER' }), role(b, a.id, { role: 'LEARNER' })]);
    const admins = await db.user.count({ where: { role: 'ADMIN', status: 'ACTIVE', id: { in: [a.id, b.id] } } });
    expect(admins).toBeGreaterThanOrEqual(1);
  });
});

describe('who may be given which role', () => {
  it('only the three roles exist, and a nonsense role is refused', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser();
    for (const bad of ['SUPERADMIN', 'admin', '', 5, null, ['ADMIN']]) {
      const res = await role(admin, target.id, { role: bad });
      expect(res.status, JSON.stringify(bad)).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    }
    expect((await row(target.id)).role).toBe('LEARNER');
  });

  it('a Google-only account cannot be promoted to a staff role', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const google = await createUser({ password: null, googleId: `g-${TAG}-promote` });
    for (const to of ['ADMIN', 'FINANCE']) expect((await role(admin, google.id, { role: to })).status, to).toBe(400);
    expect((await row(google.id)).role).toBe('LEARNER');
  });

  it('only an admin may change roles or statuses (finance and learners get 403)', async () => {
    const target = await createUser();
    for (const who of [await createUser({ role: 'FINANCE' }), await createUser()]) {
      expect((await role(who, target.id, { role: 'ADMIN' })).status).toBe(403);
      expect((await state(who, target.id, { status: 'INACTIVE' })).status).toBe(403);
    }
    expect((await row(target.id)).role).toBe('LEARNER');
  });

  it('staff are created by an admin only, and never as learners', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const email = `${TAG}-staff-${Date.now()}@test.invalid`;
    expect((await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Learner Via Staff', email, role: 'LEARNER' })).status).toBe(400);
    expect((await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Bad Email', email: 'not-an-email', role: 'FINANCE' })).status).toBe(400);
    expect((await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Weak Password', email, role: 'FINANCE', password: 'short' })).status).toBe(400);
    expect((await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Nonsense Role', email, role: 'ROOT' })).status).toBeGreaterThanOrEqual(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);

    const ok = await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Real Finance', email, role: 'FINANCE' });
    expect(ok.status).toBe(201);
    expect(ok.body.user).not.toHaveProperty('password');
    expect((await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Duplicate', email, role: 'FINANCE' })).status).toBe(409);

    const finance = await createUser({ role: 'FINANCE' });
    expect((await request(app).post('/api/users').set(bearer(finance)).send({ name: 'x', email: `${TAG}-no@test.invalid`, role: 'ADMIN' })).status).toBe(403);
  });
});

describe('deactivating and reactivating', () => {
  it('takes effect on the very next request, tells the user once, and reactivating restores access', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser();
    expect((await request(app).get('/api/auth/me').set(bearer(target))).status).toBe(200);

    expect((await state(admin, target.id, { status: 'INACTIVE' })).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(bearer(target))).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email: target.email, password: 'Correct-horse-9' })).status).toBeGreaterThanOrEqual(401);
    expect(await settledLogs({ template: 'account-deactivated', toEmail: target.email }, 1)).toHaveLength(1);

    // Deactivating again is not announced again.
    await state(admin, target.id, { status: 'INACTIVE' });
    expect(await settledLogs({ template: 'account-deactivated', toEmail: target.email }, 1)).toHaveLength(1);
    expect(sentMail.filter((m) => m.to === target.email)).toHaveLength(1);

    expect((await state(admin, target.id, { status: 'ACTIVE' })).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(bearer(target))).status).toBe(200);
  });

  it('a nonsense status is refused', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser();
    for (const bad of ['DELETED', 'active', '', 7, null]) {
      expect((await state(admin, target.id, { status: bad })).status, JSON.stringify(bad)).toBeGreaterThanOrEqual(400);
    }
    expect((await row(target.id)).status).toBe('ACTIVE');
    expect(await emailLogs({ template: 'account-deactivated', toEmail: target.email })).toHaveLength(0);
  });
});
