import { Router } from 'express';
import {
  getCourseLearningData,
  markLessonComplete,
  trackLessonView,
} from '../controllers/progress.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

router.get(
  '/course/:courseId',
  authenticate,
  authorizeRoles('LEARNER'),
  getCourseLearningData
);

router.patch(
  '/lesson/:lessonId/complete',
  authenticate,
  authorizeRoles('LEARNER'),
  markLessonComplete
);

router.patch(
  '/lesson/:lessonId/view',
  authenticate,
  authorizeRoles('LEARNER'),
  trackLessonView
);

export default router;
