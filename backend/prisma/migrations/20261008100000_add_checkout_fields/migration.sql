-- Phase 9 — paid checkout. The transactions table is empty at this point, so
-- the NOT NULL columns without defaults and the type change are safe.

-- Money columns become exact decimals (was DOUBLE PRECISION for amount)
ALTER TABLE "transactions" ALTER COLUMN "amount" SET DATA TYPE DECIMAL(10,2);

ALTER TABLE "transactions"
  ADD COLUMN "orderRef" TEXT NOT NULL,
  ADD COLUMN "stripeCheckoutSessionId" TEXT NOT NULL,
  ADD COLUMN "originalAmount" DECIMAL(10,2) NOT NULL,
  ADD COLUMN "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN "receiptEmail" TEXT NOT NULL,
  ADD COLUMN "cardBrand" TEXT,
  ADD COLUMN "cardLast4" TEXT,
  ADD COLUMN "paidAt" TIMESTAMP(3),
  ADD COLUMN "refundedAt" TIMESTAMP(3);

-- The PaymentIntent id isn't known until the payment completes
ALTER TABLE "transactions" ALTER COLUMN "stripePaymentIntentId" DROP NOT NULL;

CREATE UNIQUE INDEX "transactions_orderRef_key" ON "transactions"("orderRef");
CREATE UNIQUE INDEX "transactions_stripeCheckoutSessionId_key" ON "transactions"("stripeCheckoutSessionId");

-- Processed Stripe webhook events (replay protection)
CREATE TABLE "stripe_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stripe_events_pkey" PRIMARY KEY ("id")
);
