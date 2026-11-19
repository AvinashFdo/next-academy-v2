import { Router } from 'express';
import { submitContact } from '../controllers/contact.controller';
import { contactRateLimiter } from '../middlewares/rateLimiter.middleware';

const router = Router();

router.post('/', contactRateLimiter, submitContact);

export default router;
