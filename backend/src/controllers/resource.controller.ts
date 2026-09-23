import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import * as resourceService from '../services/resource.service';
import { safeResolvePath, UPLOAD_DIRS } from '../utils/files';

export const addResource = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'File is required' });
      return;
    }

    const resource = await resourceService.addResource(
      String(req.params.lessonId),
      req.file
    );

    res.status(201).json({ message: 'Resource uploaded successfully', resource });
  } catch (error) {
    next(error);
  }
};

export const getResources = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const resources = await resourceService.getResourcesByLesson(
      String(req.params.lessonId)
    );
    res.status(200).json({ resources });
  } catch (error) {
    next(error);
  }
};

export const deleteResource = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await resourceService.deleteResource(String(req.params.resourceId));
    res.status(200).json({ message: 'Resource deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const downloadResource = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const resource = await resourceService.getResourceForDownload(
      String(req.params.resourceId),
      req.user!.id,
      req.user!.role
    );

    const filePath = safeResolvePath(resource.fileUrl, UPLOAD_DIRS.resources);

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File not found on server' });
      return;
    }

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(resource.name)}"`
    );
    res.setHeader('Content-Type', resource.fileType);
    res.setHeader('Content-Length', resource.fileSize);

    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
  } catch (error) {
    next(error);
  }
};
