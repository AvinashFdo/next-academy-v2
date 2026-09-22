import { Router } from 'express';
import {
  getLessons,
  getLesson,
  addLesson,
  editLesson,
  deleteLesson,
  reorderLessons,
  uploadInteractive,
  deleteInteractive,
} from '../controllers/lesson.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { upload } from '../middlewares/upload.middleware';

const router = Router();

// All lesson routes require admin auth
router.get('/course/:courseId', authenticate, authorizeRoles('ADMIN'), getLessons);
router.get('/:lessonId', authenticate, authorizeRoles('ADMIN'), getLesson);

router.post('/course/:courseId', authenticate, authorizeRoles('ADMIN'), addLesson);
router.put('/:lessonId', authenticate, authorizeRoles('ADMIN'), editLesson);
router.delete('/:lessonId', authenticate, authorizeRoles('ADMIN'), deleteLesson);

router.patch('/course/:courseId/reorder', authenticate, authorizeRoles('ADMIN'), reorderLessons);

router.post(
  '/:lessonId/interactive',
  authenticate,
  authorizeRoles('ADMIN'),
  upload.single('interactive'),
  uploadInteractive
);

router.delete(
  '/:lessonId/interactive',
  authenticate,
  authorizeRoles('ADMIN'),
  deleteInteractive
);

export default router;
