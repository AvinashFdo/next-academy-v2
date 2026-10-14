-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELED');

-- CreateEnum
CREATE TYPE "RevocationSource" AS ENUM ('MANUAL', 'REFUND');

-- AlterEnum
ALTER TYPE "TransactionReviewReason" ADD VALUE 'REFUND_FAILED';

-- AlterTable
ALTER TABLE "certificates" ADD COLUMN     "revocationSource" "RevocationSource";

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "amountRefunded" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "refunds" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "stripeRefundId" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL,
    "reason" TEXT,
    "initiatedById" TEXT,
    "refundedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refunds_stripeRefundId_key" ON "refunds"("stripeRefundId");

-- CreateIndex
CREATE INDEX "refunds_transactionId_idx" ON "refunds"("transactionId");

-- CreateIndex
CREATE INDEX "refunds_status_refundedAt_idx" ON "refunds"("status", "refundedAt");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- Backfill (data from before this migration; both are no-ops on a database with no such rows)
-- Every certificate revoked so far was revoked by an admin.
UPDATE "certificates" SET "revocationSource" = 'MANUAL' WHERE "revokedAt" IS NOT NULL;

-- A REFUNDED transaction becomes one full, succeeded refund in the ledger.
INSERT INTO "refunds" ("id", "transactionId", "stripeRefundId", "amount", "currency", "status", "refundedAt", "updatedAt")
SELECT 'legacy_' || t."id", t."id", 'legacy_' || t."id", t."amount", t."currency", 'SUCCEEDED', COALESCE(t."refundedAt", t."updatedAt"), CURRENT_TIMESTAMP
FROM "transactions" t
WHERE t."status" = 'REFUNDED';

UPDATE "transactions" SET "amountRefunded" = "amount" WHERE "status" = 'REFUNDED';
