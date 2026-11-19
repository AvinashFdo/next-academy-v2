import { Router } from 'express';
import {
  getAdminReviews, getAdminReviewDetail, updateReviewStatus, publishEdit, keepPrevious, undoModeration,
  editMyReview, deleteMyReview, getOverallRating,
} from '../controllers/review.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { reviewWriteRateLimiter } from '../middlewares/rateLimiter.middleware';

const router = Router();

// Course-scoped review routes (list, create, mine) live on course.routes.ts;
// these are the standalone /api/reviews/... routes.
router.get('/summary', getOverallRating);

// Admin moderation. Declared before '/:id' so 'admin' is never read as an id.
router.get('/admin', authenticate, authorizeRoles('ADMIN'), getAdminReviews);
router.get('/admin/:id', authenticate, authorizeRoles('ADMIN'), getAdminReviewDetail);
router.post('/admin/:id/status', authenticate, authorizeRoles('ADMIN'), updateReviewStatus);
router.post('/admin/:id/edit/publish', authenticate, authorizeRoles('ADMIN'), publishEdit);
router.post('/admin/:id/edit/keep', authenticate, authorizeRoles('ADMIN'), keepPrevious);
router.post('/admin/:id/undo', authenticate, authorizeRoles('ADMIN'), undoModeration);

// Learner: edit or delete their own review.
router.patch('/:id', authenticate, authorizeRoles('LEARNER'), reviewWriteRateLimiter, editMyReview);
router.delete('/:id', authenticate, authorizeRoles('LEARNER'), reviewWriteRateLimiter, deleteMyReview);

export default router;
