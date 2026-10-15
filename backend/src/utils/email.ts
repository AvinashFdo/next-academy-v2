import nodemailer, { type Transporter } from 'nodemailer';
import { supportEmail } from '../emails/config';

// Sends one email through SMTP. Bodies come from emails/ (renderEmail), which
// always supplies the plain-text part alongside the HTML.
//
// Environment: EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASS (optional for
// servers without login, such as Mailpit), EMAIL_FROM, EMAIL_SECURE (optional:
// "true" forces implicit TLS; it is on automatically for port 465).
//
// Outside production, with EMAIL_HOST empty, nothing is sent: the message is
// printed to the console instead, so local development works with no mail server.

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Overrides EMAIL_FROM (finance alerts use the alerts address). */
  from?: string;
  /** Inline images: referenced in the HTML as cid:<cid>. */
  attachments?: { filename: string; content: Buffer; cid: string; contentType: string }[];
}

const isProduction = () => process.env.NODE_ENV === 'production';

const smtpPort = () => Number(process.env.EMAIL_PORT) || 587;

let transporter: Transporter | null = null;

const getTransporter = (): Transporter => {
  if (transporter) return transporter;
  const port = smtpPort();
  const secure = process.env.EMAIL_SECURE ? process.env.EMAIL_SECURE === 'true' : port === 465;
  transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port,
    secure,
    // A dead or unreachable server must fail fast, not hang the request.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    // Many dev servers (Mailpit) have no login; only authenticate when a user is set.
    ...(process.env.EMAIL_USER ? { auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS } } : {}),
  });
  return transporter;
};

export const sendEmail = async (options: SendEmailOptions): Promise<void> => {
  const from = options.from || process.env.EMAIL_FROM;

  if (!process.env.EMAIL_HOST && !isProduction()) {
    console.log(
      `\n[email:console] EMAIL_HOST is not set, so this email was not sent.\n  To: ${options.to}\n  From: ${from ?? '(EMAIL_FROM not set)'}\n  Subject: ${options.subject}\n\n${options.text}\n`
    );
    return;
  }

  await getTransporter().sendMail({
    from,
    to: options.to,
    subject: options.subject,
    html: options.html,
    text: options.text,
    replyTo: options.replyTo ?? supportEmail(),
    ...(options.attachments?.length ? { attachments: options.attachments.map((a) => ({ ...a, contentDisposition: 'inline' as const })) } : {}),
  });
};

// Checked once at startup. In production a missing setting stops the server
// (so a deploy cannot silently lose every reset and receipt email); in
// development it warns and, if a server is configured, tests the connection.
export const checkEmailConfig = async (): Promise<void> => {
  const missing = ['EMAIL_HOST', 'EMAIL_FROM'].filter((key) => !process.env[key]);
  if (isProduction()) {
    if (!process.env.SUPPORT_EMAIL) missing.push('SUPPORT_EMAIL');
    if (missing.length) throw new Error(`Email is not configured: set ${missing.join(', ')}.`);
  }

  if (!process.env.EMAIL_HOST) {
    console.warn('[email] EMAIL_HOST is not set: emails are printed to the console instead of being sent.');
    return;
  }
  if (missing.length) console.warn(`[email] Not set: ${missing.join(', ')}.`);

  try {
    await getTransporter().verify();
    console.log(`[email] SMTP connection OK (${process.env.EMAIL_HOST}:${smtpPort()}).`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Not fatal: the SMTP server may simply start later than the API.
    console.warn(`[email] Could not connect to SMTP (${process.env.EMAIL_HOST}:${smtpPort()}): ${message}`);
  }
};
