// An in-memory mail transport. nodemailer is mocked (see mocks.ts) so sendMail lands here.

export interface SentMail {
  to: string;
  from?: string;
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
}

export const sentMail: SentMail[] = [];
export const mailControl = { failNext: 0 };

export const captureSendMail = async (options: SentMail) => {
  if (mailControl.failNext > 0) {
    mailControl.failNext--;
    throw new Error('simulated SMTP failure');
  }
  sentMail.push({ to: options.to, from: options.from, subject: options.subject, html: options.html, text: options.text, replyTo: options.replyTo });
  return { messageId: `<${sentMail.length}@test.invalid>`, accepted: [options.to], rejected: [] };
};

export const resetMail = () => {
  sentMail.length = 0;
  mailControl.failNext = 0;
};

export const mailTo = (address: string) => sentMail.filter((m) => m.to.toLowerCase() === address.toLowerCase());

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls until `check` is true (for fire-and-forget emails). Throws on timeout with `what`. */
export const waitUntil = async (check: () => boolean | Promise<boolean>, what: string, timeoutMs = 8000) => {
  const start = Date.now();
  for (;;) {
    if (await check()) return;
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${what}`);
    await sleep(75);
  }
};

/** Lets any other in-flight fire-and-forget emails finish, to prove nothing extra is sent. */
export const settle = (ms = 700) => sleep(ms);
