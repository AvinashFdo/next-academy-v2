import { Router } from 'express';
import {
  getAllEnrollments,
  adminEnrollLearner,
  removeEnrollment,
  enrollInCourse,
  getMyEnrollments,
  checkEnrollment,
  getDashboardStats,
} from '../controllers/enrollment.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// Admin routes
router.get(
  '/admin',
  authenticate,
  authorizeRoles('ADMIN'),
  getAllEnrollments
);
router.post(
  '/admin',
  authenticate,
  authorizeRoles('ADMIN'),
  adminEnrollLearner
);
router.delete(
  '/admin/:id',
  authenticate,
  authorizeRoles('ADMIN'),
  removeEnrollment
);

// Learner routes
router.post('/', authenticate, authorizeRoles('LEARNER'), enrollInCourse);
router.get('/me', authenticate, authorizeRoles('LEARNER'), getMyEnrollments);
router.get('/me/stats', authenticate, authorizeRoles('LEARNER'), getDashboardStats);
router.get(
  '/check/:courseId',
  authenticate,
  authorizeRoles('LEARNER'),
  checkEnrollment
);

export default router;
