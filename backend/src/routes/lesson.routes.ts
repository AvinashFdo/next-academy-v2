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
  serveInteractive,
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

// No `authenticate` middleware here — this is loaded as an <iframe src>,
// which can't send an Authorization header, so serveInteractive verifies
// the token itself (from the header or a query param) and checks
// enrollment/role manually.
router.get('/:lessonId/interactive/serve', serveInteractive);

export default router;
