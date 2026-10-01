-- CreateEnum
CREATE TYPE "QuizKind" AS ENUM ('LESSON_QUIZ', 'MODULE_ASSESSMENT');

-- AlterTable: quizzes — a quiz now belongs to either a lesson or a module
ALTER TABLE "quizzes" ALTER COLUMN "lessonId" DROP NOT NULL;
ALTER TABLE "quizzes" ADD COLUMN "kind" "QuizKind" NOT NULL DEFAULT 'LESSON_QUIZ',
ADD COLUMN "moduleId" TEXT;

-- AlterTable: questions — optional "covered lesson" for module-assessment score-by-lesson
ALTER TABLE "questions" ADD COLUMN "topicLessonId" TEXT;

-- AlterTable: quiz_attempts — timed, shuffled, numbered attempts (module assessments only)
ALTER TABLE "quiz_attempts" ADD COLUMN "attemptNumber" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "questionOrder" JSONB,
ADD COLUMN     "topicScores" JSONB;

-- CreateTable
CREATE TABLE "module_progress" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "lessonsDoneAt" TIMESTAMP(3),
    "assessmentPassedAt" TIMESTAMP(3),
    "waivedAt" TIMESTAMP(3),
    "bestScore" INTEGER,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "module_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quizzes_moduleId_key" ON "quizzes"("moduleId");

-- CreateIndex
CREATE INDEX "questions_topicLessonId_idx" ON "questions"("topicLessonId");

-- CreateIndex
CREATE INDEX "quiz_attempts_userId_quizId_passed_idx" ON "quiz_attempts"("userId", "quizId", "passed");

-- CreateIndex
CREATE INDEX "module_progress_moduleId_idx" ON "module_progress"("moduleId");

-- CreateIndex
CREATE UNIQUE INDEX "module_progress_enrollmentId_moduleId_key" ON "module_progress"("enrollmentId", "moduleId");

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_topicLessonId_fkey" FOREIGN KEY ("topicLessonId") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_progress" ADD CONSTRAINT "module_progress_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_progress" ADD CONSTRAINT "module_progress_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraint: a quiz has exactly one owner (a lesson quiz, or a module assessment)
ALTER TABLE "quizzes" ADD CONSTRAINT "quiz_owner_xor" CHECK (
  ("kind" = 'LESSON_QUIZ' AND "lessonId" IS NOT NULL AND "moduleId" IS NULL)
  OR ("kind" = 'MODULE_ASSESSMENT' AND "moduleId" IS NOT NULL AND "lessonId" IS NULL)
);
