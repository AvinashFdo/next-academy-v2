import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { addLessons, cleanupThisFile, createCourse, createUser, prisma } from '../helpers/db';
import { checkout, completedEvent, evt, lastSession, postWebhook } from '../helpers/payments';

afterAll(cleanupThisFile);
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

// The NUL-byte check (rejectNulBytes) reads the parsed query and body. The Stripe webhook must
// never go through it: its body is the raw bytes that the signature was made over, and a
// legitimate event can carry text (a customer name, a metadata value) with a \u0000 escape in it.

type Layer = { name: string; route?: { path: string; methods: Record<string, boolean> } };
const stack = () => (app as unknown as { router: { stack: Layer[] } }).router.stack;

describe('where the NUL-byte check sits relative to the webhook', () => {
  it('the webhook route is registered before the body parsers and before the NUL check', () => {
    const layers = stack();
    const webhook = layers.findIndex((l) => l.route?.path === '/api/payments/webhook' && l.route.methods.post);
    const json = layers.findIndex((l) => l.name === 'jsonParser');
    const nul = layers.findIndex((l) => l.name === 'rejectNulBytes');
    expect(webhook, 'webhook route found').toBeGreaterThanOrEqual(0);
    expect(json, 'json parser found').toBeGreaterThanOrEqual(0);
    expect(nul, 'NUL check found').toBeGreaterThanOrEqual(0);
    expect(webhook).toBeLessThan(json);
    expect(webhook).toBeLessThan(nul);
  });
});

describe('a validly signed webhook still verifies and processes with the NUL check in place', () => {
  const started = async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 30 });
    await addLessons(course.id, 1);
    expect((await checkout(learner, course.id)).status).toBe(200);
    return { learner, course, sessionId: lastSession().id };
  };

  it('an ordinary payment is processed', async () => {
    const { learner, sessionId } = await started();
    const res = await postWebhook(completedEvent(sessionId));
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('processed');
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(1);
  });

  it('a payment whose event carries NUL escapes in its text fields is still verified and processed', async () => {
    const { learner, sessionId } = await started();
    const event = completedEvent(sessionId);
    const object = event.data.object as { metadata: Record<string, string>; customer_details?: Record<string, string> };
    object.metadata.note = 'before\u0000after';
    object.customer_details = { name: 'Zed\u0000Name', email: 'zed@test.invalid' };
    const raw = JSON.stringify(event);
    expect(raw).toContain('\\u0000'); // really on the wire, as a JSON escape

    const res = await postWebhook(raw);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual({ received: true, result: 'processed' });
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(1);
    expect((await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id } })).status).toBe('COMPLETED');
  });

  it('an event we ignore, with NUL escapes in it, is acknowledged and recorded (not rejected with a 400)', async () => {
    const event = evt('customer.updated', { id: 'cus_1', name: 'a\u0000b', metadata: { x: '\u0000' } });
    const res = await postWebhook(JSON.stringify(event));
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('ignored');
  });

  it('the signature still decides everything: the same NUL-carrying body with a bad signature is a 400 from the webhook, not from the NUL check', async () => {
    const event = evt('customer.updated', { id: 'cus_2', name: 'a\u0000b' });
    const res = await postWebhook(JSON.stringify(event), { signature: 't=1,v1=00' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid Stripe signature');
  });

  it('the NUL check still protects every other route in the same app', async () => {
    const { default: request } = await import('supertest');
    const res = await request(app).post('/api/auth/register').send({ name: 'a\u0000b', email: 'x@test.invalid', password: 'Sup3r-secret-pass' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('The request contains characters that are not allowed.');
  });
});
