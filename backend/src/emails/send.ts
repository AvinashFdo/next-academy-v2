import prisma from '../utils/prisma';
import { randomUUID } from 'crypto';
import { Prisma } from '../generated/prisma';
import { sendEmail } from '../utils/email';
import { renderEmail, type EmailData, type EmailName } from './index';

// Render a template and send it, recording the outcome in email_logs.
//
//  • `dedupeKey` (e.g. "purchase-receipt:<transactionId>") makes an email go out
//    once per event: the key is claimed by inserting it (unique), and a second
//    attempt with the same key finds the row and sends nothing.
//  • Up to 3 attempts with a short backoff. After the last one the log row is
//    FAILED with the error. A failed email is never retried by itself (a retry
//    sweeper belongs with Phase 10's job runner), and it never fails the
//    caller's action: this function does not throw.
//  • The log holds recipient, template, key, status, attempts, error and
//    timestamps. Never the subject or body.
//
// Call it only AFTER the database transaction that caused the email has
// committed, never inside one.

export type SendResult = 'sent' | 'failed' | 'duplicate';

const MAX_ATTEMPTS = 3;
const BACKOFF_MS = [1_000, 3_000];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 500);

export const sendTemplate = async <K extends EmailName>(
  name: K,
  to: string,
  data: EmailData[K],
  options: { dedupeKey?: string; replyTo?: string } = {}
): Promise<SendResult> => {
  // 1. Claim the dedupe key (and create the log row).
  let logId: string | null = null;
  try {
    // INSERT ... ON CONFLICT DO NOTHING: a taken key is reported as count 0
    // (no database error, nothing in the error log).
    const id = randomUUID();
    const { count } = await prisma.emailLog.createMany({
      data: { id, template: name, toEmail: to, dedupeKey: options.dedupeKey ?? null },
      skipDuplicates: true,
    });
    if (count === 0) return 'duplicate';
    logId = id;
  } catch (err) {
    // The log is for visibility only: if it cannot be written, still try to send.
    console.error('[email] could not write the email log:', errorText(err));
  }

  // 2. Render and send, with retries.
  let lastError = '';
  let attempts = 0;
  try {
    const rendered = renderEmail(name, data);
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      attempts = i + 1;
      try {
        await sendEmail({ to, ...rendered, ...(options.replyTo ? { replyTo: options.replyTo } : {}) });
        await finish(logId, { status: 'SENT', attempts, lastError: null, sentAt: new Date() });
        return 'sent';
      } catch (err) {
        lastError = errorText(err);
        console.error(`[email] ${name} to ${to} failed (attempt ${attempts}/${MAX_ATTEMPTS}): ${lastError}`);
        await finish(logId, { attempts, lastError });
        if (i < MAX_ATTEMPTS - 1) await sleep(BACKOFF_MS[i]);
      }
    }
  } catch (err) {
    lastError = `render failed: ${errorText(err)}`;
    console.error(`[email] ${name}: ${lastError}`);
  }

  await finish(logId, { status: 'FAILED', attempts, lastError });
  return 'failed';
};

/** Fire and forget: for emails that must not slow down or fail the request. */
export const queueTemplate = <K extends EmailName>(
  name: K,
  to: string,
  data: EmailData[K],
  options: { dedupeKey?: string; replyTo?: string } = {}
): void => {
  void sendTemplate(name, to, data, options).catch((err) => console.error('[email] unexpected error:', errorText(err)));
};

const finish = async (id: string | null, data: Prisma.EmailLogUpdateInput): Promise<void> => {
  if (!id) return;
  try {
    await prisma.emailLog.update({ where: { id }, data });
  } catch (err) {
    console.error('[email] could not update the email log:', errorText(err));
  }
};
