import { Router } from 'express';
import {
  updateAssessment,
  deleteAssessment,
  getAssessmentIntro,
  startAttempt,
} from '../controllers/assessment.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// ─── Admin routes ─────────────────────────────────────────────────────────────
router.patch('/:id', authenticate, authorizeRoles('ADMIN'), updateAssessment);
router.delete('/:id', authenticate, authorizeRoles('ADMIN'), deleteAssessment);

// ─── Learner routes ───────────────────────────────────────────────────────────
router.get('/:id/intro', authenticate, authorizeRoles('LEARNER'), getAssessmentIntro);
router.post('/:id/attempts', authenticate, authorizeRoles('LEARNER'), startAttempt);

export default router;
