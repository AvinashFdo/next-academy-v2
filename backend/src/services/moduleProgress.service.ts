import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import type { Prisma } from '../generated/prisma';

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

// ─── Overall course progress (lessons + module assessments) ──────────────────
// Every lesson AND every visible module assessment is one "item". A module's
// assessment counts as done once passed or waived (grandfathered learners).
// So 4 lessons + 1 assessment = 5 items: all lessons done but the assessment
// outstanding is 80%, never 100%. enrollment.progress is only 100 when every
// requirement is met — the certificate and "completed" state both key off it.
// Accepts a transaction client so callers can keep it atomic with the write
// that triggered it (lesson completion / assessment submission).

export const recomputeEnrollmentProgress = async (
  db: Prisma.TransactionClient,
  userId: string,
  courseId: string
) => {
  const enrollment = await db.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });
  if (!enrollment) throw new AppError('You are not enrolled in this course', 403);

  const [totalLessons, completedLessons, modules, moduleProgress] = await Promise.all([
    db.lesson.count({ where: { courseId } }),
    db.lessonProgress.count({ where: { userId, courseId, completed: true } }),
    db.module.findMany({
      where: { courseId, assessment: { is: { isHidden: false } } },
      select: { id: true },
    }),
    db.moduleProgress.findMany({ where: { enrollmentId: enrollment.id } }),
  ]);

  const assessmentIds = new Set(modules.map((m) => m.id));
  const assessmentsDone = moduleProgress.filter(
    (p) => assessmentIds.has(p.moduleId) && (p.assessmentPassedAt || p.waivedAt)
  ).length;

  const totalItems = totalLessons + assessmentIds.size;
  const doneItems = completedLessons + assessmentsDone;

  // Rounding must never round an unfinished course UP to 100.
  const progress =
    totalItems === 0
      ? 0
      : doneItems >= totalItems
        ? 100
        : Math.min(99, Math.round((doneItems / totalItems) * 100));

  return db.enrollment.update({
    where: { id: enrollment.id },
    data: {
      progress,
      ...(progress >= 100 && !enrollment.completedAt ? { completedAt: new Date() } : {}),
    },
  });
};

// ─── After an enrolment is created: rebuild what removal deleted ─────────────
// Removing an enrolment deletes its module progress but keeps lesson progress.
// When the learner is enrolled again, rebuild each assessed module's "all
// lessons done" marker from the kept lesson progress, so an assessment whose
// lessons are all complete is unlocked straight away, then recalculate overall
// progress. Assessment passes are NOT restored: they must be retaken. Runs in
// the caller's transaction, so it is atomic with creating the enrolment.

export const restoreEnrollmentProgress = async (
  db: Prisma.TransactionClient,
  enrollmentId: string,
  userId: string,
  courseId: string
) => {
  const [modules, completed] = await Promise.all([
    db.module.findMany({
      where: { courseId, assessment: { isNot: null } },
      select: { id: true, lessons: { select: { id: true } } },
    }),
    db.lessonProgress.findMany({ where: { userId, courseId, completed: true }, select: { lessonId: true } }),
  ]);
  const done = new Set(completed.map((l) => l.lessonId));

  for (const mod of modules) {
    if (mod.lessons.length === 0 || !mod.lessons.every((l) => done.has(l.id))) continue;
    await db.moduleProgress.upsert({
      where: { enrollmentId_moduleId: { enrollmentId, moduleId: mod.id } },
      create: { enrollmentId, moduleId: mod.id, lessonsDoneAt: new Date() },
      update: { lessonsDoneAt: new Date() },
    });
  }

  return recomputeEnrollmentProgress(db, userId, courseId);
};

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
