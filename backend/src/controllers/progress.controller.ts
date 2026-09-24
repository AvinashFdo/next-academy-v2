import { Request, Response, NextFunction } from 'express';
import * as progressService from '../services/progress.service';

export const getCourseLearningData = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await progressService.getCourseLearningData(
      req.user!.id,
      String(req.params.courseId)
    );
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const markLessonComplete = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const enrollment = await progressService.markLessonComplete(
      req.user!.id,
      String(req.params.lessonId)
    );
    res.status(200).json({
      message: 'Lesson marked complete',
      enrollment,
    });
  } catch (error) {
    next(error);
  }
};

export const trackLessonView = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const enrollment = await progressService.trackLessonView(
      req.user!.id,
      String(req.params.lessonId)
    );
    res.status(200).json({ enrollment });
  } catch (error) {
    next(error);
  }
};
