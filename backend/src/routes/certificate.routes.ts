import { Router } from 'express';
import {
  getMyCertificates,
  downloadCertificate,
  verifyCertificate,
  getAdminCertificates,
  manuallyIssueCertificate,
  resendCertificate,
  revokeCertificate,
  regenerateCertificate,
  adminCertificateThumbnail,
  certificateThumbnail,
  certificateShareImage,
  lookupCertificate,
} from '../controllers/certificate.controller';
import { authenticate, authorizeRoles } from '../middlewares/auth.middleware';
import { certificateLookupRateLimiter } from '../middlewares/rateLimiter.middleware';

const router = Router();

// ─── Public ────────────────────────────────────────────────────────────────────
router.get('/lookup', certificateLookupRateLimiter, lookupCertificate);
router.get('/verify/:number', verifyCertificate);
router.get('/verify/:number/thumbnail.png', certificateThumbnail);
router.get('/verify/:number/share.png', certificateShareImage);

// ─── Admin (must be registered before /:id) ───────────────────────────────────
router.get('/admin', authenticate, authorizeRoles('ADMIN'), getAdminCertificates);
router.post('/', authenticate, authorizeRoles('ADMIN'), manuallyIssueCertificate);
router.post('/:id/resend', authenticate, authorizeRoles('ADMIN'), resendCertificate);
router.get('/:id/thumbnail.png', authenticate, authorizeRoles('ADMIN'), adminCertificateThumbnail);
router.post('/:id/regenerate', authenticate, authorizeRoles('ADMIN'), regenerateCertificate);
router.patch('/:id/revoke', authenticate, authorizeRoles('ADMIN'), revokeCertificate);

// ─── Learner ─────────────────────────────────────────────────────────────────
router.get('/me', authenticate, authorizeRoles('LEARNER'), getMyCertificates);
router.get('/:id/download', authenticate, downloadCertificate);

export default router;
