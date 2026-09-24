import { Request, Response, NextFunction } from 'express';
import * as instructorService from '../services/instructor.service';

export const getAllInstructors = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const instructors = await instructorService.getAllInstructors();
    res.status(200).json({ instructors });
  } catch (error) {
    next(error);
  }
};

export const getInstructorById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const instructor = await instructorService.getInstructorById(String(req.params.id));
    res.status(200).json({ instructor });
  } catch (error) {
    next(error);
  }
};

export const createInstructor = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const photoPath = req.file ? `/uploads/thumbnails/${req.file.filename}` : undefined;
    const instructor = await instructorService.createInstructor({ ...req.body, photo: photoPath });
    res.status(201).json({ message: 'Instructor created successfully', instructor });
  } catch (error) {
    next(error);
  }
};

export const updateInstructor = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const photoPath = req.file ? `/uploads/thumbnails/${req.file.filename}` : undefined;
    const instructor = await instructorService.updateInstructor(String(req.params.id), {
      ...req.body,
      ...(photoPath && { photo: photoPath }),
    });
    res.status(200).json({ message: 'Instructor updated successfully', instructor });
  } catch (error) {
    next(error);
  }
};

export const deleteInstructor = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await instructorService.deleteInstructor(String(req.params.id));
    res.status(200).json({ message: 'Instructor deleted successfully' });
  } catch (error) {
    next(error);
  }
};
