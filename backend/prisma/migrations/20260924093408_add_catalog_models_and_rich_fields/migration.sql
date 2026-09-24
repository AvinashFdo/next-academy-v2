-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'PUBLISHED', 'HIDDEN');

-- AlterTable
ALTER TABLE "certificates" ADD COLUMN     "revokedAt" TIMESTAMP(3),
ADD COLUMN     "revokedReason" TEXT;

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "compareAtPrice" DOUBLE PRECISION,
ADD COLUMN     "featuredOrder" INTEGER,
ADD COLUMN     "instructorId" TEXT,
ADD COLUMN     "isFeatured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ratingAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "ratingCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "subCategoryId" TEXT;

-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "lastAccessedAt" TIMESTAMP(3),
ADD COLUMN     "lastLessonId" TEXT;

-- AlterTable
ALTER TABLE "lessons" ADD COLUMN     "durationMinutes" INTEGER,
ADD COLUMN     "moduleId" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "notifyCertificates" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyCourseUpdates" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyMarketing" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notifyQuizResults" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#DCEAFB',
    "order" INTEGER NOT NULL DEFAULT 0,
    "parentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructors" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "bio" TEXT,
    "photo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instructors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modules" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "modules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "categories_parentId_idx" ON "categories"("parentId");

-- CreateIndex
CREATE INDEX "reviews_courseId_status_idx" ON "reviews"("courseId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_userId_courseId_key" ON "reviews"("userId", "courseId");

-- CreateIndex
CREATE INDEX "modules_courseId_order_idx" ON "modules"("courseId", "order");

-- CreateIndex
CREATE INDEX "courses_categoryId_idx" ON "courses"("categoryId");

-- CreateIndex
CREATE INDEX "courses_instructorId_idx" ON "courses"("instructorId");

-- CreateIndex
CREATE INDEX "lessons_moduleId_idx" ON "lessons"("moduleId");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_subCategoryId_fkey" FOREIGN KEY ("subCategoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "instructors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modules" ADD CONSTRAINT "modules_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ════════════════════════════════════════════════════════════════════════════
-- Data backfill — categories, instructors, modules
-- (see handoff/backend-changes.md "Data migrations"). Everything above this
-- point is purely additive (new nullable columns / new tables), so it's safe
-- to run standalone; this section populates the new relations from the
-- existing free-text courses.category / courses.instructor columns and
-- creates a default "Module 1" per course so every lesson has a module.
-- ════════════════════════════════════════════════════════════════════════════

-- 1. Categories: one row per distinct non-empty courses.category value
INSERT INTO "categories" ("id", "name", "slug", "order", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  src.category,
  trim(both '-' from regexp_replace(lower(trim(src.category)), '[^a-z0-9]+', '-', 'g')),
  0,
  now(),
  now()
FROM (SELECT DISTINCT category FROM "courses" WHERE category IS NOT NULL AND btrim(category) <> '') src
ON CONFLICT ("slug") DO NOTHING;

-- Point each course at its category by matching the original free-text name
UPDATE "courses" c
SET "categoryId" = cat."id"
FROM "categories" cat
WHERE cat."name" = c."category" AND c."categoryId" IS NULL;

-- 2. Instructors: one row per distinct non-empty courses.instructor value
INSERT INTO "instructors" ("id", "name", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  src.instructor,
  now(),
  now()
FROM (SELECT DISTINCT instructor FROM "courses" WHERE instructor IS NOT NULL AND btrim(instructor) <> '') src;

UPDATE "courses" c
SET "instructorId" = ins."id"
FROM "instructors" ins
WHERE ins."name" = c."instructor" AND c."instructorId" IS NULL;

-- 3. Modules: a single "Module 1" per course, with all of that course's
--    existing lessons pointed at it
INSERT INTO "modules" ("id", "courseId", "title", "order", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, c."id", 'Module 1', 1, now(), now()
FROM "courses" c;

UPDATE "lessons" l
SET "moduleId" = m."id"
FROM "modules" m
WHERE m."courseId" = l."courseId" AND m."title" = 'Module 1' AND m."order" = 1;
