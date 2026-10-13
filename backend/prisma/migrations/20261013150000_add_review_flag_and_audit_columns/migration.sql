-- CreateEnum
CREATE TYPE "TransactionReviewReason" AS ENUM ('AMOUNT_MISMATCH', 'DUPLICATE_PAYMENT');

-- AlterTable
ALTER TABLE "certificates" ADD COLUMN     "revokedById" TEXT;

-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "grantedById" TEXT;

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "amountReceived" DECIMAL(10,2),
ADD COLUMN     "currencyReceived" TEXT,
ADD COLUMN     "reviewReason" "TransactionReviewReason",
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT;

-- CreateIndex
CREATE INDEX "transactions_reviewReason_reviewedAt_idx" ON "transactions"("reviewReason", "reviewedAt");

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

