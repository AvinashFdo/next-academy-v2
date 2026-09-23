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
  generateInteractiveToken,
} from '../controllers/lesson.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { uploadInteractiveFile } from '../middlewares/upload.middleware';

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
  uploadInteractiveFile.single('interactive'),
  uploadInteractive
);

router.delete(
  '/:lessonId/interactive',
  authenticate,
  authorizeRoles('ADMIN'),
  deleteInteractive
);

// Mints a short-lived, single-use serve token after verifying enrollment.
// Requires normal authentication (the frontend calls this via axios,
// which can send an Authorization header, unlike an <iframe src>).
router.post(
  '/:lessonId/interactive/token',
  authenticate,
  generateInteractiveToken
);

// No `authenticate` middleware here — this is loaded as an <iframe src>,
// which can't send an Authorization header. It only accepts the short-lived
// single-use serve token minted above (never the learner's real JWT), so
// there is no long-lived credential to steal from this URL.
router.get('/:lessonId/interactive/serve', serveInteractive);

export default router;
