import { z } from 'zod';
import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { Prisma } from '../generated/prisma';
import { assertModuleUnlocked } from './moduleProgress.service';

// ─── Types ────────────────────────────────────────────────────────────────────

interface QuizData {
  title: string;
  passMark?: number;
  timeLimitMinutes?: number | null;
  isHidden?: boolean;
}

type QuestionTypeValue = 'MCQ' | 'SHORT_ANSWER' | 'TRUE_FALSE' | 'FILL_BLANK' | 'DRAG_DROP';

interface TrueFalseConfig {
  correct: boolean;
}

interface FillBlankConfig {
  template: string;
  blanks: { answers: string[] }[];
  caseSensitive: boolean;
  partialCredit: boolean;
}

interface DragDropConfig {
  zones: { id: string; label: string }[];
  items: { id: string; text: string; zoneId: string }[];
  partialCredit: boolean;
}

// SHORT_ANSWER: every acceptable answer (primary first). `expectedAnswer`
// on the Question row stays as the primary for backward compatibility —
// questions created before this existed have config: null and still grade
// against expectedAnswer alone.
interface ShortAnswerConfig {
  acceptedAnswers: string[];
  caseSensitive: boolean;
}

interface QuestionData {
  text: string;
  type: QuestionTypeValue;
  expectedAnswer?: string;
  options?: OptionData[];
  config?: TrueFalseConfig | FillBlankConfig | DragDropConfig | ShortAnswerConfig;
  // Module assessments only — which lesson in the module this question
  // covers, for the learner's "score by lesson" result. Ignored for
  // lesson quizzes.
  topicLessonId?: string | null;
}

interface OptionData {
  text: string;
  isCorrect?: boolean;
}

const fillBlankConfigSchema = z
  .object({
    template: z.string().trim().min(1, 'Sentence is required'),
    blanks: z.array(z.object({ answers: z.array(z.string()).default([]) })),
    caseSensitive: z.boolean().default(false),
    partialCredit: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    const blankTokenCount = (data.template.match(/\[blank\]/g) ?? []).length;
    if (blankTokenCount === 0) {
      ctx.addIssue({ code: 'custom', message: 'Add at least one [blank] to the sentence' });
      return;
    }
    if (data.blanks.length !== blankTokenCount) {
      ctx.addIssue({ code: 'custom', message: 'Blank count does not match the sentence' });
      return;
    }
    data.blanks.forEach((b, i) => {
      if (!b.answers.some((a) => a.trim())) {
        ctx.addIssue({ code: 'custom', message: `Blank ${i + 1} has no answer` });
      }
    });
  });

const shortAnswerConfigSchema = z.object({
  acceptedAnswers: z.array(z.string()).default([]),
  caseSensitive: z.boolean().default(false),
});

const dragDropConfigSchema = z
  .object({
    zones: z
      .array(z.object({ id: z.string().trim().min(1), label: z.string().trim().min(1, 'Every zone needs a name') }))
      .min(2, 'Add at least 2 drop zones')
      .max(4, 'Drag and drop questions allow at most 4 zones'),
    items: z
      .array(z.object({ id: z.string().trim().min(1), text: z.string().trim().min(1), zoneId: z.string().trim().min(1) }))
      .min(2, 'Add at least 2 items')
      .max(12, 'Drag and drop questions allow at most 12 items'),
    partialCredit: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    const zoneIds = new Set(data.zones.map((z) => z.id));
    data.items.forEach((item) => {
      if (!zoneIds.has(item.zoneId)) {
        ctx.addIssue({ code: 'custom', message: `Item '${item.text}' has no zone` });
      }
    });
  });

// Builds the `config` value to persist for a question of the given type.
// Returns Prisma.DbNull for types that don't use config (MCQ, or a
// SHORT_ANSWER sent without one), so switching a question's type away from
// one that used config clears it.
function buildQuestionConfig(
  type: QuestionTypeValue,
  config: unknown
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (type === 'SHORT_ANSWER') {
    if (config === undefined || config === null) return Prisma.DbNull;
    const parsed = shortAnswerConfigSchema.safeParse(config);
    if (!parsed.success) throw new AppError('Invalid short answer configuration', 400);
    // Trim, drop blanks, and drop duplicates (case-insensitively unless the
    // question is case sensitive) while keeping the first one as the primary.
    const seen = new Set<string>();
    const acceptedAnswers = parsed.data.acceptedAnswers
      .map((a) => a.trim())
      .filter((a) => {
        const key = parsed.data.caseSensitive ? a : a.toLowerCase();
        if (!a || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    if (acceptedAnswers.length === 0) throw new AppError('Add at least one correct answer', 400);
    return { acceptedAnswers, caseSensitive: parsed.data.caseSensitive };
  }
  if (type === 'TRUE_FALSE') {
    const correct = (config as { correct?: unknown } | undefined)?.correct;
    if (typeof correct !== 'boolean') {
      throw new AppError('Select True or False as the correct answer', 400);
    }
    return { correct };
  }
  if (type === 'FILL_BLANK') {
    const parsed = fillBlankConfigSchema.safeParse(config);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Invalid fill-in-the-blank configuration';
      throw new AppError(message, 400);
    }
    return {
      template: parsed.data.template,
      blanks: parsed.data.blanks.map((b) => ({
        answers: b.answers.map((a) => a.trim()).filter(Boolean),
      })),
      caseSensitive: parsed.data.caseSensitive,
      partialCredit: parsed.data.partialCredit,
    };
  }
  if (type === 'DRAG_DROP') {
    const parsed = dragDropConfigSchema.safeParse(config);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Invalid drag & drop configuration';
      throw new AppError(message, 400);
    }
    return {
      zones: parsed.data.zones,
      items: parsed.data.items,
      partialCredit: parsed.data.partialCredit,
    };
  }
  return Prisma.DbNull;
}

// The primary answer of a built SHORT_ANSWER config (its first entry), or
// undefined when the question has no config.
function primaryShortAnswer(config: Prisma.InputJsonValue | typeof Prisma.DbNull): string | undefined {
  if (config === Prisma.DbNull || typeof config !== 'object' || config === null || Array.isArray(config)) return undefined;
  const accepted = (config as { acceptedAnswers?: unknown }).acceptedAnswers;
  return Array.isArray(accepted) && typeof accepted[0] === 'string' ? accepted[0] : undefined;
}

// Small seeded PRNG (xorshift32) so a given learner always sees the same
// shuffled item order for a given question — deterministic per learner
// rather than re-randomized on every fetch, since the quiz is only fetched
// once (before the attempt exists) and re-fetched on a hard refresh.
function seededShuffle<T>(items: T[], seed: string): T[] {
  let state = 0;
  for (let i = 0; i < seed.length; i++) state = (state * 31 + seed.charCodeAt(i)) >>> 0;
  if (state === 0) state = 1;
  const next = () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// ─── Get quiz by lesson (ADMIN - full data with answers) ──────────────────────

export const getQuizByLesson = async (lessonId: string) => {
  const quiz = await prisma.quiz.findUnique({
    where: { lessonId },
    include: {
      questions: {
        include: {
          options: { orderBy: { order: 'asc' } },
        },
        orderBy: { order: 'asc' },
      },
    },
  });

  if (!quiz) throw new AppError('Quiz not found', 404);
  return quiz;
};

// ─── Get quiz for learner (strips correct answers) ────────────────────────────

export const getQuizForLearner = async (
  lessonId: string,
  userId: string
) => {
  // Get the quiz and its lesson's courseId
  // Hidden quizzes are treated as if they do not exist for learners.
  const quiz = await prisma.quiz.findUnique({
    where: { lessonId, isHidden: false },
    include: {
      lesson: { select: { courseId: true } },
      questions: {
        select: {
          id: true,
          text: true,
          type: true,
          order: true,
          config: true,
          // expectedAnswer is intentionally excluded
          options: {
            select: {
              id: true,
              text: true,
              order: true,
              // isCorrect is intentionally excluded
            },
            orderBy: { order: 'asc' },
          },
        },
        orderBy: { order: 'asc' },
      },
    },
  });

  if (!quiz || !quiz.lesson) throw new AppError('Quiz not found', 404);

  // Verify the learner is enrolled in this course
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId,
        courseId: quiz.lesson.courseId,
      },
    },
  });

  if (!enrollment) {
    throw new AppError(
      'You must be enrolled in this course to access this quiz',
      403
    );
  }

  // Server-side module lock: questions of a lesson in a module that is still
  // gated behind an unpassed assessment are not served (403 MODULE_GATED).
  await assertModuleUnlocked(userId, lessonId);

  // `config` is fetched above only so it can be redacted per type below —
  // every type is allowlisted explicitly, so a new config-bearing type
  // defaults to leaking nothing rather than everything.
  const questions = quiz.questions.map((q) => {
    if (q.type === 'FILL_BLANK') {
      const config = q.config as FillBlankConfig | null;
      return {
        ...q,
        config: config
          ? { template: config.template, blankCount: config.blanks.length, caseSensitive: config.caseSensitive }
          : null,
      };
    }
    if (q.type === 'DRAG_DROP') {
      const config = q.config as DragDropConfig | null;
      if (!config) return { ...q, config: null };
      const shuffledItems = seededShuffle(config.items, `${userId}:${q.id}`).map((it) => ({ id: it.id, text: it.text }));
      return {
        ...q,
        config: { zones: config.zones, items: shuffledItems, partialCredit: config.partialCredit },
      };
    }
    return { ...q, config: null };
  });

  // Return quiz without the lesson relation (not needed by client)
  const { lesson: _, ...quizData } = quiz;
  return { ...quizData, questions };
};

// ─── Create quiz ──────────────────────────────────────────────────────────────

export const createQuiz = async (lessonId: string, data: QuizData) => {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) throw new AppError('Lesson not found', 404);

  const existing = await prisma.quiz.findUnique({ where: { lessonId } });
  if (existing) throw new AppError('This lesson already has a quiz', 409);

  return prisma.quiz.create({
    data: {
      lessonId,
      title: data.title,
      passMark: data.passMark ?? 70,
      timeLimitMinutes: data.timeLimitMinutes ?? null,
    },
    include: {
      questions: true,
    },
  });
};

// ─── Update quiz settings ─────────────────────────────────────────────────────

export const updateQuiz = async (quizId: string, data: Partial<QuizData>) => {
  const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
  if (!quiz) throw new AppError('Quiz not found', 404);

  return prisma.quiz.update({
    where: { id: quizId },
    data: {
      ...(data.title && { title: data.title }),
      ...(data.passMark !== undefined && { passMark: data.passMark }),
      ...(data.timeLimitMinutes !== undefined && {
        timeLimitMinutes: data.timeLimitMinutes,
      }),
      ...(typeof data.isHidden === 'boolean' && { isHidden: data.isHidden }),
    },
  });
};

// ─── Delete quiz ──────────────────────────────────────────────────────────────

export const deleteQuiz = async (quizId: string) => {
  const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
  if (!quiz) throw new AppError('Quiz not found', 404);

  await prisma.quiz.delete({ where: { id: quizId } });
};

// ─── Add question ─────────────────────────────────────────────────────────────

export const addQuestion = async (quizId: string, data: QuestionData) => {
  const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
  if (!quiz) throw new AppError('Quiz not found', 404);

  const isAssessment = quiz.kind === 'MODULE_ASSESSMENT';
  if (isAssessment && data.type !== 'MCQ') {
    throw new AppError('Assessments support multiple choice only', 400);
  }
  if (isAssessment && data.topicLessonId) {
    const topicLesson = await prisma.lesson.findFirst({
      where: { id: data.topicLessonId, moduleId: quiz.moduleId! },
    });
    if (!topicLesson) throw new AppError('Invalid lesson for this module', 400);
  }

  const lastQuestion = await prisma.question.findFirst({
    where: { quizId },
    orderBy: { order: 'desc' },
    select: { order: true },
  });

  const order = lastQuestion ? lastQuestion.order + 1 : 1;

  const config = buildQuestionConfig(data.type, data.config);

  return prisma.question.create({
    data: {
      quizId,
      text: data.text,
      type: data.type,
      order,
      expectedAnswer: data.type === 'SHORT_ANSWER'
        ? primaryShortAnswer(config) ?? data.expectedAnswer
        : null,
      config,
      topicLessonId: isAssessment ? (data.topicLessonId ?? null) : null,
      options: data.type === 'MCQ' && data.options
        ? {
            create: data.options.map((opt, index) => ({
              text: opt.text,
              isCorrect: opt.isCorrect ?? false,
              order: index + 1,
            })),
          }
        : undefined,
    },
    include: {
      options: { orderBy: { order: 'asc' } },
    },
  });
};

// ─── Update question ──────────────────────────────────────────────────────────

export const updateQuestion = async (
  questionId: string,
  data: Partial<QuestionData>
) => {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: { quiz: { select: { kind: true, moduleId: true } } },
  });
  if (!question) throw new AppError('Question not found', 404);

  const nextType = (data.type ?? question.type) as QuestionTypeValue;
  const typeChanged = data.type !== undefined && data.type !== question.type;
  const isAssessment = question.quiz.kind === 'MODULE_ASSESSMENT';

  if (isAssessment && nextType !== 'MCQ') {
    throw new AppError('Assessments support multiple choice only', 400);
  }

  let topicLessonId: string | null | undefined;
  if (isAssessment && data.topicLessonId !== undefined) {
    if (data.topicLessonId) {
      const topicLesson = await prisma.lesson.findFirst({
        where: { id: data.topicLessonId, moduleId: question.quiz.moduleId! },
      });
      if (!topicLesson) throw new AppError('Invalid lesson for this module', 400);
    }
    topicLessonId = data.topicLessonId;
  }

  // Switching away from MCQ drops its now-irrelevant Option rows. Switching
  // type always resets the answer settings (fresh config), per the builder's
  // "resets the answer settings" behaviour.
  if (typeChanged && question.type === 'MCQ' && nextType !== 'MCQ') {
    await prisma.option.deleteMany({ where: { questionId } });
  }

  const config = buildQuestionConfig(nextType, data.config);

  return prisma.question.update({
    where: { id: questionId },
    data: {
      ...(data.text !== undefined && { text: data.text }),
      ...(data.type !== undefined && { type: data.type }),
      expectedAnswer: nextType === 'SHORT_ANSWER'
        ? primaryShortAnswer(config) ?? (data.expectedAnswer !== undefined ? data.expectedAnswer : question.expectedAnswer)
        : null,
      // A short-answer edit that sends no config (older client) keeps the
      // stored alternatives instead of wiping them.
      ...(nextType === 'SHORT_ANSWER' && data.config === undefined && !typeChanged ? {} : { config }),
      ...(topicLessonId !== undefined && { topicLessonId }),
    },
    include: {
      options: { orderBy: { order: 'asc' } },
    },
  });
};

// ─── Delete question ──────────────────────────────────────────────────────────

export const deleteQuestion = async (questionId: string) => {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
  });
  if (!question) throw new AppError('Question not found', 404);

  await prisma.question.delete({ where: { id: questionId } });
};

// ─── Add option to MCQ question ───────────────────────────────────────────────

export const addOption = async (questionId: string, data: OptionData) => {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
  });
  if (!question) throw new AppError('Question not found', 404);
  if (question.type !== 'MCQ') {
    throw new AppError('Options can only be added to MCQ questions', 400);
  }

  const lastOption = await prisma.option.findFirst({
    where: { questionId },
    orderBy: { order: 'desc' },
    select: { order: true },
  });

  const order = lastOption ? lastOption.order + 1 : 1;

  return prisma.option.create({
    data: {
      questionId,
      text: data.text,
      isCorrect: data.isCorrect ?? false,
      order,
    },
  });
};

// ─── Update option ────────────────────────────────────────────────────────────

export const updateOption = async (
  optionId: string,
  data: Partial<OptionData>
) => {
  const option = await prisma.option.findUnique({ where: { id: optionId } });
  if (!option) throw new AppError('Option not found', 404);

  return prisma.option.update({
    where: { id: optionId },
    data: {
      ...(data.text !== undefined && { text: data.text }),
      ...(data.isCorrect !== undefined && { isCorrect: data.isCorrect }),
    },
  });
};

// ─── Delete option ────────────────────────────────────────────────────────────

export const deleteOption = async (optionId: string) => {
  const option = await prisma.option.findUnique({ where: { id: optionId } });
  if (!option) throw new AppError('Option not found', 404);

  await prisma.option.delete({ where: { id: optionId } });
};

// ─── Move question up or down ─────────────────────────────────────────────────

export const moveQuestion = async (
  questionId: string,
  direction: 'up' | 'down'
) => {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    select: { id: true, order: true, quizId: true },
  });
  if (!question) throw new AppError('Question not found', 404);

  const targetOrder =
    direction === 'up' ? question.order - 1 : question.order + 1;

  const sibling = await prisma.question.findFirst({
    where: { quizId: question.quizId, order: targetOrder },
    select: { id: true, order: true },
  });

  if (!sibling) throw new AppError('Cannot move question in that direction', 400);

  // Swap orders
  await Promise.all([
    prisma.question.update({
      where: { id: question.id },
      data: { order: targetOrder },
    }),
    prisma.question.update({
      where: { id: sibling.id },
      data: { order: question.order },
    }),
  ]);
};

// ─── Reorder all questions of a quiz at once (drag and drop) ─────────────────
// The client sends the full list of the quiz's question ids in the new order.
// It must be exactly the quiz's current questions, so a stale list (a question
// added or deleted elsewhere) is rejected instead of silently reordering part
// of the quiz. All updates happen in one transaction.

export const reorderQuestions = async (quizId: string, questionIds: unknown) => {
  if (!Array.isArray(questionIds) || questionIds.some((id) => typeof id !== 'string')) {
    throw new AppError('questionIds must be a list of question ids', 400);
  }
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    select: { id: true, questions: { select: { id: true } } },
  });
  if (!quiz) throw new AppError('Quiz not found', 404);

  const current = new Set(quiz.questions.map((q) => q.id));
  const incoming = new Set(questionIds as string[]);
  if (incoming.size !== questionIds.length || incoming.size !== current.size || [...incoming].some((id) => !current.has(id))) {
    throw new AppError('The question list is out of date. Reload and try again.', 409);
  }

  await prisma.$transaction(
    (questionIds as string[]).map((id, index) =>
      prisma.question.update({ where: { id }, data: { order: index + 1 } })
    )
  );
};

// ─── Submit quiz attempt (server-side scoring) ────────────────────────────────

interface AnswerSubmission {
  questionId: string;
  selectedOptionId?: string;
  textAnswer?: string;
  boolAnswer?: boolean;
  blankAnswers?: (string | null)[];
  dragAnswers?: Record<string, string>;
}

// Fill-in-the-blank grading: trim and collapse whitespace always, and
// ignore case unless the question marks itself case-sensitive.
function normalizeBlankAnswer(value: unknown, caseSensitive: boolean): string {
  const trimmed = String(value ?? '').trim().replace(/\s+/g, ' ');
  return caseSensitive ? trimmed : trimmed.toLowerCase();
}

export const startQuizAttempt = async (
  quizId: string,
  userId: string,
  courseId: string
) => {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: {
      lesson: { select: { courseId: true } },
    },
  });

  if (!quiz || !quiz.lesson || quiz.isHidden) throw new AppError('Quiz not found', 404);

  // Verify the quiz actually belongs to the claimed course
  if (quiz.lesson.courseId !== courseId) {
    throw new AppError('Quiz does not belong to this course', 403);
  }

  // Verify the learner is actually enrolled in this course
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: { userId, courseId },
    },
  });

  if (!enrollment) {
    throw new AppError(
      'You must be enrolled in this course to attempt this quiz',
      403
    );
  }

  // Server-side gate: the lesson's module must not be locked behind a
  // previous, unpassed module assessment.
  await assertModuleUnlocked(userId, quiz.lessonId!);

  // Create attempt with startedAt timestamp for server-side timer
  return prisma.quizAttempt.create({
    data: {
      quizId,
      userId,
      courseId,
      startedAt: new Date(),
    },
  });
};

export const submitQuizAttempt = async (
  attemptId: string,
  userId: string,
  answers: AnswerSubmission[]
) => {
  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: {
      quiz: {
        include: {
          questions: {
            include: { options: { orderBy: { order: 'asc' } } },
            orderBy: { order: 'asc' },
          },
        },
      },
    },
  });

  if (!attempt) throw new AppError('Quiz attempt not found', 404);
  if (attempt.userId !== userId) throw new AppError('Unauthorized', 403);

  // Module assessments have their own submit endpoint. This one builds a
  // per-question review that includes the correct answers, so it must never
  // run for an assessment attempt (it would reveal the answer key).
  if (attempt.quiz.kind !== 'LESSON_QUIZ') {
    throw new AppError(
      'Module assessments must be submitted through the assessment endpoint',
      400
    );
  }

  if (attempt.submittedAt) throw new AppError('Quiz already submitted', 400);

  // Server-side timer enforcement
  if (attempt.quiz.timeLimitMinutes) {
    const elapsed =
      (Date.now() - attempt.startedAt.getTime()) / 1000 / 60;
    const buffer = 1; // 1 minute grace buffer
    if (elapsed > attempt.quiz.timeLimitMinutes + buffer) {
      throw new AppError('Quiz time limit exceeded', 400);
    }
  }

  // Score the attempt, and build a per-question review for the results
  // screen. This is safe to return here (unlike getLatestAttempt/
  // getMyAttempts, which deliberately never expose `answers` or
  // correctness) because it's handed back only once, in the same response
  // as the learner's own just-completed submission — not re-fetchable
  // later from a GET endpoint.
  let correct = 0;
  let earnedPoints = 0;
  let totalPoints = 0;
  const total = attempt.quiz.questions.length;
  const review: {
    questionId: string;
    order: number;
    text: string;
    type: 'MCQ' | 'SHORT_ANSWER' | 'TRUE_FALSE' | 'FILL_BLANK' | 'DRAG_DROP';
    isCorrect: boolean;
    isPartial: boolean;
    yourAnswer: string;
    correctAnswer?: string;
  }[] = [];

  for (const question of attempt.quiz.questions) {
    const answer = answers.find((a) => a.questionId === question.id);
    let isCorrect = false;
    let creditFraction = 0; // 0..1 share of this question's points earned
    let yourAnswer = 'No answer';
    let correctAnswer: string | undefined;

    if (question.type === 'MCQ') {
      const correctOption = question.options.find((o) => o.isCorrect);
      correctAnswer = correctOption?.text;
      if (answer?.selectedOptionId) {
        const selected = question.options.find((o) => o.id === answer.selectedOptionId);
        yourAnswer = selected?.text ?? 'No answer';
        if (correctOption && answer.selectedOptionId === correctOption.id) isCorrect = true;
      }
    } else if (question.type === 'SHORT_ANSWER') {
      const config = question.config as ShortAnswerConfig | null;
      correctAnswer = question.expectedAnswer ?? undefined;
      // Primary answer plus any alternatives. Legacy questions (config null)
      // grade against expectedAnswer alone, case-insensitively as before.
      const accepted = [question.expectedAnswer, ...(config?.acceptedAnswers ?? [])]
        .filter((a): a is string => typeof a === 'string' && a.trim() !== '');
      const caseSensitive = config?.caseSensitive ?? false;
      if (answer?.textAnswer) {
        yourAnswer = answer.textAnswer;
        const given = answer.textAnswer.trim();
        isCorrect = accepted.some((a) =>
          caseSensitive ? a.trim() === given : a.trim().toLowerCase() === given.toLowerCase()
        );
      }
    } else if (question.type === 'TRUE_FALSE') {
      const config = question.config as { correct?: boolean } | null;
      correctAnswer = config?.correct === true ? 'True' : 'False';
      if (answer?.boolAnswer !== undefined) {
        yourAnswer = answer.boolAnswer ? 'True' : 'False';
        if (config?.correct === answer.boolAnswer) isCorrect = true;
      }
    } else if (question.type === 'FILL_BLANK') {
      const config = question.config as FillBlankConfig | null;
      const blanks = config?.blanks ?? [];
      const submitted = Array.isArray(answer?.blankAnswers) ? answer.blankAnswers : [];

      correctAnswer = blanks.map((b, i) => `${i + 1}. ${b.answers[0] ?? ''}`).join('   ');

      const anyFilled = submitted.some((v) => typeof v === 'string' && v.trim());
      yourAnswer = anyFilled
        ? blanks.map((_, i) => `${i + 1}. ${(submitted[i] && String(submitted[i]).trim()) || '—'}`).join('   ')
        : 'No answer';

      const hits = blanks.filter((b, i) =>
        b.answers.some((a) => normalizeBlankAnswer(a, config?.caseSensitive ?? false) === normalizeBlankAnswer(submitted[i], config?.caseSensitive ?? false))
      ).length;

      creditFraction = blanks.length === 0 ? 0 : config?.partialCredit ? hits / blanks.length : (hits === blanks.length ? 1 : 0);
      isCorrect = creditFraction === 1;
    } else if (question.type === 'DRAG_DROP') {
      const config = question.config as DragDropConfig | null;
      const items = config?.items ?? [];
      const zones = config?.zones ?? [];
      const placement = answer?.dragAnswers ?? {};

      const hits = items.filter((it) => placement[it.id] === it.zoneId).length;
      creditFraction = items.length === 0 ? 0 : config?.partialCredit ? hits / items.length : (hits === items.length ? 1 : 0);
      isCorrect = creditFraction === 1;

      const anyPlaced = Object.keys(placement).length > 0;
      yourAnswer = anyPlaced ? `${hits} of ${items.length} cards in the right group` : 'No answer';
      correctAnswer = zones
        .map((zone) => `${zone.label}: ${items.filter((it) => it.zoneId === zone.id).map((it) => it.text).join(', ')}`)
        .join(' · ');
    }

    if (question.type !== 'FILL_BLANK' && question.type !== 'DRAG_DROP') creditFraction = isCorrect ? 1 : 0;
    if (isCorrect) correct++;

    const questionPoints = question.points ?? 1;
    totalPoints += questionPoints;
    earnedPoints += questionPoints * creditFraction;

    review.push({
      questionId: question.id,
      order: question.order,
      text: question.text,
      type: question.type,
      isCorrect,
      isPartial: creditFraction > 0 && creditFraction < 1,
      yourAnswer,
      ...(isCorrect ? {} : { correctAnswer }),
    });
  }

  const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  const passed = score >= attempt.quiz.passMark;

  // Sequential, not parallel: the count below must run AFTER the update
  // commits so it includes the attempt just being submitted.
  const updated = await prisma.quizAttempt.update({
    where: { id: attemptId },
    data: {
      score,
      passed,
      submittedAt: new Date(),
      answers: answers as unknown as Prisma.InputJsonValue,
    },
    select: {
      id: true,
      quizId: true,
      courseId: true,
      score: true,
      passed: true,
      startedAt: true,
      submittedAt: true,
      // raw answers intentionally excluded from the response — the
      // `review` array below already carries everything the results
      // screen needs, in resolved (readable) form.
    },
  });

  const attemptNumber = await prisma.quizAttempt.count({
    where: { quizId: attempt.quizId, userId, submittedAt: { not: null } },
  });

  return { ...updated, review, correctCount: correct, totalQuestions: total, attemptNumber };
};

// ─── Get latest attempt for a learner ────────────────────────────────────────

export const getLatestAttempt = async (
  quizId: string,
  userId: string
) => {
  return prisma.quizAttempt.findFirst({
    where: { quizId, userId },
    orderBy: { startedAt: 'desc' },
    select: {
      id: true,
      userId: true,
      quizId: true,
      courseId: true,
      score: true,
      passed: true,
      startedAt: true,
      submittedAt: true,
      // answers intentionally excluded - never read by frontend
    },
  });
};

// ─── Get all attempts for a learner ──────────────────────────────────────────

export const getMyAttempts = async (userId: string, courseId: string) => {
  return prisma.quizAttempt.findMany({
    where: { userId, courseId },
    orderBy: { startedAt: 'desc' },
    take: 50,
    select: {
      id: true,
      userId: true,
      quizId: true,
      courseId: true,
      score: true,
      passed: true,
      startedAt: true,
      submittedAt: true,
      // answers intentionally excluded - never read by frontend
      quiz: {
        select: {
          id: true,
          title: true,
          passMark: true,
          lesson: { select: { title: true } },
        },
      },
    },
  });
};
