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

let n = 0;
const fresh = () => `${TAG}-e${++n}-${Math.random().toString(36).slice(2, 6)}@test.invalid`;
const edit = (who: TestUser, id: string, body: unknown) => request(app).put(`/api/users/${id}`).set(bearer(who)).send(body as object);
const row = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

describe('the edit-user form changes a name and an email, and nothing else', () => {
  it('an admin can still edit both, and the email is trimmed and lower-cased', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser({ name: 'Old Name' });
    const email = fresh();
    const res = await edit(admin, target.id, { name: '  New Name  ', email: `  ${email.toUpperCase()}  ` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.user).toMatchObject({ name: 'New Name', email });
    expect(await row(target.id)).toMatchObject({ name: 'New Name', email });
  });

  it('either one alone is fine', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser();
    expect((await edit(admin, target.id, { name: 'Only Name' })).status).toBe(200);
    const email = fresh();
    expect((await edit(admin, target.id, { email })).status).toBe(200);
    expect(await row(target.id)).toMatchObject({ name: 'Only Name', email });
  });

  it('tells the OLD address once that the email changed, and not when it did not', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser();
    await edit(admin, target.id, { name: 'Renamed' });
    await edit(admin, target.id, { email: target.email.toUpperCase() }); // same address, different case
    expect(await emailLogs({ template: 'email-changed', toEmail: target.email })).toHaveLength(0);

    await edit(admin, target.id, { email: fresh() });
    expect(await settledLogs({ template: 'email-changed', toEmail: target.email }, 1)).toHaveLength(1);
    await waitUntil(() => sentMail.some((m) => m.to === target.email), 'the notice');
    expect(sentMail.filter((m) => m.to === target.email)).toHaveLength(1);
  });

  it('refuses an email that is taken (any case) with 409, and changes nothing', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser({ name: 'Keep Me' });
    const other = await createUser();
    for (const taken of [other.email, other.email.toUpperCase(), ` ${other.email} `]) {
      const res = await edit(admin, target.id, { name: 'Changed', email: taken });
      expect(res.status, taken).toBe(409);
    }
    expect(await row(target.id)).toMatchObject({ name: 'Keep Me', email: target.email });
  });

  it.each([
    ['role', { role: 'ADMIN' }],
    ['status', { status: 'INACTIVE' }],
    ['password', { password: 'plain-text-password' }],
    ['googleId', { googleId: 'g-1' }],
    ['authProvider', { authProvider: 'GOOGLE' }],
    ['passwordResetToken', { passwordResetToken: 'abc' }],
    ['profileImage', { profileImage: '/x.png' }],
    ['id', { id: 'someone-else' }],
    ['an unknown field', { nonsense: true }],
  ])('refuses %s with the message that points to the right control, and applies nothing else from the same request', async (_label, extra) => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser({ name: 'Stay The Same' });
    const before = await row(target.id);
    const res = await edit(admin, target.id, { name: 'Sneaky Rename', ...extra });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Use the role and status controls to change those.');
    const after = await row(target.id);
    expect(after).toEqual(before);
  });

  it.each([
    [{}, 'nothing to change'],
    [{ name: '' }, 'an empty name'],
    [{ name: '   ' }, 'a blank name'],
    [{ name: 123 }, 'a name that is a number'],
    [{ name: 'x'.repeat(101) }, 'a name over 100 characters'],
    [{ email: 'not-an-email' }, 'an invalid email'],
    [{ email: '' }, 'an empty email'],
    [{ email: 42 }, 'an email that is a number'],
    [{ email: `${'a'.repeat(250)}@test.invalid` }, 'an email over 254 characters'],
  ])('refuses %j (%s)', async (body, _why) => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser();
    const before = await row(target.id);
    expect((await edit(admin, target.id, body)).status).toBe(400);
    expect(await row(target.id)).toEqual(before);
  });

  it('an admin cannot use it on themselves to change their own role or status', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    expect((await edit(admin, admin.id, { role: 'LEARNER' })).status).toBe(400);
    expect((await edit(admin, admin.id, { status: 'INACTIVE' })).status).toBe(400);
    expect(await row(admin.id)).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
  });

  it('an unknown user is 404, and only admins may edit', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    expect((await edit(admin, 'no-such-user', { name: 'Anyone' })).status).toBe(404);
    const target = await createUser();
    for (const who of [await createUser(), await createUser({ role: 'FINANCE' })]) {
      expect((await edit(who, target.id, { name: 'Nope' })).status).toBe(403);
    }
  });
});

describe('email addresses are trimmed and lower-cased everywhere they enter or are looked up', () => {
  const register = (email: string, extra: object = {}) => request(app).post('/api/auth/register').send({ name: 'Case Tester', email, password: 'Sup3r-secret-pass', ...extra });
  const login = (email: string, password = 'Sup3r-secret-pass') => request(app).post('/api/auth/login').send({ email, password });

  it('registering stores the lower-case address; a different case or stray spaces is the same account', async () => {
    const email = fresh();
    const res = await register(`  ${email.toUpperCase()}  `);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.user.email).toBe(email);
    expect((await prisma.user.findUniqueOrThrow({ where: { email } })).email).toBe(email);

    expect((await register(email)).status).toBe(409);
    expect((await register(email.toUpperCase())).status).toBe(409);
    expect((await register(` ${email} `)).status).toBe(409);
    expect(await prisma.user.count({ where: { email: { equals: email, mode: 'insensitive' } } })).toBe(1);
  });

  it('logging in works with any case and surrounding spaces', async () => {
    const email = fresh();
    await register(email);
    for (const typed of [email, email.toUpperCase(), ` ${email} `, email.replace(/^./, (c) => c.toUpperCase())]) {
      expect((await login(typed)).status, typed).toBe(200);
    }
    expect((await login(email, 'wrong-password-1')).status).toBe(401);
  });

  it('"forgot password" finds the account whatever case was typed, and mails the stored address', async () => {
    const user = await createUser();
    const before = sentMail.length;
    await request(app).post('/api/auth/forgot-password').send({ email: ` ${user.email.toUpperCase()} ` });
    await waitUntil(() => sentMail.slice(before).some((m) => m.to === user.email), 'the reset email');
    expect(sentMail.slice(before).filter((m) => m.to === user.email)).toHaveLength(1);
  });

  it('a staff invite stores the lower-case address, and a repeat in another case is a conflict', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const email = fresh();
    const res = await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Case Staff', email: ` ${email.toUpperCase()} `, role: 'FINANCE' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.user.email).toBe(email);
    expect((await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Again', email: email.toUpperCase(), role: 'FINANCE' })).status).toBe(409);
    await waitUntil(() => sentMail.some((m) => m.to === email), 'the invite');
  });

  it('a registration and a staff account cannot share an address that differs only by case', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const email = fresh();
    await register(email);
    expect((await request(app).post('/api/users').set(bearer(admin)).send({ name: 'Clash', email: email.toUpperCase(), role: 'ADMIN' })).status).toBe(409);
  });

  it('the admin user search finds an account whatever case is typed', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const user = await createUser();
    const found = await request(app).get('/api/users').query({ search: user.email.toUpperCase() }).set(bearer(admin));
    expect(JSON.stringify(found.body)).toContain(user.id);
    expect(PASSWORD).toBeTruthy();
  });
});
