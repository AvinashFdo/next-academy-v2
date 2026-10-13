import { Router } from 'express';
import {
  getAllUsers,
  getUserById,
  createStaffUser,
  updateUser,
  changeUserRole,
  changeUserStatus,
  updateMyProfile,
  changeMyPassword,
  getMyNotificationPreferences,
  updateMyNotificationPreferences,
  getMyTransactions,
  sendPasswordReset,
} from '../controllers/user.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { uploadPhoto } from '../middlewares/upload.middleware';

const router = Router();

// ─── Learner: my own account (must be registered before /:id) ────────────────
router.patch('/me', authenticate, uploadPhoto.single('photo'), updateMyProfile);
router.patch('/me/password', authenticate, changeMyPassword);
router.get('/me/notifications', authenticate, getMyNotificationPreferences);
router.patch('/me/notifications', authenticate, updateMyNotificationPreferences);
router.get('/me/transactions', authenticate, getMyTransactions);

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
router.post('/:id/password-reset', authenticate, authorizeRoles('ADMIN'), sendPasswordReset);
router.patch(
  '/:id/status',
  authenticate,
  authorizeRoles('ADMIN'),
  changeUserStatus
);

export default router;
