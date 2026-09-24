import { Router } from 'express';
import { getAdminReviews, updateReviewStatus } from '../controllers/review.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// Course-scoped review routes (list/create) live on course.routes.ts;
// these are the standalone /api/reviews/... admin routes.
router.get('/admin', authenticate, authorizeRoles('ADMIN'), getAdminReviews);
router.patch('/:id', authenticate, authorizeRoles('ADMIN'), updateReviewStatus);

export default router;
