import { Router } from 'express';
import {
  getAllInstructors,
  getInstructorById,
  createInstructor,
  updateInstructor,
  deleteInstructor,
} from '../controllers/instructor.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { uploadPhoto } from '../middlewares/upload.middleware';

const router = Router();

// All instructor routes require ADMIN
router.get('/', authenticate, authorizeRoles('ADMIN'), getAllInstructors);
router.get('/:id', authenticate, authorizeRoles('ADMIN'), getInstructorById);
router.post('/', authenticate, authorizeRoles('ADMIN'), uploadPhoto.single('photo'), createInstructor);
router.patch('/:id', authenticate, authorizeRoles('ADMIN'), uploadPhoto.single('photo'), updateInstructor);
router.delete('/:id', authenticate, authorizeRoles('ADMIN'), deleteInstructor);

export default router;
