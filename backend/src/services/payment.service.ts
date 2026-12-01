import crypto from 'crypto';
import type Stripe from 'stripe';
import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { Prisma } from '../generated/prisma';
import { getStripe } from '../utils/stripe';
import { restoreEnrollmentProgress } from './moduleProgress.service';
import { isDuplicateEvent, recordEventOnly, type WebhookResult } from './stripeEvents';
import { processRefundEvent, restoreRefundRevokedCertificates } from './refund.service';
import { getCourseAccess, hasAccessStatus } from './courseAccess.service';
import { queuePurchaseReceipt } from './purchaseEmails';
import { queueFinanceAlert } from './financeAlerts';
import { fromMinorUnits, paymentCurrency, toMinorUnits, toNumber } from '../utils/money';

// ─── Payment rules (Phase 9) ──────────────────────────────────────────────────
// 1. The charged amount ALWAYS comes from the database (course.price), never
//    from the request.
// 2. A paid enrolment is created ONLY by the webhook (checkout.session.completed),
//    never by the success page or the success_url redirect.
// 3. The webhook verifies the signature, is idempotent (stripe_events row in the
//    same DB transaction as the writes), and re-checks payment_status, amount
//    and currency against what we recorded when the session was created.

const SESSION_LIFETIME_MINUTES = 30;
// Stripe requires expires_at to be at least 30 minutes after *its* creation
// time, which is slightly later than our clock reads — a small buffer keeps a
// "30 minute" session from being rejected by a second or two.
const SESSION_EXPIRY_BUFFER_SECONDS = 30;
// A PENDING transaction with a placeholder session id is one whose Stripe
// session is still being created (or whose creation crashed).
const PLACEHOLDER_PREFIX = 'pending_';
const PLACEHOLDER_GRACE_MS = 60_000;

// ─── Order reference: ALL-XXXX-NNNN ───────────────────────────────────────────
// 4 uppercase alphanumerics excluding 0, O, 1, I (easy to misread) + 4 digits.

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const randomOrderRef = (): string => {
  let letters = '';
  for (let i = 0; i < 4; i++) letters += REF_ALPHABET[crypto.randomInt(0, REF_ALPHABET.length)];
  const digits = crypto.randomInt(0, 10_000).toString().padStart(4, '0');
  return `ALL-${letters}-${digits}`;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Stripe product images must be publicly fetchable. Thumbnails are served by
// this API, so they only qualify when PUBLIC_API_URL is a public https origin
// (never localhost). Otherwise the product is created without an image.
const publicThumbnailUrl = (thumbnail: string | null): string[] => {
  const base = process.env.PUBLIC_API_URL?.trim().replace(/\/$/, '');
  if (!thumbnail || !base || !base.startsWith('https://')) return [];
  return [`${base}${thumbnail.startsWith('/') ? '' : '/'}${thumbnail}`];
};

const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');

const isPlaceholderSession = (id: string) => id.startsWith(PLACEHOLDER_PREFIX);

// ─── Create a Checkout Session ────────────────────────────────────────────────

export const createCheckoutSession = async (userId: string, courseId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true },
  });
  if (!user) throw new AppError('User not found', 404);
  if (user.role !== 'LEARNER') throw new AppError('Staff accounts cannot enrol in courses', 403);

  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true, title: true, slug: true, status: true, type: true,
      price: true, compareAtPrice: true, shortDescription: true, thumbnail: true,
    },
  });
  if (!course || course.status !== 'PUBLISHED') throw new AppError('This course is not available for purchase', 400);
  if (course.type !== 'PAID' || course.price <= 0) throw new AppError('This course is free, so no payment is needed', 400);

  // Only an enrolment that gives access blocks a purchase. A refunded one does
  // not: the learner may buy the course again (the old row is reused).
  const existingEnrolment = await getCourseAccess(userId, courseId);
  if (existingEnrolment) {
    throw new AppError("You're already enrolled in this course.", 409, { code: 'ALREADY_ENROLLED' });
  }

  // What we will charge, in the currency's minor units — from the database.
  const currency = paymentCurrency();
  const amountMinor = toMinorUnits(course.price, currency);
  if (amountMinor <= 0) throw new AppError('This course is not available for purchase', 400);
  const originalMinor = Math.max(
    amountMinor,
    course.compareAtPrice && course.compareAtPrice > course.price ? toMinorUnits(course.compareAtPrice, currency) : 0
  );

  const stripe = getStripe();

  // Reuse an open session ONLY if it still matches the current price/currency.
  // Anything else is expired at Stripe and marked FAILED before a fresh one is made.
  const pending = await prisma.transaction.findMany({
    where: { userId, courseId, status: 'PENDING' },
    orderBy: { createdAt: 'desc' },
  });

  for (const tx of pending) {
    if (isPlaceholderSession(tx.stripeCheckoutSessionId)) {
      if (Date.now() - tx.createdAt.getTime() < PLACEHOLDER_GRACE_MS) {
        throw new AppError('A checkout is already being prepared. Please try again in a moment.', 409);
      }
      await prisma.transaction.updateMany({ where: { id: tx.id, status: 'PENDING' }, data: { status: 'FAILED' } });
      continue;
    }

    let session: Stripe.Checkout.Session | null = null;
    try {
      session = await stripe.checkout.sessions.retrieve(tx.stripeCheckoutSessionId);
    } catch {
      session = null; // unknown to Stripe — treat as dead
    }

    const stillValid =
      session &&
      session.status === 'open' &&
      !!session.url &&
      session.amount_total === amountMinor &&
      session.currency?.toUpperCase() === currency;

    if (stillValid && session) return { url: session.url as string };

    if (session && session.status === 'open') {
      try {
        await stripe.checkout.sessions.expire(session.id);
      } catch (err) {
        console.error('[createCheckoutSession] could not expire stale session:', session.id, err);
      }
    }
    await prisma.transaction.updateMany({ where: { id: tx.id, status: 'PENDING' }, data: { status: 'FAILED' } });
  }

  // Create the PENDING transaction first (so its id can go into the session
  // metadata), with a placeholder session id that is replaced right after.
  let transaction: Awaited<ReturnType<typeof prisma.transaction.create>> | null = null;
  for (let attempt = 0; attempt < 5 && !transaction; attempt++) {
    const orderRef = randomOrderRef();
    try {
      transaction = await prisma.transaction.create({
        data: {
          userId,
          courseId,
          orderRef,
          stripeCheckoutSessionId: `${PLACEHOLDER_PREFIX}${orderRef}`,
          originalAmount: fromMinorUnits(originalMinor, currency),
          discountAmount: fromMinorUnits(originalMinor - amountMinor, currency),
          amount: fromMinorUnits(amountMinor, currency),
          currency,
          status: 'PENDING',
          receiptEmail: user.email,
        },
      });
    } catch (err) {
      // Order-reference collision — pick another and retry.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
      throw err;
    }
  }
  if (!transaction) throw new AppError('Could not start checkout. Please try again.', 500);

  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        locale: 'en-GB',
        customer_email: user.email,
        client_reference_id: user.id,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: currency.toLowerCase(),
              unit_amount: amountMinor,
              product_data: {
                name: course.title,
                ...(course.shortDescription?.trim() ? { description: course.shortDescription.trim() } : {}),
                ...(publicThumbnailUrl(course.thumbnail).length ? { images: publicThumbnailUrl(course.thumbnail) } : {}),
              },
            },
          },
        ],
        metadata: { userId, courseId, transactionId: transaction.id },
        payment_intent_data: { metadata: { userId, courseId, transactionId: transaction.id } },
        success_url: `${frontendUrl()}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${frontendUrl()}/checkout/cancelled?course=${encodeURIComponent(course.slug)}`,
        expires_at: Math.floor(Date.now() / 1000) + SESSION_LIFETIME_MINUTES * 60 + SESSION_EXPIRY_BUFFER_SECONDS,
      },
      // Same transaction id → same session if this request is retried.
      { idempotencyKey: `checkout-${transaction.id}` }
    );

    if (!session.url) throw new Error('Stripe returned a session without a URL');

    await prisma.transaction.update({
      where: { id: transaction.id },
      data: { stripeCheckoutSessionId: session.id },
    });

    return { url: session.url };
  } catch (err) {
    await prisma.transaction
      .updateMany({ where: { id: transaction.id, status: 'PENDING' }, data: { status: 'FAILED' } })
      .catch(() => undefined);
    console.error('[createCheckoutSession] Stripe session creation failed:', err);
    throw new AppError('Something went wrong starting checkout. Please try again.', 502);
  }
};

// ─── Session status (success page polling) ────────────────────────────────────
// Only ever returns a session that belongs to the requesting user. Reading
// this NEVER creates or changes anything — only the webhook enrols.

export const getSessionStatus = async (userId: string, sessionId: string) => {
  const tx = await prisma.transaction.findUnique({
    where: { stripeCheckoutSessionId: sessionId },
    include: {
      course: { select: { id: true, title: true, slug: true, thumbnail: true, category: { select: { name: true } } } },
    },
  });
  // Same 404 whether it doesn't exist or belongs to someone else.
  if (!tx || tx.userId !== userId) throw new AppError('Checkout session not found', 404);

  const courseInfo = {
    courseSlug: tx.course.slug,
    course: { title: tx.course.title, thumbnail: tx.course.thumbnail, category: tx.course.category?.name ?? '' },
  };

  if (tx.status === 'FAILED') {
    return { status: 'expired' as const, ...courseInfo };
  }

  if (tx.status === 'REFUNDED') {
    return { status: 'refunded' as const, ...courseInfo };
  }

  const enrolment = await getCourseAccess(userId, tx.courseId);

  const confirmed = tx.status === 'COMPLETED' && !!enrolment;
  if (!confirmed) {
    // A session that has outlived its 30-minute window without being paid
    // will be expired by Stripe; report it as such even before that webhook lands.
    const ageMs = Date.now() - tx.createdAt.getTime();
    if (tx.status === 'PENDING' && ageMs > (SESSION_LIFETIME_MINUTES + 2) * 60_000) {
      return { status: 'expired' as const, ...courseInfo };
    }
    return { status: 'pending' as const, ...courseInfo };
  }

  const [firstLesson, lessonCount] = await Promise.all([
    prisma.lesson.findFirst({
      where: { courseId: tx.courseId },
      orderBy: [{ module: { order: 'asc' } }, { order: 'asc' }],
      select: { id: true, title: true, durationMinutes: true },
    }),
    prisma.lesson.count({ where: { courseId: tx.courseId } }),
  ]);

  return {
    status: 'complete' as const,
    ...courseInfo,
    receipt: {
      orderRef: tx.orderRef,
      courseId: tx.courseId,
      courseTitle: tx.course.title,
      courseSlug: tx.course.slug,
      courseThumbnail: tx.course.thumbnail,
      courseCategory: tx.course.category?.name ?? '',
      lessonCount,
      amount: toNumber(tx.amount),
      currency: tx.currency,
      paidAt: tx.paidAt,
      receiptEmail: tx.receiptEmail,
    },
    firstLessonId: firstLesson?.id,
    firstLesson: firstLesson ?? null,
  };
};

// ─── Purchase history + receipts ──────────────────────────────────────────────

const RECEIPT_STATUSES = ['COMPLETED', 'REFUNDED'] as const;

const shapeReceiptRow = (
  tx: Prisma.TransactionGetPayload<{
    include: { course: { select: { id: true; title: true; slug: true; thumbnail: true; category: { select: { name: true } } } } };
  }>
) => ({
  id: tx.id,
  orderRef: tx.orderRef,
  status: tx.status,
  amount: toNumber(tx.amount),
  originalAmount: toNumber(tx.originalAmount),
  discountAmount: toNumber(tx.discountAmount),
  currency: tx.currency,
  paidAt: tx.paidAt,
  refundedAt: tx.refundedAt,
  // Money refunded so far (a partial refund leaves the status COMPLETED).
  amountRefunded: toNumber(tx.amountRefunded),
  cardBrand: tx.cardBrand,
  cardLast4: tx.cardLast4,
  receiptEmail: tx.receiptEmail,
  course: {
    id: tx.course.id,
    title: tx.course.title,
    slug: tx.course.slug,
    thumbnail: tx.course.thumbnail,
    category: tx.course.category?.name ?? '',
  },
});

const RECEIPT_INCLUDE = {
  course: { select: { id: true, title: true, slug: true, thumbnail: true, category: { select: { name: true } } } },
} as const;

export const getMyPayments = async (userId: string) => {
  const rows = await prisma.transaction.findMany({
    where: { userId, status: { in: [...RECEIPT_STATUSES] } },
    include: RECEIPT_INCLUDE,
    orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
  });
  return rows.map(shapeReceiptRow);
};

// userId = null is the staff path (Finance/Admin download any paid receipt).
export const getMyPayment = async (userId: string | null, transactionId: string) => {
  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: { ...RECEIPT_INCLUDE, user: { select: { name: true, email: true } } },
  });
  // Same 404 for "not yours" and "not found", and pending/failed attempts are not receipts.
  if (!tx || (userId !== null && tx.userId !== userId) || !(RECEIPT_STATUSES as readonly string[]).includes(tx.status)) {
    throw new AppError('Receipt not found', 404);
  }
  return { ...shapeReceiptRow(tx), billedTo: { name: tx.user.name, email: tx.user.email } };
};

// ─── Webhook ──────────────────────────────────────────────────────────────────

export const handleWebhook = async (rawBody: Buffer, signature: string | undefined): Promise<WebhookResult> => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new AppError('Webhook secret is not configured', 500);
  if (!signature || !Buffer.isBuffer(rawBody)) throw new AppError('Missing Stripe signature', 400);

  // Signature verification is the very first logic — anything unsigned or
  // invalid is rejected with 400 and nothing else happens.
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new AppError('Invalid Stripe signature', 400);
  }

  try {
    // A signed event that can never be processed (no id, no data.object, not an event at all)
    // would fail again on every retry, so Stripe must be told "received" instead of 500: it is
    // recorded by id (replays are ignored) and logged loudly for a human to look at.
    const unprocessable = unprocessableReason(event);
    if (unprocessable) return await acknowledgeUnprocessable(event, unprocessable);

    switch (event.type) {
      case 'checkout.session.completed':
        return await processCheckoutCompleted(event);
      case 'checkout.session.expired':
        return await processCheckoutExpired(event);
      case 'charge.refunded':
      case 'refund.created':
      case 'refund.updated':
      case 'refund.failed':
        return await processRefundEvent(event);
      default:
        // Not an event we act on. Acknowledge so Stripe doesn't retry it.
        return 'ignored';
    }
  } catch (err) {
    // Any genuine processing failure is a 500 — never a 4xx the global
    // handler might derive from a Prisma error code — so it is unambiguous
    // to Stripe that the delivery was NOT applied and must be retried. The
    // database transaction has already rolled back as a whole.
    if (err instanceof AppError) throw err;
    console.error('[webhook] processing failed — rolled back, returning 500 so Stripe retries', {
      eventId: event.id, type: event.type, error: err,
    });
    throw new AppError('Webhook processing failed', 500);
  }
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Why this (correctly signed) event can never be handled, or null when it looks like a real event. */
const unprocessableReason = (event: unknown): string | null => {
  if (!isObject(event)) return 'the body is not an event object';
  if (typeof event.id !== 'string' || !event.id) return 'the event has no id';
  if (typeof event.type !== 'string' || !event.type) return 'the event has no type';
  const data = event.data;
  if (!isObject(data) || !isObject(data.object)) return 'the event has no data.object';
  // Checkout events are looked up by the session id.
  if (event.type.startsWith('checkout.session.') && typeof data.object.id !== 'string') return 'the checkout session has no id';
  return null;
};

const acknowledgeUnprocessable = async (event: unknown, reason: string): Promise<WebhookResult> => {
  const id = isObject(event) && typeof event.id === 'string' && event.id ? event.id : null;
  const type = isObject(event) && typeof event.type === 'string' && event.type ? event.type : 'unknown';
  console.error(`[webhook] UNPROCESSABLE EVENT acknowledged (200) and not retried: ${reason}`, { eventId: id, type });
  if (!id) return 'ignored'; // nothing to record it under
  if (await prisma.stripeEvent.findUnique({ where: { id }, select: { id: true } })) return 'duplicate';
  await recordEventOnly({ id, type } as Stripe.Event);
  return 'ignored';
};

const processCheckoutCompleted = async (event: Stripe.CheckoutSessionCompletedEvent): Promise<WebhookResult> => {
  const session = event.data.object;

  // Cheap duplicate short-circuit (the unique insert below is the real guard).
  if (await prisma.stripeEvent.findUnique({ where: { id: event.id }, select: { id: true } })) return 'duplicate';

  // Rule: only a paid session may enrol. (Async methods would arrive unpaid;
  // those are not supported here, so acknowledge without acting.)
  if (session.payment_status !== 'paid') {
    console.warn('[webhook] checkout.session.completed with payment_status', session.payment_status, 'session', session.id);
    return 'ignored';
  }

  const transactionId = session.metadata?.transactionId;
  const tx = await prisma.transaction.findFirst({
    where: { stripeCheckoutSessionId: session.id, ...(transactionId ? { id: transactionId } : {}) },
  });

  // The recorded transaction must exist and match the metadata we put on the session.
  if (
    !tx ||
    tx.userId !== session.metadata?.userId ||
    tx.courseId !== session.metadata?.courseId
  ) {
    console.error('[webhook] checkout.session.completed does not match any recorded transaction — nothing applied', {
      eventId: event.id, sessionId: session.id,
    });
    await recordEventOnly(event);
    return 'ignored';
  }

  // Amount + currency must match what we recorded at session creation,
  // compared as integers in minor units (never floats).
  const expectedMinor = toMinorUnits(tx.amount, tx.currency);
  if (session.amount_total !== expectedMinor || session.currency?.toUpperCase() !== tx.currency.toUpperCase()) {
    console.error('[webhook] AMOUNT/CURRENCY MISMATCH — enrolment NOT created, needs manual review', {
      eventId: event.id,
      sessionId: session.id,
      transactionId: tx.id,
      expected: { minor: expectedMinor, currency: tx.currency },
      received: { minor: session.amount_total, currency: session.currency },
    });
    await flagMismatch(event, tx.id, {
      minor: session.amount_total,
      currency: session.currency,
      paymentIntent: session.payment_intent,
    });
    return 'ignored';
  }

  if (tx.status === 'COMPLETED') {
    await recordEventOnly(event);
    return 'duplicate';
  }

  // Card details come from the PaymentIntent's latest charge. Fetched BEFORE
  // the DB transaction: if Stripe can't be reached this throws, nothing is
  // written, the webhook returns 500 and Stripe retries.
  const paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (!paymentIntentId) throw new Error(`Session ${session.id} has no payment_intent`);
  const paymentIntent = await getStripe().paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] });
  // Belt and braces: the PaymentIntent that actually moved the money must
  // also be succeeded and match the recorded amount and currency.
  if (
    paymentIntent.status !== 'succeeded' ||
    paymentIntent.amount !== expectedMinor ||
    paymentIntent.currency.toUpperCase() !== tx.currency.toUpperCase()
  ) {
    console.error('[webhook] PAYMENT INTENT MISMATCH — enrolment NOT created, needs manual review', {
      eventId: event.id,
      sessionId: session.id,
      paymentIntentId: paymentIntent.id,
      status: paymentIntent.status,
      expected: { minor: expectedMinor, currency: tx.currency },
      received: { minor: paymentIntent.amount, currency: paymentIntent.currency },
    });
    await flagMismatch(event, tx.id, {
      minor: paymentIntent.amount,
      currency: paymentIntent.currency,
      paymentIntent: paymentIntent.id,
    });
    return 'ignored';
  }
  const charge = paymentIntent.latest_charge && typeof paymentIntent.latest_charge !== 'string' ? paymentIntent.latest_charge : null;
  const card = charge?.payment_method_details?.card;

  // Set inside the transaction, read only after it has committed.
  let hadAccess = false;
  try {
    await prisma.$transaction(async (db) => {
      // 1. Idempotency marker — same transaction as everything below. A replay
      //    (or a concurrent delivery) hits the primary key and rolls back.
      await db.stripeEvent.create({ data: { id: event.id, type: event.type } });

      // 2. If an enrolment already exists the learner has paid twice (e.g. two
      //    tabs) — keep the one enrolment and flag the payment for a refund.
      const existing = await db.enrollment.findUnique({
        where: { userId_courseId: { userId: tx.userId, courseId: tx.courseId } },
        select: { id: true, paymentStatus: true },
      });
      // A refunded enrolment gives no access, so paying again is a re-purchase
      // (the row is reused), not a duplicate.
      hadAccess = !!existing && hasAccessStatus(existing.paymentStatus);
      if (hadAccess) {
        console.warn('[webhook] DUPLICATE PURCHASE — learner was already enrolled; payment recorded and flagged for review', {
          transactionId: tx.id, paymentIntentId: paymentIntent.id, userId: tx.userId, courseId: tx.courseId,
        });
      }

      // 3. Complete the payment record (and flag it if it was a duplicate).
      await db.transaction.update({
        where: { id: tx.id },
        data: {
          status: 'COMPLETED',
          stripePaymentIntentId: paymentIntent.id,
          cardBrand: card?.brand ?? null,
          cardLast4: card?.last4 ?? null,
          paidAt: new Date(),
          ...(hadAccess ? { reviewReason: 'DUPLICATE_PAYMENT' as const } : {}),
        },
      });
      const enrolment = await db.enrollment.upsert({
        where: { userId_courseId: { userId: tx.userId, courseId: tx.courseId } },
        create: {
          userId: tx.userId,
          courseId: tx.courseId,
          paymentStatus: 'PAID',
          stripePaymentIntentId: paymentIntent.id,
        },
        // Re-purchase after a refund: reuse the row, bought with this payment.
        update: existing && !hadAccess ? { paymentStatus: 'PAID', stripePaymentIntentId: paymentIntent.id } : {},
        select: { id: true },
      });
      // A returning learner keeps their lesson progress: rebuild from it.
      if (!hadAccess) {
        await restoreEnrollmentProgress(db, enrolment.id, tx.userId, tx.courseId);
        // Certificates that were revoked only because of the refund come back.
        await restoreRefundRevokedCertificates(db, tx.userId, tx.courseId);
      }
    });
    // The transaction has committed, and only the delivery whose insert of the
    // event row succeeded gets here (a replay returned 'duplicate' below), so
    // the receipt goes out once. A duplicate payment (the learner already had
    // access) gets no receipt: "you're enrolled" would be wrong, and it is
    // flagged for finance instead.
    if (hadAccess) void queueFinanceAlert(tx.id, { kind: 'duplicate' });
    else void queuePurchaseReceipt(tx.id);
    return 'processed';
  } catch (err) {
    // Replay / concurrent duplicate: the event row already exists, so every
    // write above was rolled back and the first delivery owns the outcome.
    if (await isDuplicateEvent(err, event.id)) return 'duplicate';
    // Anything else: the transaction rolled back as a whole — let it surface
    // as a 500 so Stripe retries the delivery.
    throw err;
  }
};

const processCheckoutExpired = async (event: Stripe.CheckoutSessionExpiredEvent): Promise<WebhookResult> => {
  const session = event.data.object;
  if (await prisma.stripeEvent.findUnique({ where: { id: event.id }, select: { id: true } })) return 'duplicate';

  try {
    await prisma.$transaction(async (db) => {
      await db.stripeEvent.create({ data: { id: event.id, type: event.type } });
      // Only an unpaid (PENDING) attempt can become FAILED — never a completed one.
      await db.transaction.updateMany({
        // Never touch a flagged payment: the money arrived, so it is not "abandoned".
        where: { stripeCheckoutSessionId: session.id, status: 'PENDING', reviewReason: null },
        data: { status: 'FAILED' },
      });
    });
    return 'processed';
  } catch (err) {
    if (await isDuplicateEvent(err, event.id)) return 'duplicate';
    throw err;
  }
};

// A payment that doesn't match what we recorded: the learner is NOT enrolled and
// the transaction stays PENDING (so it is not counted as revenue), but it is
// flagged AMOUNT_MISMATCH with what Stripe actually reported, and the event is
// recorded, all in one database transaction. Replays of the same event are no-ops.
const flagMismatch = async (
  event: Stripe.Event,
  transactionId: string,
  received: { minor: number | null; currency: string | null; paymentIntent: string | Stripe.PaymentIntent | null }
) => {
  const paymentIntentId = typeof received.paymentIntent === 'string' ? received.paymentIntent : received.paymentIntent?.id;
  const currency = received.currency ? received.currency.toUpperCase() : null;
  try {
    await prisma.$transaction(async (db) => {
      await db.stripeEvent.create({ data: { id: event.id, type: event.type } });
      await db.transaction.update({
        where: { id: transactionId },
        data: {
          reviewReason: 'AMOUNT_MISMATCH',
          reviewedAt: null,
          reviewedById: null,
          amountReceived: received.minor === null || !currency ? null : fromMinorUnits(received.minor, currency),
          currencyReceived: currency,
          ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
        },
      });
    });
    // Committed, and only the delivery that wrote the event row gets here.
    void queueFinanceAlert(transactionId, { kind: 'mismatch' });
  } catch (err) {
    if (!(await isDuplicateEvent(err, event.id))) throw err;
  }
};
