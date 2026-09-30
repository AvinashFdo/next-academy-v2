-- AlterEnum
ALTER TYPE "QuestionType" ADD VALUE 'TRUE_FALSE';

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "config" JSONB,
ADD COLUMN     "points" DOUBLE PRECISION NOT NULL DEFAULT 1;
