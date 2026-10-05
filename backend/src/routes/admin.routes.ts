import { Router } from 'express';
import { getDashboard } from '../controllers/admin.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

router.get('/dashboard', authenticate, authorizeRoles('ADMIN'), getDashboard);

export default router;
