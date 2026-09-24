import { Router } from 'express';
import { editModule, deleteModule } from '../controllers/module.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// Course-scoped module routes (create, curriculum reorder) live on
// course.routes.ts; these are the standalone /api/modules/:id routes.
router.patch('/:id', authenticate, authorizeRoles('ADMIN'), editModule);
router.delete('/:id', authenticate, authorizeRoles('ADMIN'), deleteModule);

export default router;
