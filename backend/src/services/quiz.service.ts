import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { Prisma } from '../generated/prisma';

// ─── Types ────────────────────────────────────────────────────────────────────

interface QuizData {
  title: string;
  passMark?: number;
  timeLimitMinutes?: number | null;
}

type QuestionTypeValue = 'MCQ' | 'SHORT_ANSWER' | 'TRUE_FALSE';

interface TrueFalseConfig {
  correct: boolean;
}

interface QuestionData {
  text: string;
  type: QuestionTypeValue;
  expectedAnswer?: string;
  options?: OptionData[];
  config?: TrueFalseConfig;
}

interface OptionData {
  text: string;
  isCorrect?: boolean;
}

// Builds the `config` value to persist for a question of the given type.
// Returns Prisma.DbNull for types that don't use config (MCQ/SHORT_ANSWER),
// so switching a question's type away from one that used config clears it.
function buildQuestionConfig(
  type: QuestionTypeValue,
  config: unknown
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (type === 'TRUE_FALSE') {
    const correct = (config as { correct?: unknown } | undefined)?.correct;
    if (typeof correct !== 'boolean') {
      throw new AppError('Select True or False as the correct answer', 400);
    }
    return { correct };
  }
  return Prisma.DbNull;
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
  const quiz = await prisma.quiz.findUnique({
    where: { lessonId },
    include: {
      lesson: { select: { courseId: true } },
      questions: {
        select: {
          id: true,
          text: true,
          type: true,
          order: true,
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

  if (!quiz) throw new AppError('Quiz not found', 404);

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

  // Return quiz without the lesson relation (not needed by client)
  const { lesson: _, ...quizData } = quiz;
  return quizData;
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

  const lastQuestion = await prisma.question.findFirst({
    where: { quizId },
    orderBy: { order: 'desc' },
    select: { order: true },
  });

  const order = lastQuestion ? lastQuestion.order + 1 : 1;

  const config = data.type === 'TRUE_FALSE' ? buildQuestionConfig(data.type, data.config) : undefined;

  return prisma.question.create({
    data: {
      quizId,
      text: data.text,
      type: data.type,
      order,
      expectedAnswer: data.type === 'SHORT_ANSWER'
        ? data.expectedAnswer
        : null,
      ...(config !== undefined && { config }),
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
  });
  if (!question) throw new AppError('Question not found', 404);

  const nextType = (data.type ?? question.type) as QuestionTypeValue;
  const typeChanged = data.type !== undefined && data.type !== question.type;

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
        ? (data.expectedAnswer !== undefined ? data.expectedAnswer : question.expectedAnswer)
        : null,
      config,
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

// ─── Submit quiz attempt (server-side scoring) ────────────────────────────────

interface AnswerSubmission {
  questionId: string;
  selectedOptionId?: string;
  textAnswer?: string;
  boolAnswer?: boolean;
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

  if (!quiz) throw new AppError('Quiz not found', 404);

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
    type: 'MCQ' | 'SHORT_ANSWER' | 'TRUE_FALSE';
    isCorrect: boolean;
    yourAnswer: string;
    correctAnswer?: string;
  }[] = [];

  for (const question of attempt.quiz.questions) {
    const answer = answers.find((a) => a.questionId === question.id);
    let isCorrect = false;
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
      correctAnswer = question.expectedAnswer ?? undefined;
      if (answer?.textAnswer) {
        yourAnswer = answer.textAnswer;
        if (
          question.expectedAnswer &&
          answer.textAnswer.trim().toLowerCase() === question.expectedAnswer.trim().toLowerCase()
        ) {
          isCorrect = true;
        }
      }
    } else if (question.type === 'TRUE_FALSE') {
      const config = question.config as { correct?: boolean } | null;
      correctAnswer = config?.correct === true ? 'True' : 'False';
      if (answer?.boolAnswer !== undefined) {
        yourAnswer = answer.boolAnswer ? 'True' : 'False';
        if (config?.correct === answer.boolAnswer) isCorrect = true;
      }
    }

    if (isCorrect) correct++;

    const questionPoints = question.points ?? 1;
    totalPoints += questionPoints;
    if (isCorrect) earnedPoints += questionPoints;

    review.push({
      questionId: question.id,
      order: question.order,
      text: question.text,
      type: question.type,
      isCorrect,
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
