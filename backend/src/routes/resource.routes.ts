import { Router } from 'express';
import {
  addResource,
  getResources,
  deleteResource,
  downloadResource,
} from '../controllers/resource.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { upload } from '../middlewares/upload.middleware';

const router = Router();

// Admin: manage resources
router.post(
  '/lesson/:lessonId',
  authenticate,
  authorizeRoles('ADMIN'),
  upload.single('resource'),
  addResource
);

router.get(
  '/lesson/:lessonId',
  authenticate,
  authorizeRoles('ADMIN'),
  getResources
);

router.delete(
  '/:resourceId',
  authenticate,
  authorizeRoles('ADMIN'),
  deleteResource
);

// Authenticated download — learners must be enrolled, admins always allowed
router.get('/:resourceId/download', authenticate, downloadResource);

export default router;
