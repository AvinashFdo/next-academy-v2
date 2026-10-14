import { Router } from 'express';
import {
  register,
  login,
  googleLogin,
  forgotPassword,
  resetPassword,
  validateResetToken,
  getMe,
} from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { authRateLimiter } from '../middlewares/rateLimiter.middleware';

const router = Router();

// Public routes - rate limited
router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.post('/google', authRateLimiter, googleLogin);
router.post('/forgot-password', authRateLimiter, forgotPassword);
router.post('/reset-password', authRateLimiter, resetPassword);
router.get('/reset-password/validate', authRateLimiter, validateResetToken);

// Protected routes
router.get('/me', authenticate, getMe);

export default router;
