import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';

// ─── Shared module-gating logic ────────────────────────────────────────────────
// A module (after the first) is gated until the PREVIOUS module's assessment
// (if it has one) has been passed or waived. This file is the single source
// of truth for that computation so progress.service (learner course/lesson
// gating) and assessment.service (assessment access/attempts) can't drift.

export type AssessmentState = 'locked' | 'unlocked' | 'passed' | 'failed';

interface ModuleAssessmentSummary {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  _count: { questions: number };
}

export interface ModuleForGating {
  id: string;
  order: number;
  lessons: { id: string }[];
  assessment: ModuleAssessmentSummary | null;
}

interface ModuleProgressRow {
  moduleId: string;
  lessonsDoneAt: Date | null;
  assessmentPassedAt: Date | null;
  waivedAt: Date | null;
  bestScore: number | null;
  attempts: number;
}

export interface ModuleGateState {
  moduleId: string;
  gated: boolean;
  assessment: {
    id: string;
    state: AssessmentState;
    bestScore: number | null;
    attempts: number;
    questionCount: number;
    passMark: number;
    timeLimitMinutes: number | null;
  } | null;
}

// ─── Ordered modules + assessment summary + lesson ids for a course ──────────

export const getOrderedModulesWithAssessment = (courseId: string) =>
  prisma.module.findMany({
    where: { courseId },
    orderBy: { order: 'asc' },
    include: {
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
  });

// ─── This learner's ModuleProgress rows, keyed by moduleId ───────────────────

export const getModuleProgressMap = async (enrollmentId: string) => {
  const rows = await prisma.moduleProgress.findMany({ where: { enrollmentId } });
  return new Map<string, ModuleProgressRow>(rows.map((r) => [r.moduleId, r]));
};

// ─── Compute gate + assessment state for every module in order ───────────────

export const computeModuleStates = (
  modules: ModuleForGating[],
  progressMap: Map<string, ModuleProgressRow>
): ModuleGateState[] => {
  return modules.map((mod, index) => {
    const progress = progressMap.get(mod.id);
    const prevModule = index > 0 ? modules[index - 1] : null;
    const prevProgress = prevModule ? progressMap.get(prevModule.id) : null;

    const gated = !!(
      prevModule &&
      prevModule.assessment &&
      !prevProgress?.assessmentPassedAt &&
      !prevProgress?.waivedAt
    );

    let assessment: ModuleGateState['assessment'] = null;
    if (mod.assessment) {
      let state: AssessmentState;
      if (progress?.assessmentPassedAt) state = 'passed';
      else if (!progress?.lessonsDoneAt) state = 'locked';
      else if ((progress?.attempts ?? 0) > 0) state = 'failed';
      else state = 'unlocked';

      assessment = {
        id: mod.assessment.id,
        state,
        bestScore: progress?.bestScore ?? null,
        attempts: progress?.attempts ?? 0,
        questionCount: mod.assessment._count.questions,
        passMark: mod.assessment.passMark,
        timeLimitMinutes: mod.assessment.timeLimitMinutes,
      };
    }

    return { moduleId: mod.id, gated, assessment };
  });
};

// ─── Server-side gate enforcement — the UI lock alone isn't enough ───────────
// Throws 403 { code: 'MODULE_GATED', moduleId } when the lesson's module is
// gated behind an unpassed previous-module assessment.

export const assertModuleUnlocked = async (userId: string, lessonId: string) => {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, courseId: true, moduleId: true },
  });
  if (!lesson) throw new AppError('Lesson not found', 404);

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: lesson.courseId } },
  });
  if (!enrollment) throw new AppError('You are not enrolled in this course', 403);

  const modules = await getOrderedModulesWithAssessment(lesson.courseId);
  const progressMap = await getModuleProgressMap(enrollment.id);
  const states = computeModuleStates(modules, progressMap);
  const state = states.find((s) => s.moduleId === lesson.moduleId);

  if (state?.gated) {
    throw new AppError(
      "This module is locked until you pass the previous module's assessment",
      403,
      { code: 'MODULE_GATED', details: { moduleId: lesson.moduleId } }
    );
  }
};

// ─── Recompute "all lessons done" after a lesson completes ───────────────────
// Unlocks the module's assessment (lessonsDoneAt) the moment every lesson in
// it is complete. Returns assessmentUnlocked: true only on the transition
// (so the caller can show a one-time toast), not on every subsequent call.

export const recomputeLessonsDoneAt = async (
  userId: string,
  lessonId: string
): Promise<{ assessmentUnlocked: boolean }> => {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { courseId: true, moduleId: true },
  });
  if (!lesson) return { assessmentUnlocked: false };

  const mod = await prisma.module.findUnique({
    where: { id: lesson.moduleId },
    select: { id: true, assessment: { select: { id: true } }, lessons: { select: { id: true } } },
  });
  if (!mod || !mod.assessment) return { assessmentUnlocked: false };

  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: lesson.courseId } },
  });
  if (!enrollment) return { assessmentUnlocked: false };

  const existing = await prisma.moduleProgress.findUnique({
    where: { enrollmentId_moduleId: { enrollmentId: enrollment.id, moduleId: mod.id } },
  });
  if (existing?.lessonsDoneAt) return { assessmentUnlocked: false };

  const lessonIds = mod.lessons.map((l) => l.id);
  const completedCount = await prisma.lessonProgress.count({
    where: { userId, lessonId: { in: lessonIds }, completed: true },
  });
  if (completedCount < lessonIds.length) return { assessmentUnlocked: false };

  await prisma.moduleProgress.upsert({
    where: { enrollmentId_moduleId: { enrollmentId: enrollment.id, moduleId: mod.id } },
    create: { enrollmentId: enrollment.id, moduleId: mod.id, lessonsDoneAt: new Date() },
    update: { lessonsDoneAt: new Date() },
  });

  return { assessmentUnlocked: true };
};

// ─── Grandfather learners already past this module when an admin adds an ────
// ─── assessment to it after the course has been live ─────────────────────────
// Anyone with progress recorded against the NEXT module's first lesson
// already moved on before the gate existed — waive it for them so they keep
// access. Learners who haven't reached it yet are gated as normal.

export const waiveModuleForLearnersAhead = async (moduleId: string) => {
  const mod = await prisma.module.findUnique({
    where: { id: moduleId },
    select: { id: true, courseId: true, order: true },
  });
  if (!mod) return;

  const nextModule = await prisma.module.findFirst({
    where: { courseId: mod.courseId, order: { gt: mod.order } },
    orderBy: { order: 'asc' },
    select: {
      id: true,
      lessons: { select: { id: true }, orderBy: { order: 'asc' }, take: 1 },
    },
  });
  const firstLessonOfNext = nextModule?.lessons[0];
  if (!firstLessonOfNext) return; // last module, or next module has no lessons yet

  const started = await prisma.lessonProgress.findMany({
    where: { lessonId: firstLessonOfNext.id },
    select: { userId: true },
  });
  if (started.length === 0) return;

  const enrollments = await prisma.enrollment.findMany({
    where: { courseId: mod.courseId, userId: { in: started.map((s) => s.userId) } },
    select: { id: true },
  });
  if (enrollments.length === 0) return;

  await prisma.$transaction(
    enrollments.map((e) =>
      prisma.moduleProgress.upsert({
        where: { enrollmentId_moduleId: { enrollmentId: e.id, moduleId: mod.id } },
        create: { enrollmentId: e.id, moduleId: mod.id, waivedAt: new Date() },
        update: { waivedAt: new Date() },
      })
    )
  );
};
