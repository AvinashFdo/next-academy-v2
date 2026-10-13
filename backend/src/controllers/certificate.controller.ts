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
    const filePath = await certificateService.getCertificateForDownload(
      String(req.params.id),
      req.user!.id,
      req.user!.role
    );
    res.download(filePath);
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

export const getAdminCertificates = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = typeof req.query.search === 'string' && req.query.search.trim() ? req.query.search.trim() : undefined;
    const result = await certificateService.getAdminCertificates(search, page, limit);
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
