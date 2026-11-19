-- Reviews: pending edits and moderation trail
ALTER TABLE "reviews"
  ADD COLUMN "pendingRating"   INTEGER,
  ADD COLUMN "pendingComment"  TEXT,
  ADD COLUMN "pendingAt"       TIMESTAMP(3),
  ADD COLUMN "declinedRating"  INTEGER,
  ADD COLUMN "declinedComment" TEXT,
  ADD COLUMN "editedAt"        TIMESTAMP(3),
  ADD COLUMN "moderatedById"   TEXT,
  ADD COLUMN "moderatedAt"     TIMESTAMP(3);
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_moderatedById_fkey"
  FOREIGN KEY ("moderatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "reviews_pendingAt_idx" ON "reviews"("pendingAt");

CREATE TYPE "ReviewEventKind" AS ENUM
  ('SUBMITTED','EDITED','APPROVED','EDIT_PUBLISHED','EDIT_DECLINED','HIDDEN','RESTORED','UNDO');
CREATE TABLE "review_events" (
  "id" TEXT NOT NULL,
  "reviewId" TEXT NOT NULL,
  "kind" "ReviewEventKind" NOT NULL,
  "actorId" TEXT,
  "note" TEXT,
  "snapshot" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "review_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "review_events_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "review_events_reviewId_createdAt_idx" ON "review_events"("reviewId","createdAt");

-- Contact form messages
CREATE TABLE "contact_messages" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "topic" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "userId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contact_messages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "contact_messages_reference_key" ON "contact_messages"("reference");
