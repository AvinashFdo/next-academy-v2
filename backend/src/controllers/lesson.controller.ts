import { Request, Response, NextFunction } from 'express';
import * as lessonService from '../services/lesson.service';

export const getLessons = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lessons = await lessonService.getLessonsByCourse(
      String(req.params.courseId)
    );
    res.status(200).json({ lessons });
  } catch (error) {
    next(error);
  }
};

export const getLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lesson = await lessonService.getLessonById(
      String(req.params.lessonId)
    );
    res.status(200).json({ lesson });
  } catch (error) {
    next(error);
  }
};

export const addLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { title, description, videoUrl, embedCode } = req.body;

    if (!title) {
      res.status(400).json({ error: 'Lesson title is required' });
      return;
    }

    const lesson = await lessonService.addLesson(
      String(req.params.courseId),
      { title, description, videoUrl, embedCode }
    );

    res.status(201).json({ message: 'Lesson added successfully', lesson });
  } catch (error) {
    next(error);
  }
};

export const editLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lesson = await lessonService.editLesson(
      String(req.params.lessonId),
      req.body
    );
    res.status(200).json({ message: 'Lesson updated successfully', lesson });
  } catch (error) {
    next(error);
  }
};

export const deleteLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await lessonService.deleteLesson(String(req.params.lessonId));
    res.status(200).json({ message: 'Lesson deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const reorderLessons = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { lessonOrders } = req.body;

    if (!Array.isArray(lessonOrders)) {
      res.status(400).json({ error: 'lessonOrders must be an array' });
      return;
    }

    const lessons = await lessonService.reorderLessons(
      String(req.params.courseId),
      lessonOrders
    );

    res.status(200).json({ lessons });
  } catch (error) {
    next(error);
  }
};

export const uploadH5p = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'H5P file is required' });
      return;
    }

    const lesson = await lessonService.uploadH5p(
      String(req.params.lessonId),
      req.file
    );

    res.status(200).json({ message: 'H5P uploaded successfully', lesson });
  } catch (error) {
    next(error);
  }
};

export const deleteH5p = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lesson = await lessonService.deleteH5p(
      String(req.params.lessonId)
    );
    res.status(200).json({ message: 'H5P deleted successfully', lesson });
  } catch (error) {
    next(error);
  }
};
