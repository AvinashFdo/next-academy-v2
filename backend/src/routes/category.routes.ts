import { Router } from 'express';
import {
  getCategoryTree,
  getCategoryBySlug,
  getAllCategoriesAdmin,
  createCategory,
  updateCategory,
  deleteCategory,
  reorderCategories,
} from '../controllers/category.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// ─── Public ────────────────────────────────────────────────────────────────────
router.get('/', getCategoryTree);
router.get('/admin', authenticate, authorizeRoles('ADMIN'), getAllCategoriesAdmin);
router.get('/:slug', getCategoryBySlug);

// ─── Admin ─────────────────────────────────────────────────────────────────────
router.post('/', authenticate, authorizeRoles('ADMIN'), createCategory);
router.patch('/reorder', authenticate, authorizeRoles('ADMIN'), reorderCategories);
router.patch('/:id', authenticate, authorizeRoles('ADMIN'), updateCategory);
router.delete('/:id', authenticate, authorizeRoles('ADMIN'), deleteCategory);

export default router;
