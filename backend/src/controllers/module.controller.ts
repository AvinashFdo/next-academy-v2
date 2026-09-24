import { Request, Response, NextFunction } from 'express';
import * as moduleService from '../services/module.service';

export const addModule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const mod = await moduleService.addModule(String(req.params.courseId), String(req.body.title));
    res.status(201).json({ message: 'Module created successfully', module: mod });
  } catch (error) {
    next(error);
  }
};

export const editModule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const mod = await moduleService.editModule(String(req.params.id), String(req.body.title));
    res.status(200).json({ message: 'Module updated successfully', module: mod });
  } catch (error) {
    next(error);
  }
};

export const deleteModule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const cascade = req.query.cascade === 'true';
    await moduleService.deleteModule(String(req.params.id), cascade);
    res.status(200).json({ message: 'Module deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const reorderCurriculum = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const modules = await moduleService.reorderCurriculum(String(req.params.courseId), req.body);
    res.status(200).json({ modules });
  } catch (error) {
    next(error);
  }
};
