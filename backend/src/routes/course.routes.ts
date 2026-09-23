import { Router } from 'express';
import {
  getPublishedCourses,
  getCourseBySlug,
  getCategories,
  getAllCoursesAdmin,
  getCourseByIdAdmin,
  createCourse,
  updateCourse,
  deleteCourse,
  updateCourseStatus,
  getAdminStats,
} from '../controllers/course.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { uploadThumbnail } from '../middlewares/upload.middleware';

const router = Router();

// ─── Public routes ────────────────────────────────────────────────────────────
router.get('/', getPublishedCourses);
router.get('/categories', getCategories);
router.get('/slug/:slug', getCourseBySlug);

// ─── Admin routes ─────────────────────────────────────────────────────────────
router.get('/admin', authenticate, authorizeRoles('ADMIN'), getAllCoursesAdmin);
router.get('/admin/stats', authenticate, authorizeRoles('ADMIN'), getAdminStats);
router.get('/admin/:id', authenticate, authorizeRoles('ADMIN'), getCourseByIdAdmin);

router.post('/', authenticate, authorizeRoles('ADMIN'), uploadThumbnail.single('thumbnail'), createCourse);
router.put('/:id', authenticate, authorizeRoles('ADMIN'), uploadThumbnail.single('thumbnail'), updateCourse);
router.patch('/:id/status', authenticate, authorizeRoles('ADMIN'), updateCourseStatus);
router.delete('/:id', authenticate, authorizeRoles('ADMIN'), deleteCourse);

export default router;
