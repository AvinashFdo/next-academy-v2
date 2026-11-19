import { Router } from 'express';
import { getDashboard, search, attention } from '../controllers/admin.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

router.get('/dashboard', authenticate, authorizeRoles('ADMIN'), getDashboard);
router.get('/search', authenticate, authorizeRoles('ADMIN', 'FINANCE'), search);
router.get('/attention', authenticate, authorizeRoles('ADMIN', 'FINANCE'), attention);

export default router;
