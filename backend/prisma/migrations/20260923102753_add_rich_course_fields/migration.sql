-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "courseIncludes" TEXT[],
ADD COLUMN     "entryRequirements" TEXT[],
ADD COLUMN     "faqs" JSONB[],
ADD COLUMN     "highlights" TEXT[],
ADD COLUMN     "whoIsItFor" TEXT[];
