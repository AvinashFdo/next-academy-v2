import http from 'node:http';
import https from 'node:https';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { NetworkBlocked } from './network';
import { sentMail, waitUntil } from './mail';
import { stripeFake } from './fakeStripe';
import { sendEmail } from '../../src/utils/email';
import { getStripe } from '../../src/utils/stripe';
import { cleanupThisFile, createCourse, createUser, prisma, TAG } from '../helpers/db';

afterAll(cleanupThisFile);

describe('network guard', () => {
  it('blocks fetch to a public host', async () => {
    await expect(fetch('https://api.stripe.com/v1/charges')).rejects.toBeInstanceOf(NetworkBlocked);
  });

  it('blocks http and https requests to a public host', async () => {
    const attempt = (mod: typeof http | typeof https, url: string) =>
      new Promise<Error>((resolve) => {
        const req = mod.get(url, () => resolve(new Error('connected')));
        req.on('error', resolve);
      });
    expect((await attempt(https, 'https://example.com/')).message).toMatch(/Network blocked/);
    expect((await attempt(http, 'http://example.com/')).message).toMatch(/Network blocked/);
  });

  it('blocks a real SMTP connection', async () => {
    const nodemailer = await vi_actual_nodemailer();
    const transport = nodemailer.createTransport({ host: 'smtp.example.com', port: 25, connectionTimeout: 2000 });
    await expect(transport.verify()).rejects.toThrow();
  });
});

// The nodemailer import is mocked for the app; the guard test needs the real one.
const vi_actual_nodemailer = async () => (await import('vitest')).vi.importActual<typeof import('nodemailer')>('nodemailer');

describe('the app and the test database', () => {
  it('serves the app in-process', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.environment).toBe('test');
  });

  it('reaches the database and tags what it creates', async () => {
    const user = await createUser();
    expect(user.email.startsWith(`${TAG}-`)).toBe(true);
    expect(user.email.endsWith('@test.invalid')).toBe(true);
    const course = await createCourse({ price: 10 });
    expect(course.slug.startsWith(`${TAG}-`)).toBe(true);
    expect(await prisma.user.count({ where: { id: user.id } })).toBe(1);
  });
});

describe('stubs at the edges', () => {
  it('captures email in memory instead of sending it', async () => {
    await sendEmail({ to: 'someone@test.invalid', subject: 'Hello', html: '<p>Hi</p>', text: 'Hi' });
    await waitUntil(() => sentMail.length === 1, 'the email');
    expect(sentMail[0]).toMatchObject({ to: 'someone@test.invalid', subject: 'Hello' });
  });

  it('gives the app the in-memory Stripe client', async () => {
    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: 1234, product_data: { name: 'x' } } }],
    });
    expect(session.url).toContain('checkout.stripe.test');
    expect(stripeFake.calls.sessionCreate).toHaveLength(1);
  });

  it('verifies webhooks with the real Stripe code, locally signed', async () => {
    const { buildEvent, signPayload, WEBHOOK_SECRET } = await import('./fakeStripe');
    const payload = JSON.stringify(buildEvent('ping', {}));
    const stripe = getStripe();
    expect(() => stripe.webhooks.constructEvent(payload, signPayload(payload), WEBHOOK_SECRET())).not.toThrow();
    expect(() => stripe.webhooks.constructEvent(payload, signPayload(payload, 'whsec_wrong'), WEBHOOK_SECRET())).toThrow();
  });

  it('has the rate limiters switched off in the shared setup', async () => {
    for (let i = 0; i < 3; i++) {
      const res = await request(app).post('/api/contact').send({});
      expect(res.status).not.toBe(429);
    }
  });
});
