-- AlterTable
ALTER TABLE "lessons" ADD COLUMN     "keyTakeaways" TEXT[] DEFAULT ARRAY[]::TEXT[];
