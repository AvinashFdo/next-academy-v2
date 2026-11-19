import { z } from 'zod';
import { randomInt } from 'crypto';
import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { sendTemplate, queueTemplate } from '../emails/send';
import { supportEmail } from '../emails/config';
import { firstNameOf, formatDateTime } from '../emails/format';

// The contact form (Phase 13). A message is emailed to SUPPORT_EMAIL (Reply-To set
// to the sender), stored in contact_messages, and the sender gets a short copy.

export const CONTACT_TOPICS = [
  'A course',
  'My account or signing in',
  'Payments and receipts',
  'Certificates',
  'Something else',
] as const;

const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
// Control characters other than new lines have no place in a message.
// eslint-disable-next-line no-control-regex
const cleanMessage = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n/g, '\n').trim();

export const contactSchema = z.object({
  name: z.string().transform(oneLine).pipe(z.string().min(1, 'Enter your name.').max(100, 'Your name is too long.')),
  email: z.string().trim().max(254, 'Enter an email address like name@example.com.').email('Enter an email address like name@example.com.'),
  topic: z.enum(CONTACT_TOPICS, { message: 'Choose a topic.' }),
  message: z.string().transform(cleanMessage).pipe(
    z.string().min(20, 'Your message needs at least 20 characters.').max(2000, 'Your message can be at most 2000 characters.')
  ),
  // Honeypot: a real visitor never sees or fills this field.
  website: z.string().optional(),
});

const makeReference = () => `CT-${randomInt(100000, 1000000)}`;

// The sender copy goes to an address the visitor typed, so cap how many one address can
// trigger in a day (on top of the per-IP limit). Beyond it the message is still
// delivered to support; only the copy is skipped.
const COPIES_PER_ADDRESS_PER_DAY = 3;

export const submitContact = async (input: unknown, userId?: string | null) => {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? 'form')] ??= issue.message;
    throw new AppError('Please check the highlighted fields.', 400, { code: 'validation', details: { fields } });
  }
  const { name, email, topic, message, website } = parsed.data;

  // A bot filled the hidden field. Answer exactly as for a real message, send and store nothing.
  if (website && website.trim() !== '') return { reference: makeReference() };

  const reference = makeReference();
  const now = new Date();

  const result = await sendTemplate(
    'contact-message',
    supportEmail(),
    {
      firstName: 'Support',
      email: supportEmail(),
      reference,
      senderName: name,
      senderEmail: email,
      topic,
      message,
      receivedAt: formatDateTime(now),
    },
    { replyTo: email, dedupeKey: `contact-message:${reference}` }
  );
  if (result === 'failed') {
    throw new AppError("We couldn't send your message. Please try again in a moment.", 503, { code: 'send_failed' });
  }

  let copyAllowed = true;
  try {
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    copyAllowed = (await prisma.contactMessage.count({ where: { email: { equals: email, mode: 'insensitive' }, createdAt: { gte: since } } })) < COPIES_PER_ADDRESS_PER_DAY;
    const user = userId ? await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }) : null;
    await prisma.contactMessage.create({ data: { reference, name, email, topic, message, userId: user?.id ?? null } });
  } catch (err) {
    // The email already reached support, so the visitor is not told it failed.
    console.error('[contact] could not store the message:', err instanceof Error ? err.message : err);
  }

  if (copyAllowed) {
    queueTemplate('contact-receipt', email, { firstName: firstNameOf(name), email, reference, topic, message }, { dedupeKey: `contact-receipt:${reference}` });
  }

  return { reference };
};
