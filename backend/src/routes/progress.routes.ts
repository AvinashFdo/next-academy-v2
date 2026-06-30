import { Router } from 'express';
import {
  getCourseLearningData,
  markLessonComplete,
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

export default router;
