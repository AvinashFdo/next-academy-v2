-- DropIndex
DROP INDEX "lessons_courseId_idx";

-- CreateIndex
CREATE INDEX "lessons_courseId_order_idx" ON "lessons"("courseId", "order");
