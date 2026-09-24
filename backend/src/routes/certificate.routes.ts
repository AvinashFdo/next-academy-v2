import { Router } from 'express';
import {
  getMyCertificates,
  downloadCertificate,
  verifyCertificate,
  getAdminCertificates,
  manuallyIssueCertificate,
  resendCertificate,
  revokeCertificate,
} from '../controllers/certificate.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// ─── Public ────────────────────────────────────────────────────────────────────
router.get('/verify/:number', verifyCertificate);

// ─── Admin (must be registered before /:id) ───────────────────────────────────
router.get('/admin', authenticate, authorizeRoles('ADMIN'), getAdminCertificates);
router.post('/', authenticate, authorizeRoles('ADMIN'), manuallyIssueCertificate);
router.post('/:id/resend', authenticate, authorizeRoles('ADMIN'), resendCertificate);
router.patch('/:id/revoke', authenticate, authorizeRoles('ADMIN'), revokeCertificate);

// ─── Learner ─────────────────────────────────────────────────────────────────
router.get('/me', authenticate, authorizeRoles('LEARNER'), getMyCertificates);
router.get('/:id/download', authenticate, downloadCertificate);

export default router;
