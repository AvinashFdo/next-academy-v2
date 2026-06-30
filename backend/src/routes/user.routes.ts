import { Router } from 'express';
import {
  getAllUsers,
  getUserById,
  createStaffUser,
  updateUser,
  changeUserRole,
  changeUserStatus,
} from '../controllers/user.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// All user management routes require ADMIN role
router.get('/', authenticate, authorizeRoles('ADMIN'), getAllUsers);
router.get('/:id', authenticate, authorizeRoles('ADMIN'), getUserById);
router.post('/', authenticate, authorizeRoles('ADMIN'), createStaffUser);
router.put('/:id', authenticate, authorizeRoles('ADMIN'), updateUser);
router.patch(
  '/:id/role',
  authenticate,
  authorizeRoles('ADMIN'),
  changeUserRole
);
router.patch(
  '/:id/status',
  authenticate,
  authorizeRoles('ADMIN'),
  changeUserStatus
);

export default router;
