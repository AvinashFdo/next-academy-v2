import type Stripe from 'stripe';
import prisma from '../utils/prisma';
import { Prisma } from '../generated/prisma';

export type WebhookResult = 'processed' | 'duplicate' | 'ignored';

// A unique-constraint error only means "this event was already handled" if the
// stripe_events row really exists. A clash on some OTHER unique column (e.g. a
// PaymentIntent id already on another transaction) is a genuine failure: it
// rolls everything back and must surface as a 500 so Stripe retries.
export const isDuplicateEvent = async (err: unknown, eventId: string): Promise<boolean> => {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') return false;
  return !!(await prisma.stripeEvent.findUnique({ where: { id: eventId }, select: { id: true } }));
};

// Records an event we deliberately did not act on, so a retry doesn't reprocess it.
export const recordEventOnly = async (event: Stripe.Event) => {
  try {
    await prisma.stripeEvent.create({ data: { id: event.id, type: event.type } });
  } catch (err) {
    if (!(await isDuplicateEvent(err, event.id))) throw err;
  }
};
