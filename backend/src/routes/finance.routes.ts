import { Router } from 'express';
import {
  getFinanceSummary,
  getMonthlyRevenue,
  getRevenueByCourse,
  getTransactions,
} from '../controllers/finance.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// Read-only — FINANCE and ADMIN
router.get('/summary', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getFinanceSummary);
router.get('/revenue/monthly', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getMonthlyRevenue);
router.get('/revenue/by-course', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getRevenueByCourse);
router.get('/transactions', authenticate, authorizeRoles('FINANCE', 'ADMIN'), getTransactions);

export default router;
