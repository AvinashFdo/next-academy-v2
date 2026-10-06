import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { Prisma } from '../generated/prisma';
import {
  getOrderedModulesWithAssessment,
  getModuleProgressMap,
  computeModuleStates,
  recomputeEnrollmentProgress,
} from './moduleProgress.service';

// ─── Small Fisher-Yates shuffle (true-random — a new order every attempt, ────
// ─── unlike the deterministic per-learner shuffle used for drag & drop) ──────
function shuffleArray<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const assessmentTitle = (moduleOrder: number) => `Module ${String(moduleOrder).padStart(2, '0')} assessment`;

// ─── Admin: create the assessment for a module ───────────────────────────────

export const createAssessment = async (moduleId: string) => {
  const mod = await prisma.module.findUnique({
    where: { id: moduleId },
    include: { assessment: true },
  });
  if (!mod) throw new AppError('Module not found', 404);
  if (mod.assessment) throw new AppError('This module already has an assessment', 409);

  const quiz = await prisma.quiz.create({
    data: {
      kind: 'MODULE_ASSESSMENT',
      moduleId,
      title: assessmentTitle(mod.order),
      passMark: 80,
      timeLimitMinutes: 30,
    },
  });

  // If learners have already moved on to the next module, grandfather their
  // access rather than retroactively locking them out.
  const { waiveModuleForLearnersAhead } = await import('./moduleProgress.service');
  await waiveModuleForLearnersAhead(moduleId);

  return quiz;
};

// ─── Admin: fetch the assessment for a module (full data, incl. answers) ────

export const getAssessmentByModule = async (moduleId: string) => {
  const mod = await prisma.module.findUnique({
    where: { id: moduleId },
    select: {
      id: true,
      title: true,
      order: true,
      courseId: true,
      lessons: { select: { id: true, title: true, order: true }, orderBy: { order: 'asc' } },
      course: { select: { title: true, _count: { select: { enrollments: true } } } },
    },
  });
  if (!mod) throw new AppError('Module not found', 404);

  const quiz = await prisma.quiz.findUnique({
    where: { moduleId },
    include: {
      questions: {
        include: { options: { orderBy: { order: 'asc' } }, topicLesson: { select: { id: true, title: true } } },
        orderBy: { order: 'asc' },
      },
    },
  });
  if (!quiz) throw new AppError('This module does not have an assessment yet', 404);

  const nextModule = await prisma.module.findFirst({
    where: { courseId: mod.courseId, order: { gt: mod.order } },
    orderBy: { order: 'asc' },
    select: { id: true, title: true, order: true },
  });

  return {
    quiz,
    module: { id: mod.id, title: mod.title, order: mod.order },
    courseTitle: mod.course.title,
    lessons: mod.lessons,
    nextModule,
    isLastModule: !nextModule,
    enrollmentCount: mod.course._count.enrollments,
  };
};

// ─── Admin: update assessment settings ───────────────────────────────────────

export const updateAssessment = async (
  assessmentId: string,
  data: { title?: string; passMark?: number; timeLimitMinutes?: number | null }
) => {
  const quiz = await prisma.quiz.findUnique({ where: { id: assessmentId } });
  if (!quiz || quiz.kind !== 'MODULE_ASSESSMENT') throw new AppError('Assessment not found', 404);

  if (data.passMark !== undefined && (data.passMark < 50 || data.passMark > 100)) {
    throw new AppError('Pass mark must be between 50 and 100', 400);
  }
  if (
    data.timeLimitMinutes !== undefined &&
    data.timeLimitMinutes !== null &&
    (data.timeLimitMinutes < 5 || data.timeLimitMinutes > 180)
  ) {
    throw new AppError('Time limit must be between 5 and 180 minutes', 400);
  }

  return prisma.quiz.update({
    where: { id: assessmentId },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.passMark !== undefined && { passMark: data.passMark }),
      ...(data.timeLimitMinutes !== undefined && { timeLimitMinutes: data.timeLimitMinutes }),
    },
  });
};

// ─── Admin: delete assessment (removes the gate immediately) ────────────────

export const deleteAssessment = async (assessmentId: string) => {
  const quiz = await prisma.quiz.findUnique({ where: { id: assessmentId } });
  if (!quiz || quiz.kind !== 'MODULE_ASSESSMENT') throw new AppError('Assessment not found', 404);
  await prisma.quiz.delete({ where: { id: assessmentId } });
};

// ─── Learner: start-screen data ──────────────────────────────────────────────

export const getAssessmentIntro = async (assessmentId: string, userId: string) => {
  const quiz = await prisma.quiz.findUnique({
    where: { id: assessmentId },
    include: {
      module: {
        select: {
          id: true,
          title: true,
          order: true,
          courseId: true,
          lessons: { select: { id: true, title: true, durationMinutes: true }, orderBy: { order: 'asc' } },
        },
      },
      _count: { select: { questions: true } },
    },
  });
  if (!quiz || quiz.kind !== 'MODULE_ASSESSMENT' || !quiz.module) throw new AppError('Assessment not found', 404);

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: quiz.module.courseId } },
  });
  if (!enrollment) throw new AppError('You must be enrolled in this course to access this assessment', 403);

  await autoExpireOpenAttempt(quiz.id, userId);

  const modules = await getOrderedModulesWithAssessment(quiz.module.courseId);
  const progressMap = await getModuleProgressMap(enrollment.id);
  const states = computeModuleStates(modules, progressMap);
  const thisState = states.find((s) => s.moduleId === quiz.module!.id);

  if (thisState?.gated) {
    throw new AppError(
      "This module is locked until you pass the previous module's assessment",
      403,
      { code: 'MODULE_GATED', details: { moduleId: quiz.module.id } }
    );
  }

  const moduleIndex = modules.findIndex((m) => m.id === quiz.module!.id);
  const nextModule = modules[moduleIndex + 1] ?? null;

  const progress = progressMap.get(quiz.module.id);
  const lastAttempt = await prisma.quizAttempt.findFirst({
    where: { quizId: quiz.id, userId, submittedAt: { not: null } },
    orderBy: { submittedAt: 'desc' },
    select: { score: true, attemptNumber: true },
  });

  return {
    module: { id: quiz.module.id, title: quiz.module.title, order: quiz.module.order },
    lessons: quiz.module.lessons,
    questionCount: quiz._count.questions,
    passMark: quiz.passMark,
    timeLimitMinutes: quiz.timeLimitMinutes,
    nextModule: nextModule ? { id: nextModule.id, title: nextModule.title, lessonCount: nextModule.lessons.length } : null,
    isLastModule: !nextModule,
    lastAttempt: lastAttempt ? { score: lastAttempt.score, attemptNumber: lastAttempt.attemptNumber } : null,
    attemptNumber: (progress?.attempts ?? 0) + 1,
    state: thisState?.assessment?.state ?? 'unlocked',
  };
};

interface AttemptQuestionView {
  id: string;
  text: string;
  order: number;
  topicLesson: { id: string; title: string } | null;
  options: { id: string; text: string }[];
}

const buildAttemptQuestionView = (
  quiz: {
    questions: {
      id: string;
      text: string;
      order: number;
      topicLesson: { id: string; title: string } | null;
      options: { id: string; text: string }[];
    }[];
  },
  questionOrder: { questionId: string; optionIds: string[] }[] | null
): AttemptQuestionView[] => {
  const questionsById = new Map(quiz.questions.map((q) => [q.id, q]));
  const order = questionOrder && questionOrder.length > 0 ? questionOrder : quiz.questions.map((q) => ({ questionId: q.id, optionIds: q.options.map((o) => o.id) }));

  return order
    .map(({ questionId, optionIds }) => {
      const q = questionsById.get(questionId);
      if (!q) return null;
      const optionsById = new Map(q.options.map((o) => [o.id, o]));
      return {
        id: q.id,
        text: q.text,
        order: q.order,
        topicLesson: q.topicLesson,
        options: optionIds.map((id) => optionsById.get(id)).filter((o): o is { id: string; text: string } => !!o),
      };
    })
    .filter((q): q is AttemptQuestionView => !!q);
};

// ─── Learner: start (or resume) an attempt ───────────────────────────────────

export const startAssessmentAttempt = async (assessmentId: string, userId: string) => {
  const quiz = await prisma.quiz.findUnique({
    where: { id: assessmentId },
    include: {
      module: { select: { id: true, courseId: true } },
      questions: {
        select: {
          id: true,
          text: true,
          order: true,
          topicLesson: { select: { id: true, title: true } },
          options: { select: { id: true, text: true }, orderBy: { order: 'asc' } },
        },
        orderBy: { order: 'asc' },
      },
    },
  });
  if (!quiz || quiz.kind !== 'MODULE_ASSESSMENT' || !quiz.module) throw new AppError('Assessment not found', 404);

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: quiz.module.courseId } },
  });
  if (!enrollment) throw new AppError('You must be enrolled in this course to attempt this assessment', 403);

  await autoExpireOpenAttempt(assessmentId, userId);

  const modules = await getOrderedModulesWithAssessment(quiz.module.courseId);
  const progressMap = await getModuleProgressMap(enrollment.id);
  const states = computeModuleStates(modules, progressMap);
  const thisState = states.find((s) => s.moduleId === quiz.module!.id);

  if (thisState?.gated || thisState?.assessment?.state === 'locked') {
    throw new AppError('This assessment is locked', 403, {
      code: 'MODULE_GATED',
      details: { moduleId: quiz.module.id },
    });
  }

  // Resume an unexpired open attempt instead of starting a fresh one
  const openAttempt = await prisma.quizAttempt.findFirst({
    where: { quizId: assessmentId, userId, submittedAt: null },
    orderBy: { startedAt: 'desc' },
  });
  if (openAttempt && (!openAttempt.expiresAt || openAttempt.expiresAt.getTime() >= Date.now())) {
    return {
      attempt: openAttempt,
      questions: buildAttemptQuestionView(quiz, openAttempt.questionOrder as unknown as { questionId: string; optionIds: string[] }[] | null),
    };
  }

  const submittedCount = await prisma.quizAttempt.count({
    where: { quizId: assessmentId, userId, submittedAt: { not: null } },
  });

  const shuffledQuestions = shuffleArray(quiz.questions);
  const questionOrder = shuffledQuestions.map((q) => ({
    questionId: q.id,
    optionIds: shuffleArray(q.options.map((o) => o.id)),
  }));

  const startedAt = new Date();
  const expiresAt = quiz.timeLimitMinutes ? new Date(startedAt.getTime() + quiz.timeLimitMinutes * 60_000) : null;

  const attempt = await prisma.quizAttempt.create({
    data: {
      quizId: assessmentId,
      userId,
      courseId: quiz.module.courseId,
      startedAt,
      expiresAt,
      attemptNumber: submittedCount + 1,
      questionOrder: questionOrder as unknown as Prisma.InputJsonValue,
    },
  });

  return { attempt, questions: buildAttemptQuestionView(quiz, questionOrder) };
};

// ─── Learner: autosave one answer ────────────────────────────────────────────

export const saveAssessmentAnswer = async (
  attemptId: string,
  userId: string,
  questionId: string,
  optionId: string | null
) => {
  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: { quiz: { select: { kind: true } } },
  });
  if (!attempt || attempt.quiz.kind !== 'MODULE_ASSESSMENT') throw new AppError('Attempt not found', 404);
  if (attempt.userId !== userId) throw new AppError('Unauthorized', 403);
  if (attempt.submittedAt) throw new AppError('This assessment has already been submitted', 400);
  if (attempt.expiresAt && attempt.expiresAt.getTime() < Date.now()) {
    throw new AppError('Time is up for this assessment', 400);
  }

  const existing = Array.isArray(attempt.answers)
    ? (attempt.answers as unknown as { questionId: string; optionId: string }[])
    : [];
  const next = existing.filter((a) => a.questionId !== questionId);
  if (optionId) next.push({ questionId, optionId });

  await prisma.quizAttempt.update({
    where: { id: attemptId },
    data: { answers: next as unknown as Prisma.InputJsonValue },
  });
};

// ─── Shared grading core — used by the explicit submit endpoint AND by the ──
// ─── lazy auto-expire check below (an attempt whose timer ran out while the ──
// ─── tab was closed gets graded the next time the learner hits this API,────
// ─── rather than sitting abandoned forever as submittedAt: null) ────────────

type AttemptWithQuiz = Prisma.QuizAttemptGetPayload<{
  include: {
    quiz: {
      include: {
        questions: { include: { options: true } };
        module: { select: { id: true; courseId: true; order: true } };
      };
    };
  };
}>;

const finalizeAttempt = async (attempt: AttemptWithQuiz) => {
  if (!attempt.quiz.module) throw new AppError('Attempt not found', 404);
  const userId = attempt.userId;

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: attempt.quiz.module.courseId } },
  });
  if (!enrollment) throw new AppError('You are not enrolled in this course', 403);

  const answers = Array.isArray(attempt.answers)
    ? (attempt.answers as unknown as { questionId: string; optionId: string }[])
    : [];
  const answerMap = new Map(answers.map((a) => [a.questionId, a.optionId]));

  let correct = 0;
  const topicTally = new Map<string, { lessonId: string; correct: number; total: number }>();

  for (const q of attempt.quiz.questions) {
    const correctOption = q.options.find((o) => o.isCorrect);
    const isCorrect = !!correctOption && answerMap.get(q.id) === correctOption.id;
    if (isCorrect) correct++;

    if (q.topicLessonId) {
      const entry = topicTally.get(q.topicLessonId) ?? { lessonId: q.topicLessonId, correct: 0, total: 0 };
      entry.total++;
      if (isCorrect) entry.correct++;
      topicTally.set(q.topicLessonId, entry);
    }
  }

  const total = attempt.quiz.questions.length;
  const score = total > 0 ? Math.round((correct / total) * 100) : 0;
  const passed = score >= attempt.quiz.passMark;

  const lessonTitles = await prisma.lesson.findMany({
    where: { id: { in: [...topicTally.keys()] } },
    select: { id: true, title: true },
  });
  const titleMap = new Map(lessonTitles.map((l) => [l.id, l.title]));
  const topicScores = [...topicTally.values()].map((t) => ({
    lessonId: t.lessonId,
    lessonTitle: titleMap.get(t.lessonId) ?? '',
    correct: t.correct,
    total: t.total,
  }));

  const moduleId = attempt.quiz.module.id;
  const courseId = attempt.quiz.module.courseId;

  const result = await prisma.$transaction(async (tx) => {
    const updatedAttempt = await tx.quizAttempt.update({
      where: { id: attempt.id },
      data: {
        score,
        passed,
        submittedAt: new Date(),
        topicScores: topicScores as unknown as Prisma.InputJsonValue,
      },
      select: { id: true, score: true, passed: true, attemptNumber: true },
    });

    const existingProgress = await tx.moduleProgress.findUnique({
      where: { enrollmentId_moduleId: { enrollmentId: enrollment.id, moduleId } },
    });

    const bestScore = Math.max(existingProgress?.bestScore ?? 0, score);
    const assessmentPassedAt = existingProgress?.assessmentPassedAt ?? (passed ? new Date() : null);

    await tx.moduleProgress.upsert({
      where: { enrollmentId_moduleId: { enrollmentId: enrollment.id, moduleId } },
      create: { enrollmentId: enrollment.id, moduleId, attempts: 1, bestScore: score, assessmentPassedAt },
      update: { attempts: { increment: 1 }, bestScore, assessmentPassedAt },
    });

    // Passing an assessment is part of overall progress — recompute it in the
    // same transaction so progress can reach 100 only when everything is done.
    const updatedEnrollment = await recomputeEnrollmentProgress(tx, userId, courseId);

    return { ...updatedAttempt, courseProgress: updatedEnrollment.progress };
  });

  const modules = await getOrderedModulesWithAssessment(courseId);
  const moduleIndex = modules.findIndex((m) => m.id === moduleId);
  const nextModule = modules[moduleIndex + 1] ?? null;

  let nextModuleInfo: {
    id: string; title: string; firstLessonId: string | null; firstLessonTitle: string | null; lessonCount: number; minutes: number;
  } | null = null;
  if (passed && nextModule) {
    const [firstLesson, minutesAgg] = await Promise.all([
      prisma.lesson.findFirst({ where: { moduleId: nextModule.id }, orderBy: { order: 'asc' }, select: { id: true, title: true } }),
      prisma.lesson.aggregate({ where: { moduleId: nextModule.id }, _sum: { durationMinutes: true } }),
    ]);
    nextModuleInfo = {
      id: nextModule.id,
      title: nextModule.title,
      firstLessonId: firstLesson?.id ?? null,
      firstLessonTitle: firstLesson?.title ?? null,
      lessonCount: nextModule.lessons.length,
      minutes: minutesAgg._sum.durationMinutes ?? 0,
    };
  }

  // The certificate is issued once overall progress (lessons + assessments)
  // reaches 100 — issueCertificateIfEligible re-checks and is a no-op otherwise.
  if (passed && result.courseProgress >= 100) {
    const { issueCertificateIfEligible } = await import('./certificate.service');
    issueCertificateIfEligible(userId, courseId).catch((err) =>
      console.error('[submitAssessmentAttempt] certificate issuance failed:', err)
    );
  }

  return {
    score,
    passed,
    correct,
    total,
    passMark: attempt.quiz.passMark,
    topicScores,
    nextModule: nextModuleInfo,
    isLastModule: !nextModule,
    attemptNumber: result.attemptNumber,
  };
};

const ATTEMPT_WITH_QUIZ_INCLUDE = {
  quiz: {
    include: {
      questions: { include: { options: true }, orderBy: { order: 'asc' as const } },
      module: { select: { id: true, courseId: true, order: true } },
    },
  },
} satisfies Prisma.QuizAttemptInclude;

export const submitAssessmentAttempt = async (attemptId: string, userId: string) => {
  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: ATTEMPT_WITH_QUIZ_INCLUDE,
  });
  if (!attempt || attempt.quiz.kind !== 'MODULE_ASSESSMENT' || !attempt.quiz.module) {
    throw new AppError('Attempt not found', 404);
  }
  if (attempt.userId !== userId) throw new AppError('Unauthorized', 403);
  if (attempt.submittedAt) throw new AppError('This assessment has already been submitted', 400);

  return finalizeAttempt(attempt);
};

// ─── Lazy auto-expire — called on the two read/start learner entry points ───
// so an attempt whose timer ran out while the tab was closed gets graded
// (using whatever was autosaved) the next time this learner touches the
// assessment, rather than sitting abandoned forever as submittedAt: null.
// A scheduled sweep would catch it sooner, but this app has no job queue —
// "lazily on the next request" is the explicitly sanctioned fallback.

const autoExpireOpenAttempt = async (quizId: string, userId: string) => {
  const openAttempt = await prisma.quizAttempt.findFirst({
    where: { quizId, userId, submittedAt: null, expiresAt: { lt: new Date() } },
    include: ATTEMPT_WITH_QUIZ_INCLUDE,
  });
  if (!openAttempt || !openAttempt.quiz.module) return;

  await finalizeAttempt(openAttempt).catch((err) =>
    console.error('[autoExpireOpenAttempt] failed to auto-submit expired attempt:', err)
  );
};
