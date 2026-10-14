import { Router } from 'express';
import {
  getQuizByLesson,
  createQuiz,
  updateQuiz,
  deleteQuiz,
  addQuestion,
  updateQuestion,
  deleteQuestion,
  addOption,
  updateOption,
  deleteOption,
  moveQuestion,
  reorderQuestions,
  getQuizForLearner,
  startAttempt,
  submitAttempt,
  getLatestAttempt,
  getMyAttempts,
} from '../controllers/quiz.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// ─── Admin routes — all require ADMIN role ────────────────────────────────────
router.get(
  '/lesson/:lessonId/admin',
  authenticate,
  authorizeRoles('ADMIN'),
  getQuizByLesson
);

router.post(
  '/lesson/:lessonId',
  authenticate,
  authorizeRoles('ADMIN'),
  createQuiz
);

router.put(
  '/:quizId',
  authenticate,
  authorizeRoles('ADMIN'),
  updateQuiz
);

router.delete(
  '/:quizId',
  authenticate,
  authorizeRoles('ADMIN'),
  deleteQuiz
);

router.post(
  '/:quizId/questions',
  authenticate,
  authorizeRoles('ADMIN'),
  addQuestion
);

router.put(
  '/questions/:questionId',
  authenticate,
  authorizeRoles('ADMIN'),
  updateQuestion
);

router.delete(
  '/questions/:questionId',
  authenticate,
  authorizeRoles('ADMIN'),
  deleteQuestion
);

router.post(
  '/questions/:questionId/options',
  authenticate,
  authorizeRoles('ADMIN'),
  addOption
);

router.put(
  '/options/:optionId',
  authenticate,
  authorizeRoles('ADMIN'),
  updateOption
);

router.delete(
  '/options/:optionId',
  authenticate,
  authorizeRoles('ADMIN'),
  deleteOption
);

router.patch(
  '/:quizId/questions/reorder',
  authenticate,
  authorizeRoles('ADMIN'),
  reorderQuestions
);

router.patch(
  '/questions/:questionId/move',
  authenticate,
  authorizeRoles('ADMIN'),
  moveQuestion
);

// ─── Learner routes — require authentication ──────────────────────────────────
router.get(
  '/lesson/:lessonId/learner',
  authenticate,
  authorizeRoles('LEARNER'),
  getQuizForLearner
);

router.post(
  '/:quizId/start',
  authenticate,
  authorizeRoles('LEARNER'),
  startAttempt
);

router.post(
  '/attempts/:attemptId/submit',
  authenticate,
  authorizeRoles('LEARNER'),
  submitAttempt
);

router.get(
  '/:quizId/attempts/latest',
  authenticate,
  authorizeRoles('LEARNER'),
  getLatestAttempt
);

router.get(
  '/course/:courseId/attempts',
  authenticate,
  authorizeRoles('LEARNER'),
  getMyAttempts
);

export default router;
