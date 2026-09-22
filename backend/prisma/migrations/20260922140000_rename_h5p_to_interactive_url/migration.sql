-- Rename lessons.h5pUrl to lessons.interactiveUrl (preserves existing data)
ALTER TABLE "public"."lessons" RENAME COLUMN "h5pUrl" TO "interactiveUrl";
