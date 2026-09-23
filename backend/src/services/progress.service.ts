import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';

// ─── Get full course learning data for an enrolled learner ────────────────────

export const getCourseLearningData = async (
  userId: string,
  courseId: string
) => {
  // Enrollment check must be first - it's the gate
  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });

  if (!enrollment) {
    throw new AppError('You must be enrolled in this course to access it', 403);
  }

  // Course, progress, and passed-quiz lookups are independent - run in parallel
  const [course, completedProgress, passedAttempts] = await Promise.all([
    prisma.course.findUnique({
      where: { id: courseId },
      include: {
        lessons: {
          include: {
            resources: true,
            quiz: {
              select: {
                id: true,
                title: true,
                passMark: true,
                timeLimitMinutes: true,
                _count: { select: { questions: true } },
              },
            },
          },
          orderBy: { order: 'asc' },
        },
      },
    }),
    prisma.lessonProgress.findMany({
      where: { userId, courseId },
    }),
    // Include passed quiz IDs so the frontend can gate the complete button
    prisma.quizAttempt.findMany({
      where: { userId, courseId, passed: true },
      select: { quizId: true },
    }),
  ]);

  if (!course) throw new AppError('Course not found', 404);

  const completedLessonIds = new Set(
    completedProgress.filter((p) => p.completed).map((p) => p.lessonId)
  );

  // Determine unlocked lessons: first is always unlocked,
  // each subsequent lesson unlocks only if the previous is completed
  const lessonsWithStatus = course.lessons.map((lesson, index) => {
    const isCompleted = completedLessonIds.has(lesson.id);
    const isUnlocked =
      index === 0 || completedLessonIds.has(course.lessons[index - 1].id);

    return {
      ...lesson,
      isCompleted,
      isUnlocked,
    };
  });

  const passedQuizIds = passedAttempts.map((a) => a.quizId);

  return {
    course: { ...course, lessons: undefined },
    lessons: lessonsWithStatus,
    enrollment,
    passedQuizIds,
  };
};

// ─── Mark a lesson complete ────────────────────────────────────────────────────

export const markLessonComplete = async (
  userId: string,
  lessonId: string
) => {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { quiz: true },
  });

  if (!lesson) throw new AppError('Lesson not found', 404);

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: lesson.courseId } },
  });

  if (!enrollment) {
    throw new AppError('You are not enrolled in this course', 403);
  }

  // If the lesson has a quiz, the learner must have passed it
  if (lesson.quiz) {
    const passedAttempt = await prisma.quizAttempt.findFirst({
      where: {
        userId,
        quizId: lesson.quiz.id,
        passed: true,
      },
    });

    if (!passedAttempt) {
      throw new AppError(
        'You must pass the quiz before completing this lesson',
        400
      );
    }
  }

  // Wrap lesson progress upsert and enrollment progress update in a transaction
  const allLessons = await prisma.lesson.findMany({
    where: { courseId: lesson.courseId },
    select: { id: true },
  });

  const result = await prisma.$transaction(async (tx) => {
    await tx.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      create: {
        userId,
        lessonId,
        courseId: lesson.courseId,
        completed: true,
        completedAt: new Date(),
      },
      update: {
        completed: true,
        completedAt: new Date(),
      },
    });

    const completedCount = await tx.lessonProgress.count({
      where: { userId, courseId: lesson.courseId, completed: true },
    });

    const progressPercent = Math.round(
      (completedCount / allLessons.length) * 100
    );

    const updatedEnrollment = await tx.enrollment.update({
      where: { userId_courseId: { userId, courseId: lesson.courseId } },
      data: {
        progress: progressPercent,
        ...(progressPercent >= 100 && !enrollment.completedAt
          ? { completedAt: new Date() }
          : {}),
      },
    });

    return updatedEnrollment;
  });

  return result;
};
