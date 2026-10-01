import { Router } from 'express';
import { saveAnswer, submitAttempt } from '../controllers/assessment.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

router.patch('/:attemptId/answers', authenticate, authorizeRoles('LEARNER'), saveAnswer);
router.post('/:attemptId/submit', authenticate, authorizeRoles('LEARNER'), submitAttempt);

export default router;
