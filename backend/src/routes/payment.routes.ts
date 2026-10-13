import { Router } from 'express';
import {
  createCheckoutSession,
  getSessionStatus,
  getMyPayments,
  getMyPayment,
  downloadReceiptPdf,
} from '../controllers/payment.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { checkoutRateLimiter } from '../middlewares/rateLimiter.middleware';

const router = Router();

// POST /api/payments/webhook is NOT here: it needs a raw body and is mounted
// directly in server.ts before express.json().

router.post('/checkout-session', authenticate, authorizeRoles('LEARNER'), checkoutRateLimiter, createCheckoutSession);
router.get('/session/:sessionId', authenticate, authorizeRoles('LEARNER'), getSessionStatus);

router.get('/me', authenticate, authorizeRoles('LEARNER'), getMyPayments);
router.get('/me/:transactionId', authenticate, authorizeRoles('LEARNER'), getMyPayment);
router.get('/me/:transactionId/receipt.pdf', authenticate, authorizeRoles('LEARNER'), downloadReceiptPdf);

export default router;
