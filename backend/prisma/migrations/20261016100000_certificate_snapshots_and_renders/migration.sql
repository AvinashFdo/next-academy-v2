-- Snapshots: add nullable, backfill from the live user and course, then make required.
ALTER TABLE "certificates"
  ADD COLUMN "recipientName"       TEXT,
  ADD COLUMN "courseTitleSnapshot" TEXT,
  ADD COLUMN "designVersion"       INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "thumbnailUrl"        TEXT,
  ADD COLUMN "shareImageUrl"       TEXT,
  ADD COLUMN "renderError"         TEXT,
  ADD COLUMN "renderAttentionAt"   TIMESTAMP(3);

UPDATE "certificates" c
   SET "recipientName"       = u."name",
       "courseTitleSnapshot" = co."title"
  FROM "users" u, "courses" co
 WHERE u."id" = c."userId" AND co."id" = c."courseId";

ALTER TABLE "certificates"
  ALTER COLUMN "recipientName"       SET NOT NULL,
  ALTER COLUMN "courseTitleSnapshot" SET NOT NULL;
