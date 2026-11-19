import { Request, Response, NextFunction } from 'express';
import * as certificateService from '../services/certificate.service';

export const getMyCertificates = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const certificates = await certificateService.getMyCertificates(req.user!.id);
    res.status(200).json({ certificates });
  } catch (error) {
    next(error);
  }
};

export const downloadCertificate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const download = await certificateService.getCertificateForDownload(
      String(req.params.id),
      req.user!.id,
      req.user!.role
    );
    res.set('Cache-Control', 'private, no-store');
    if (download.kind === 'buffer') {
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${download.filename}"`,
      });
      res.send(download.data);
      return;
    }
    res.download(download.path, download.filename);
  } catch (error) {
    next(error);
  }
};

// GET /api/certificates/lookup?number=ALL-2026-004817: does this number exist (valid or
// revoked)? 200 { number } or 404. Nothing about the holder is returned.
export const lookupCertificate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const number = typeof req.query.number === 'string' ? req.query.number.trim().toUpperCase() : '';
    if (!/^ALL-\d{4}-\d{6}$/.test(number) || !(await certificateService.certificateExists(number))) {
      res.status(404).json({ error: 'No certificate found.' });
      return;
    }
    res.status(200).json({ number });
  } catch (error) {
    next(error);
  }
};

export const verifyCertificate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await certificateService.verifyCertificate(String(req.params.number));
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

const publicImage = (kind: 'thumb' | 'share') => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const file = await certificateService.getPublicCertificateImage(String(req.params.number), kind);
    // Short cache: Regenerate can change the image.
    res.set('Cache-Control', 'public, max-age=300');
    res.type('image/png').sendFile(file);
  } catch (error) {
    next(error);
  }
};
export const certificateThumbnail = publicImage('thumb');
export const certificateShareImage = publicImage('share');

export const adminCertificateThumbnail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const file = await certificateService.getAdminCertificateThumbnail(String(req.params.id));
    res.set('Cache-Control', 'private, no-store');
    res.type('image/png').sendFile(file);
  } catch (error) {
    next(error);
  }
};

export const regenerateCertificate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const certificate = await certificateService.regenerateCertificate(String(req.params.id));
    res.status(200).json({ message: 'Certificate regenerated', certificate });
  } catch (error) {
    next(error);
  }
};

export const getAdminCertificates = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = typeof req.query.search === 'string' && req.query.search.trim() ? req.query.search.trim() : undefined;
    const result = await certificateService.getAdminCertificates(search, page, limit, req.query.attention === '1');
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const manuallyIssueCertificate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { userId, courseId, issuedAt } = req.body;
    const certificate = await certificateService.manuallyIssueCertificate(userId, courseId, issuedAt);
    res.status(201).json({ message: 'Certificate issued successfully', certificate });
  } catch (error) {
    next(error);
  }
};

export const resendCertificate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await certificateService.resendCertificate(String(req.params.id));
    res.status(200).json({ message: 'Certificate resent successfully' });
  } catch (error) {
    next(error);
  }
};

export const revokeCertificate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const certificate = await certificateService.revokeCertificate(String(req.params.id), req.body.reason, req.user!.id);
    res.status(200).json({ message: 'Certificate revoked successfully', certificate });
  } catch (error) {
    next(error);
  }
};
