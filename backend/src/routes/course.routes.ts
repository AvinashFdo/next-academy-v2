import { Router } from 'express';
import {
  getPublishedCourses,
  getCourseBySlug,
  getCategories,
  getAllCoursesAdmin,
  getCourseByIdAdmin,
  getCoursePreview,
  createCourse,
  updateCourse,
  deleteCourse,
  updateCourseStatus,
  toggleFeatured,
  getAdminStats,
} from '../controllers/course.controller';
import { addModule, reorderCurriculum } from '../controllers/module.controller';
import { getCourseReviews, getCourseReviewBreakdown, createReview, getMyReview } from '../controllers/review.controller';
import { reviewWriteRateLimiter } from '../middlewares/rateLimiter.middleware';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { uploadThumbnail } from '../middlewares/upload.middleware';

const router = Router();

// ─── Public routes ────────────────────────────────────────────────────────────
router.get('/', getPublishedCourses);
router.get('/categories', getCategories);
router.get('/slug/:slug', getCourseBySlug);
router.get('/:courseId/reviews', getCourseReviews);
router.get('/:courseId/reviews/breakdown', getCourseReviewBreakdown);
router.get('/:courseId/reviews/mine', authenticate, authorizeRoles('LEARNER'), getMyReview);
router.post('/:courseId/reviews', authenticate, authorizeRoles('LEARNER'), reviewWriteRateLimiter, createReview);

// ─── Admin routes ─────────────────────────────────────────────────────────────
router.get('/admin', authenticate, authorizeRoles('ADMIN'), getAllCoursesAdmin);
router.get('/admin/stats', authenticate, authorizeRoles('ADMIN'), getAdminStats);
router.get('/admin/:id', authenticate, authorizeRoles('ADMIN'), getCourseByIdAdmin);
router.get('/:id/preview', authenticate, authorizeRoles('ADMIN'), getCoursePreview);

router.post('/', authenticate, authorizeRoles('ADMIN'), uploadThumbnail.single('thumbnail'), createCourse);
router.put('/:id', authenticate, authorizeRoles('ADMIN'), uploadThumbnail.single('thumbnail'), updateCourse);
router.patch('/:id/status', authenticate, authorizeRoles('ADMIN'), updateCourseStatus);
router.patch('/:id/featured', authenticate, authorizeRoles('ADMIN'), toggleFeatured);
router.delete('/:id', authenticate, authorizeRoles('ADMIN'), deleteCourse);

router.post('/:courseId/modules', authenticate, authorizeRoles('ADMIN'), addModule);
router.patch('/:courseId/curriculum/reorder', authenticate, authorizeRoles('ADMIN'), reorderCurriculum);

export default router;
