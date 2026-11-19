import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { mailControl, sentMail } from '../setup/mail';
import { addLessons, bearer, cleanupThisFile, createCourse, createUser, prisma } from '../helpers/db';
import { checkout, completedEvent, emailLogs, lastSession, mailCount, postWebhook, purchase, settledLogs } from '../helpers/payments';

afterAll(cleanupThisFile);
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  delete process.env.FINANCE_ALERT_EMAIL;
});

describe('money emails go out exactly once per event', () => {
  it('a purchase sends one receipt, and its content is the recorded transaction', async () => {
    const learner = await createUser({ name: 'Priya Raman' });
    const course = await createCourse({ price: 49.99, compareAtPrice: 99.99, title: 'Money Email Course' });
    await addLessons(course.id);
    const { tx } = await purchase(learner, course.id);
    expect(await mailCount(learner.email, 1)).toBe(1);
    const mail = sentMail.find((m) => m.to === learner.email)!;
    const body = `${mail.subject} ${mail.html} ${mail.text}`;
    expect(body).toContain('Money Email Course');
    expect(body).toContain(tx.orderRef);
    expect(body).toContain('49.99');
    expect(body).toContain('Priya');
    const logs = await emailLogs({ template: 'purchase-receipt', toEmail: learner.email });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ status: 'SENT', attempts: 1, dedupeKey: `purchase-receipt:${tx.id}` });
  });

  it('a failed email never fails the payment: the webhook still enrols, and the log shows the failure', async () => {
    const learner = await createUser();
    const course = await createCourse();
    await checkout(learner, course.id);
    mailControl.failNext = 3; // all three attempts fail
    const res = await postWebhook(completedEvent(lastSession().id));
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('processed');
    expect(await prisma.enrollment.count({ where: { userId: learner.id } })).toBe(1);

    const start = Date.now();
    for (;;) {
      const logs = await emailLogs({ template: 'purchase-receipt', toEmail: learner.email });
      if (logs[0]?.status === 'FAILED') {
        expect(logs[0].attempts).toBe(3);
        expect(logs[0].lastError).toContain('simulated SMTP failure');
        break;
      }
      if (Date.now() - start > 12_000) throw new Error('the failed email was never recorded as FAILED');
      await new Promise((r) => setTimeout(r, 250));
    }
    expect(sentMail.filter((m) => m.to === learner.email)).toHaveLength(0);
  }, 30_000);
});

describe('"email me a copy" of a receipt', () => {
  it('sends one email per request to the owner, with no dedupe so each click is honoured', async () => {
    const learner = await createUser();
    const course = await createCourse();
    const { tx } = await purchase(learner, course.id);
    expect(await mailCount(learner.email, 1)).toBe(1);

    const res = await request(app).post(`/api/payments/me/${tx.id}/email-receipt`).set(bearer(learner));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sent: true });
    expect(await mailCount(learner.email, 2)).toBe(2);
  });

  it('never sends to anyone else: another learner gets 404 and no email is sent', async () => {
    const owner = await createUser();
    const intruder = await createUser();
    const course = await createCourse();
    const { tx } = await purchase(owner, course.id);
    await mailCount(owner.email, 1);
    const before = sentMail.length;

    const res = await request(app).post(`/api/payments/me/${tx.id}/email-receipt`).set(bearer(intruder));
    expect(res.status).toBe(404);
    expect(sentMail.length).toBe(before);
  });

  it('is not available for an unpaid checkout, or to staff and guests', async () => {
    const learner = await createUser();
    const course = await createCourse();
    await checkout(learner, course.id);
    const pending = await prisma.transaction.findFirstOrThrow({ where: { userId: learner.id } });
    expect((await request(app).post(`/api/payments/me/${pending.id}/email-receipt`).set(bearer(learner))).status).toBe(404);

    const admin = await createUser({ role: 'ADMIN' });
    expect((await request(app).post(`/api/payments/me/${pending.id}/email-receipt`).set(bearer(admin))).status).toBe(403);
    expect((await request(app).post(`/api/payments/me/${pending.id}/email-receipt`)).status).toBe(401);
  });

  it('answers 502 when the email cannot be sent, so the learner knows to try again', async () => {
    const learner = await createUser();
    const course = await createCourse();
    const { tx } = await purchase(learner, course.id);
    await mailCount(learner.email, 1);
    mailControl.failNext = 3;
    const res = await request(app).post(`/api/payments/me/${tx.id}/email-receipt`).set(bearer(learner));
    expect(res.status).toBe(502);
  }, 30_000);
});

describe('finance alerts go to staff, never to learners', () => {
  it('only active admins and finance users (and the optional shared address), once each', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const finance = await createUser({ role: 'FINANCE' });
    const inactive = await createUser({ role: 'FINANCE', status: 'INACTIVE' });
    process.env.FINANCE_ALERT_EMAIL = 'shared-alerts@test.invalid';

    const learner = await createUser();
    const course = await createCourse({ price: 30 });
    await checkout(learner, course.id);
    const sessionId = lastSession().id;
    const event = completedEvent(sessionId, { amount: 100 });
    await postWebhook(event);
    const tx = await prisma.transaction.findFirstOrThrow({ where: { stripeCheckoutSessionId: sessionId } });
    await mailCount(admin.email, 1);
    await mailCount('shared-alerts@test.invalid', 1);

    // Counted per transaction: alerts queued by earlier tests can still be in flight.
    const alertsFor = (to: string, expected = 1) => settledLogs({ template: 'finance-alert', toEmail: to, keyStartsWith: `finance-alert:${tx.id}:` }, expected);
    for (const person of [admin, finance]) expect(await alertsFor(person.email)).toHaveLength(1);
    expect(await alertsFor('shared-alerts@test.invalid')).toHaveLength(1);
    expect(await alertsFor(inactive.email, 0)).toHaveLength(0);
    expect(await alertsFor(learner.email, 0)).toHaveLength(0);
    expect(sentMail.filter((m) => m.to === learner.email)).toHaveLength(0);

    // Redelivery, and a second event for the same session, add no alerts.
    await postWebhook(event);
    await postWebhook(completedEvent(lastSession().id, { amount: 100 }));
    await mailCount(admin.email, 1);
    expect(await alertsFor(admin.email)).toHaveLength(1);
    expect(await emailLogs({ template: 'finance-alert', toEmail: admin.email, keyStartsWith: `finance-alert:${tx.id}:` })).toHaveLength(1);

    await prisma.emailLog.deleteMany({ where: { toEmail: 'shared-alerts@test.invalid' } });
  }, 30_000);
});
