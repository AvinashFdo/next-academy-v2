import crypto from 'node:crypto';
import Stripe from 'stripe';

// An in-memory stand-in for the parts of the Stripe API the app calls. Webhook verification is
// NOT faked: `webhooks` is the real Stripe implementation, fed events signed locally with the
// real algorithm (generateTestHeaderString). Only the calls that would use the network are
// replaced.

const API_VERSION = '2026-06-24.dahlia';
const real = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_000000000000000000000000_fake', {
  apiVersion: API_VERSION as never,
});

const rid = (prefix: string) => `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
const now = () => Math.floor(Date.now() / 1000);

export interface FakeSession {
  id: string;
  object: 'checkout.session';
  status: 'open' | 'complete' | 'expired';
  url: string | null;
  amount_total: number;
  currency: string;
  payment_status: 'unpaid' | 'paid';
  payment_intent: string | null;
  metadata: Record<string, string>;
  client_reference_id: string | null;
  customer_email: string | null;
  created: number;
}

export interface FakePaymentIntent {
  id: string;
  object: 'payment_intent';
  status: string;
  amount: number;
  currency: string;
  latest_charge: { id: string; object: 'charge'; payment_method_details: { card: { brand: string; last4: string } } };
}

export interface FakeRefund {
  id: string;
  object: 'refund';
  amount: number;
  currency: string;
  status: string;
  reason: string | null;
  payment_intent: string;
  metadata: Record<string, string>;
  created: number;
  failure_reason?: string | null;
}

const resourceMissing = (what: string) =>
  new Stripe.errors.StripeInvalidRequestError({ message: `No such ${what}`, type: 'invalid_request_error', code: 'resource_missing' } as never);

class FakeStripe {
  sessions = new Map<string, FakeSession>();
  paymentIntents = new Map<string, FakePaymentIntent>();
  refunds: FakeRefund[] = [];

  /** Every call the app made, in order, for assertions. */
  calls = {
    sessionCreate: [] as { params: Stripe.Checkout.SessionCreateParams; options: unknown }[],
    sessionRetrieve: [] as string[],
    sessionExpire: [] as string[],
    paymentIntentRetrieve: [] as string[],
    refundCreate: [] as { params: Stripe.RefundCreateParams; options: { idempotencyKey?: string } | undefined }[],
    refundList: [] as string[],
  };

  /** One-shot failures: the next call of that kind throws. */
  failNext: { sessionCreate?: Error; paymentIntentRetrieve?: Error; refundCreate?: Error; refundList?: Error } = {};
  /** Status for refunds created through refunds.create (default succeeded). */
  newRefundStatus = 'succeeded';

  reset() {
    this.sessions.clear();
    this.paymentIntents.clear();
    this.refunds = [];
    this.calls = { sessionCreate: [], sessionRetrieve: [], sessionExpire: [], paymentIntentRetrieve: [], refundCreate: [], refundList: [] };
    this.failNext = {};
    this.newRefundStatus = 'succeeded';
  }

  // ─── the SDK surface the app uses ─────────────────────────────────────────

  get client(): Stripe {
    const self = this;
    return {
      webhooks: real.webhooks,
      checkout: {
        sessions: {
          create: async (params: Stripe.Checkout.SessionCreateParams, options?: unknown) => {
            self.calls.sessionCreate.push({ params, options });
            if (self.failNext.sessionCreate) { const e = self.failNext.sessionCreate; self.failNext.sessionCreate = undefined; throw e; }
            const line = params.line_items?.[0]?.price_data;
            const id = rid('cs_test');
            const session: FakeSession = {
              id, object: 'checkout.session', status: 'open', url: `https://checkout.stripe.test/c/pay/${id}`,
              amount_total: (line?.unit_amount ?? 0) * (params.line_items?.[0]?.quantity ?? 1),
              currency: (line?.currency ?? 'usd').toLowerCase(),
              payment_status: 'unpaid', payment_intent: null,
              metadata: { ...((params.metadata ?? {}) as Record<string, string>) }, client_reference_id: params.client_reference_id ?? null,
              customer_email: params.customer_email ?? null, created: now(),
            };
            self.sessions.set(id, session);
            return session as unknown as Stripe.Checkout.Session;
          },
          retrieve: async (id: string) => {
            self.calls.sessionRetrieve.push(id);
            const s = self.sessions.get(id);
            if (!s) throw resourceMissing('checkout.session');
            return s as unknown as Stripe.Checkout.Session;
          },
          expire: async (id: string) => {
            self.calls.sessionExpire.push(id);
            const s = self.sessions.get(id);
            if (!s) throw resourceMissing('checkout.session');
            s.status = 'expired';
            s.url = null;
            return s as unknown as Stripe.Checkout.Session;
          },
        },
      },
      paymentIntents: {
        retrieve: async (id: string) => {
          self.calls.paymentIntentRetrieve.push(id);
          if (self.failNext.paymentIntentRetrieve) { const e = self.failNext.paymentIntentRetrieve; self.failNext.paymentIntentRetrieve = undefined; throw e; }
          const pi = self.paymentIntents.get(id);
          if (!pi) throw resourceMissing('payment_intent');
          return pi as unknown as Stripe.PaymentIntent;
        },
      },
      refunds: {
        create: async (params: Stripe.RefundCreateParams, options?: { idempotencyKey?: string }) => {
          self.calls.refundCreate.push({ params, options });
          if (self.failNext.refundCreate) { const e = self.failNext.refundCreate; self.failNext.refundCreate = undefined; throw e; }
          const pi = String(params.payment_intent);
          const refund = self.addRefund(pi, {
            amount: params.amount ?? 0,
            status: self.newRefundStatus,
            reason: (params.reason as string | undefined) ?? null,
            metadata: (params.metadata as Record<string, string> | undefined) ?? {},
          });
          return refund as unknown as Stripe.Refund;
        },
        list: (params: { payment_intent?: string }) => {
          self.calls.refundList.push(String(params.payment_intent));
          const items = self.refunds.filter((r) => r.payment_intent === params.payment_intent);
          const failure = self.failNext.refundList;
          self.failNext.refundList = undefined;
          return {
            async *[Symbol.asyncIterator]() {
              if (failure) throw failure;
              for (const r of items) yield r as unknown as Stripe.Refund;
            },
          };
        },
      },
    } as unknown as Stripe;
  }

  // ─── scenario helpers for tests ───────────────────────────────────────────

  /**
   * The customer pays a session. Creates the PaymentIntent and returns the session as Stripe
   * would put it in a checkout.session.completed event. Override amount/currency to simulate
   * a payment that does not match what was recorded.
   */
  pay(sessionId: string, opts: { amount?: number; currency?: string; paymentIntentId?: string; piStatus?: string; piAmount?: number; piCurrency?: string; paymentStatus?: 'paid' | 'unpaid' } = {}) {
    const s = this.sessions.get(sessionId);
    if (!s) throw new Error(`fake Stripe: no session ${sessionId}`);
    const piId = opts.paymentIntentId ?? rid('pi_test');
    const amount = opts.amount ?? s.amount_total;
    const currency = (opts.currency ?? s.currency).toLowerCase();
    this.paymentIntents.set(piId, {
      id: piId, object: 'payment_intent', status: opts.piStatus ?? 'succeeded',
      amount: opts.piAmount ?? amount, currency: (opts.piCurrency ?? currency).toLowerCase(),
      latest_charge: { id: rid('ch_test'), object: 'charge', payment_method_details: { card: { brand: 'visa', last4: '4242' } } },
    });
    return { ...s, status: 'complete' as const, payment_status: opts.paymentStatus ?? ('paid' as const), payment_intent: piId, amount_total: amount, currency } satisfies FakeSession;
  }

  addRefund(paymentIntentId: string, opts: { amount: number; status?: string; reason?: string | null; metadata?: Record<string, string>; id?: string; created?: number; failure_reason?: string | null }): FakeRefund {
    const pi = this.paymentIntents.get(paymentIntentId);
    const refund: FakeRefund = {
      id: opts.id ?? rid('re_test'), object: 'refund', amount: opts.amount, currency: pi?.currency ?? 'usd',
      status: opts.status ?? 'succeeded', reason: opts.reason ?? null, payment_intent: paymentIntentId,
      metadata: opts.metadata ?? {}, created: opts.created ?? now(), failure_reason: opts.failure_reason ?? null,
    };
    this.refunds.push(refund);
    return refund;
  }

  setRefundStatus(refundId: string, status: string, failure_reason?: string) {
    const r = this.refunds.find((x) => x.id === refundId);
    if (!r) throw new Error(`fake Stripe: no refund ${refundId}`);
    r.status = status;
    if (failure_reason) r.failure_reason = failure_reason;
  }
}

export const stripeFake = new FakeStripe();
export const WEBHOOK_SECRET = () => process.env.STRIPE_WEBHOOK_SECRET as string;

/** Builds an event envelope. Pass an id to replay the same event. */
export const buildEvent = (type: string, object: unknown, id?: string): Stripe.Event =>
  ({
    id: id ?? rid('evt_tst'),
    object: 'event',
    api_version: API_VERSION,
    created: now(),
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
    data: { object },
  }) as unknown as Stripe.Event;

/** A Stripe-Signature header for a payload, made with the real signing algorithm. */
export const signPayload = (payload: string, secret = WEBHOOK_SECRET(), timestamp?: number): string =>
  real.webhooks.generateTestHeaderString({ payload, secret, ...(timestamp ? { timestamp } : {}) });
