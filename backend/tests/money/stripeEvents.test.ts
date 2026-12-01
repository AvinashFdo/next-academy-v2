import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../src/generated/prisma';
import { isDuplicateEvent, recordEventOnly } from '../../src/services/stripeEvents';
import { stripeFake } from '../setup/fakeStripe';
import { addLessons, cleanupThisFile, createCourse, createUser, prisma } from '../helpers/db';
import { checkout, completedEvent, evt, lastSession, newEventId, postWebhook, refundEvent, purchase, transactionForSession } from '../helpers/payments';

afterAll(cleanupThisFile);
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

const rows = (id: string) => prisma.stripeEvent.count({ where: { id } });
const known = (code: string) => new Prisma.PrismaClientKnownRequestError('boom', { code, clientVersion: 'test' });

describe('isDuplicateEvent: does this database error only mean "already handled"?', () => {
  it('yes, for a unique clash when the event row exists', async () => {
    const id = newEventId();
    await prisma.stripeEvent.create({ data: { id, type: 'x' } });
    expect(await isDuplicateEvent(known('P2002'), id)).toBe(true);
  });

  it('no, for a unique clash on something else (the event row is not there)', async () => {
    expect(await isDuplicateEvent(known('P2002'), newEventId())).toBe(false);
  });

  it('no, for any other database error, even when the event row exists', async () => {
    const id = newEventId();
    await prisma.stripeEvent.create({ data: { id, type: 'x' } });
    expect(await isDuplicateEvent(known('P2003'), id)).toBe(false);
    expect(await isDuplicateEvent(known('P2025'), id)).toBe(false);
  });

  it('no, for errors that are not database errors at all', async () => {
    const id = newEventId();
    await prisma.stripeEvent.create({ data: { id, type: 'x' } });
    for (const err of [new Error('network down'), 'a string', null, undefined, { code: 'P2002' }]) {
      expect(await isDuplicateEvent(err, id)).toBe(false);
    }
  });
});

describe('recordEventOnly: remember an event we chose not to act on', () => {
  it('records it, and recording the same event again changes nothing and does not throw', async () => {
    const event = evt('customer.created', {});
    await recordEventOnly(event);
    await recordEventOnly(event);
    expect(await rows(event.id)).toBe(1);
  });

  it('several at the same moment make one row and no error', async () => {
    const event = evt('customer.created', {});
    await Promise.all([1, 2, 3, 4, 5].map(() => recordEventOnly(event)));
    expect(await rows(event.id)).toBe(1);
  });

  it('a genuine failure is not swallowed (a malformed event with no type)', async () => {
    const broken = { ...evt('x', {}), type: undefined } as never;
    await expect(recordEventOnly(broken)).rejects.toBeTruthy();
    expect(await rows((broken as { id: string }).id)).toBe(0);
  });

  it('a database failure is not swallowed either', async () => {
    const event = evt('customer.created', {});
    vi.spyOn(prisma.stripeEvent, 'create').mockRejectedValueOnce(known('P1001'));
    await expect(recordEventOnly(event)).rejects.toBeTruthy();
    expect(await rows(event.id)).toBe(0);
  });
});

describe('refund events that cannot be matched to a payment', () => {
  it('for a payment we have no record of: a recent event is retried (500, not recorded), an old one is acknowledged and recorded', async () => {
    const fresh = refundEvent('pi_unknown_fresh');
    expect((await postWebhook(fresh)).status).toBe(500);
    expect(await rows(fresh.id)).toBe(0);

    const old = refundEvent('pi_unknown_old');
    (old as { created: number }).created = Math.floor(Date.now() / 1000) - 3600;
    const first = await postWebhook(old);
    expect(first.body).toEqual({ received: true, result: 'ignored' });
    expect(await rows(old.id)).toBe(1);
    expect((await postWebhook(old)).body.result).toBe('duplicate');
  });

  it('an event 9 minutes old is still retried, and one 11 minutes old is not (the 10 minute window)', async () => {
    const nine = refundEvent('pi_unknown_nine');
    (nine as { created: number }).created = Math.floor(Date.now() / 1000) - 9 * 60;
    expect((await postWebhook(nine)).status).toBe(500);
    const eleven = refundEvent('pi_unknown_eleven');
    (eleven as { created: number }).created = Math.floor(Date.now() / 1000) - 11 * 60;
    expect((await postWebhook(eleven)).status).toBe(200);
  });

  it('a refund event that names no payment at all is acknowledged, recorded once, and a replay is a duplicate', async () => {
    for (const object of [{ id: 'ch_1', object: 'charge', payment_intent: null }, { id: 're_1', object: 'refund' }]) {
      const event = evt('charge.refunded', object);
      expect((await postWebhook(event)).body.result).toBe('ignored');
      expect(await rows(event.id)).toBe(1);
      expect((await postWebhook(event)).body.result).toBe('duplicate');
    }
  });

  it('the same nameless event delivered at the same moment is recorded once, and both deliveries succeed', async () => {
    const event = evt('refund.created', { id: 're_2', object: 'refund', payment_intent: null });
    const results = await Promise.all([postWebhook(event), postWebhook(event), postWebhook(event)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await rows(event.id)).toBe(1);
  });

  it('a refund of a payment that never completed is kept in the ledger but changes no status, access or email', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 40 });
    await checkout(learner, course.id);
    const session = lastSession();
    // The customer paid a different amount: flagged, still PENDING, and it holds the payment intent.
    const event = completedEvent(session.id, { amount: 100 });
    await postWebhook(event);
    const piId = (event.data.object as { payment_intent: string }).payment_intent;
    const before = await transactionForSession(session.id);
    expect(before.status).toBe('PENDING');

    stripeFake.addRefund(piId, { amount: 100, status: 'succeeded' });
    const res = await postWebhook(refundEvent(piId));
    expect(res.body.result).toBe('processed');
    const after = await transactionForSession(session.id);
    expect(after.status).toBe('PENDING');
    expect(await prisma.refund.count({ where: { transactionId: after.id } })).toBe(1);
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(0);
  });
});

describe('events that arrive damaged', () => {
  const POST = (type: string, data: unknown) => postWebhook({ id: newEventId(), object: 'event', type, created: Math.floor(Date.now() / 1000), data });

  it('an unknown event type is acknowledged and never retried', async () => {
    const res = await POST('some.future.event', { object: { id: 'x' } });
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('ignored');
  });

  it.each([
    ['checkout.session.completed', {}],
    ['checkout.session.completed', { object: null }],
    ['checkout.session.completed', { object: {} }],
    ['checkout.session.expired', {}],
    ['charge.refunded', {}],
    ['refund.created', { object: null }],
    ['refund.updated', {}],
    ['refund.failed', { object: 'not an object' }],
    ['checkout.session.completed', 'not an object either'],
  ])('%s with data %j is acknowledged with 200, recorded, logged loudly, and a replay is a duplicate (never a 5xx, so Stripe does not retry it)', async (type, data) => {
    const id = newEventId();
    const send = () => postWebhook({ id, object: 'event', type, created: Math.floor(Date.now() / 1000), data });
    const res = await send();
    expect(res.status, `${type} ${JSON.stringify(data)} -> ${res.status} ${JSON.stringify(res.body)}`).toBe(200);
    expect(res.body).toEqual({ received: true, result: 'ignored' });
    expect(await rows(id)).toBe(1);
    const warning = vi.mocked(console.error).mock.calls.map((c) => `${c[0]} ${JSON.stringify(c[1] ?? '')}`).find((line) => line.includes('UNPROCESSABLE EVENT'));
    expect(warning, 'a loud warning').toBeTruthy();
    expect(warning).toContain(id);
    expect(warning).toContain(type);
    expect((await send()).body.result).toBe('duplicate');
    expect(await rows(id)).toBe(1);
  });

  it('a signed body that is not an event at all is acknowledged too, and nothing can be recorded for it', async () => {
    for (const raw of ['[]', '"text"', '123', 'null', '{"nothing":"here"}', '{"id":"","type":"x","data":{"object":{}}}', '{"id":5,"type":"x","data":{"object":{}}}']) {
      const res = await postWebhook(raw);
      expect(res.status, raw).toBe(200);
      expect(res.body.result, raw).toBe('ignored');
    }
  });

  it('an event with no type is recorded as "unknown"', async () => {
    const id = newEventId();
    const res = await postWebhook({ id, object: 'event', data: { object: {} } });
    expect(res.status).toBe(200);
    expect((await prisma.stripeEvent.findUniqueOrThrow({ where: { id } })).type).toBe('unknown');
  });

  it('but a real failure while recording it is still a 500, so Stripe retries', async () => {
    const id = newEventId();
    vi.spyOn(prisma.stripeEvent, 'create').mockRejectedValueOnce(known('P1001'));
    const res = await postWebhook({ id, object: 'event', type: 'charge.refunded', created: Math.floor(Date.now() / 1000), data: {} });
    expect(res.status).toBe(500);
    expect(await rows(id)).toBe(0);
    expect((await postWebhook({ id, object: 'event', type: 'charge.refunded', created: Math.floor(Date.now() / 1000), data: {} })).status).toBe(200);
  });

  it('an expired-checkout event for a session we never created is recorded and harmless', async () => {
    const event = evt('checkout.session.expired', { id: 'cs_test_never_created', object: 'checkout.session' });
    expect((await postWebhook(event)).body.result).toBe('processed');
    expect(await rows(event.id)).toBe(1);
  });
});

describe('lookups that fail', () => {
  it('a database error while checking for a duplicate is a 500, nothing is recorded, and the retry works', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 30 });
    await addLessons(course.id, 1);
    await checkout(learner, course.id);
    const event = completedEvent(lastSession().id);

    vi.spyOn(prisma.stripeEvent, 'findUnique').mockRejectedValueOnce(known('P1001'));
    expect((await postWebhook(event)).status).toBe(500);
    expect(await rows(event.id)).toBe(0);
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(0);

    expect((await postWebhook(event)).body.result).toBe('processed');
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(1);
  });

  it('a database error while finding the transaction of a refund is a 500 and the retry works', async () => {
    const learner = await createUser();
    const course = await createCourse({ price: 30 });
    await addLessons(course.id, 1);
    const { piId } = await purchase(learner, course.id);
    stripeFake.addRefund(piId, { amount: 500, status: 'succeeded' });
    const event = refundEvent(piId);

    vi.spyOn(prisma.transaction, 'findUnique').mockRejectedValueOnce(known('P1001'));
    expect((await postWebhook(event)).status).toBe(500);
    expect(await rows(event.id)).toBe(0);
    expect((await postWebhook(event)).body.result).toBe('processed');
  });
});
