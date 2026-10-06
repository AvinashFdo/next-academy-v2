import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import {
  assertModuleUnlocked,
  computeModuleStates,
  getModuleProgressMap,
  recomputeLessonsDoneAt,
} from './moduleProgress.service';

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
        // `order` is only unique WITHIN a module (each module's lessons
        // restart at 1), so sorting by lesson order alone interleaves
        // lessons from different modules — sort by the module's own order
        // first, then by lesson order within it, so this flat list matches
        // actual course sequence (sequential unlock, lesson numbering, and
        // Previous/Next in the player all depend on this order being right).
        lessons: {
          include: {
            resources: true,
            quiz: {
              select: {
                id: true,
                title: true,
                passMark: true,
                timeLimitMinutes: true,
                isHidden: true,
                _count: { select: { questions: true } },
              },
            },
          },
          orderBy: [{ module: { order: 'asc' } }, { order: 'asc' }],
        },
        modules: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            title: true,
            order: true,
            lessons: { select: { id: true }, orderBy: { order: 'asc' } },
            assessment: {
              select: {
                id: true,
                title: true,
                passMark: true,
                timeLimitMinutes: true,
                _count: { select: { questions: true } },
              },
            },
          },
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

  // Module assessment gating: a module (after the first) is locked until the
  // previous module's assessment (if it has one) is passed or waived.
  const progressMap = await getModuleProgressMap(enrollment.id);
  const moduleStates = computeModuleStates(course.modules, progressMap);
  const gatedModuleIds = new Set(moduleStates.filter((s) => s.gated).map((s) => s.moduleId));
  const stateByModule = new Map(moduleStates.map((s) => [s.moduleId, s]));
  const lessonModuleId = new Map(course.lessons.map((l) => [l.id, l.moduleId]));

  // Determine unlocked lessons: first is always unlocked,
  // each subsequent lesson unlocks only if the previous is completed —
  // AND its module isn't gated behind an unpassed previous assessment.
  const lessonsWithStatus = course.lessons.map((lesson, index) => {
    const isCompleted = completedLessonIds.has(lesson.id);
    const sequentiallyUnlocked =
      index === 0 || completedLessonIds.has(course.lessons[index - 1].id);
    const isUnlocked = sequentiallyUnlocked && !gatedModuleIds.has(lessonModuleId.get(lesson.id)!);

    // A hidden quiz is invisible to learners — treat the lesson as quiz-free.
    const { quiz, ...lessonRest } = lesson;
    const visibleQuiz = quiz && !quiz.isHidden
      ? { id: quiz.id, title: quiz.title, passMark: quiz.passMark, timeLimitMinutes: quiz.timeLimitMinutes, _count: quiz._count }
      : null;

    return {
      ...lessonRest,
      quiz: visibleQuiz,
      isCompleted,
      isUnlocked,
    };
  });

  const passedQuizIds = passedAttempts.map((a) => a.quizId);

  // Lessons grouped by module — same status flags as the flat list above
  const lessonsWithStatusById = new Map(lessonsWithStatus.map((l) => [l.id, l]));
  const modulesWithStatus = course.modules.map((mod) => ({
    id: mod.id,
    title: mod.title,
    order: mod.order,
    lessons: mod.lessons.map((l) => lessonsWithStatusById.get(l.id)).filter(Boolean),
    assessment: stateByModule.get(mod.id)?.assessment ?? null,
    gated: stateByModule.get(mod.id)?.gated ?? false,
  }));

  return {
    course: { ...course, lessons: undefined, modules: undefined },
    lessons: lessonsWithStatus,
    modules: modulesWithStatus,
    enrollment,
    passedQuizIds,
  };
};

// ─── Track "last viewed lesson" for the learner dashboard's resume card ──────

export const trackLessonView = async (userId: string, lessonId: string) => {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) throw new AppError('Lesson not found', 404);

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: lesson.courseId } },
  });
  if (!enrollment) throw new AppError('You are not enrolled in this course', 403);

  // Server-side gate: opening a lesson in a module that's locked behind an
  // unpassed previous-module assessment is blocked even if the UI link is
  // somehow reached directly.
  await assertModuleUnlocked(userId, lessonId);

  return prisma.enrollment.update({
    where: { userId_courseId: { userId, courseId: lesson.courseId } },
    data: { lastLessonId: lessonId, lastAccessedAt: new Date() },
  });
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

  // Server-side gate: can't complete a lesson in a module that's locked
  // behind an unpassed previous-module assessment.
  await assertModuleUnlocked(userId, lessonId);

  // If the lesson has a (visible) quiz, the learner must have passed it —
  // a hidden quiz can't be taken, so it must not block completion either.
  if (lesson.quiz && !lesson.quiz.isHidden) {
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

  // Fire-and-forget — certificate PDF generation shouldn't block the
  // learner's "lesson complete" response. issueCertificateIfEligible is a
  // no-op unless progress is actually 100 and no certificate exists yet
  // (and, if the last module has an assessment, it's been passed/waived).
  if (result.progress >= 100) {
    const { issueCertificateIfEligible } = await import('./certificate.service');
    issueCertificateIfEligible(userId, lesson.courseId).catch((err) =>
      console.error('[markLessonComplete] certificate issuance failed:', err)
    );
  }

  // If this was the module's last incomplete lesson, its assessment (if any)
  // just unlocked — let the player show a one-time toast for it.
  const { assessmentUnlocked } = await recomputeLessonsDoneAt(userId, lessonId);

  return { ...result, assessmentUnlocked };
};
