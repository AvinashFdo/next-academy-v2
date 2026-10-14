import { Router } from 'express';
import {
  getFinanceSummary,
  getMonthlyRevenue,
  getRevenueByCourse,
  getTransactions,
  getTransactionCounts,
  getTransactionDetail,
  markTransactionReviewed,
  downloadTransactionReceipt,
  exportReport,
  refundTransaction,
} from '../controllers/finance.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// Read-only — FINANCE and ADMIN
router.get('/summary', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getFinanceSummary);
router.get('/revenue/monthly', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getMonthlyRevenue);
router.get('/revenue/by-course', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getRevenueByCourse);
router.get('/transactions', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getTransactions);
router.get('/transactions/counts', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getTransactionCounts);
router.get('/transactions/:id', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getTransactionDetail);
router.get('/transactions/:id/receipt.pdf', authenticate, authorizeRoles('FINANCE', 'ADMIN'), downloadTransactionReceipt);
router.get('/export', authenticate, authorizeRoles('FINANCE', 'ADMIN'), exportReport);

// Clears the review flag only — FINANCE and ADMIN
router.patch('/transactions/:id/review', authenticate, authorizeRoles('FINANCE', 'ADMIN'), markTransactionReviewed);

// Refunds — ADMIN only (Finance can see everything but cannot move money)
router.post('/transactions/:id/refund', authenticate, authorizeRoles('ADMIN'), refundTransaction);

export default router;
