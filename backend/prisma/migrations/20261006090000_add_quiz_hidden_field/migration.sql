-- AlterTable: quizzes — admin-controlled "hide from learners" switch
ALTER TABLE "quizzes" ADD COLUMN "isHidden" BOOLEAN NOT NULL DEFAULT false;
