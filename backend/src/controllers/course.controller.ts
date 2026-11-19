import { Request, Response, NextFunction } from 'express';
import * as courseService from '../services/course.service';
import { CourseStatus, CourseLevel, CourseType } from '../generated/prisma';
import { AppError } from '../utils/errors';
import { isPlainObject } from '../utils/validate';

// Course forms are sent either as JSON, or as multipart with the fields as JSON text in `data`
// (so a thumbnail can ride along). Either way the result must be an object; a malformed `data`
// is a 400, never a crash.
const courseBody = (body: unknown): Record<string, unknown> => {
  if (!isPlainObject(body)) throw new AppError('The request body must be a JSON object.', 400);
  if (body.data === undefined || body.data === '') return body;
  if (typeof body.data !== 'string') throw new AppError('data must be JSON text.', 400);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.data);
  } catch {
    throw new AppError('data is not valid JSON.', 400);
  }
  if (!isPlainObject(parsed)) throw new AppError('data must be a JSON object.', 400);
  return parsed;
};

// Extract a single string value from req.query (which may be string | string[])
const qs = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

// Public
export const getPublishedCourses = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, minPrice, maxPrice } = req.query;
    const result = await courseService.getPublishedCourses({
      search: qs(req.query.search),
      category: qs(req.query.category),
      subCategory: qs(req.query.subCategory),
      level: qs(req.query.level) as CourseLevel | undefined,
      type: qs(req.query.type) as CourseType | undefined,
      featured: qs(req.query.featured) === 'true',
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      sort: qs(req.query.sort) as 'popular' | 'newest' | 'price_asc' | 'price_desc' | 'rating' | undefined,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getCourseBySlug = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const course = await courseService.getCourseBySlug(String(req.params.slug));
    res.status(200).json({ course });
  } catch (error) {
    next(error);
  }
};

// Admin-only — returns the course regardless of status (DRAFT/UNPUBLISHED
// included) so the admin editor can preview it before publishing.
export const getCoursePreview = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const course = await courseService.getCoursePreviewById(String(req.params.id));
    res.status(200).json({ course });
  } catch (error) {
    next(error);
  }
};

export const getCategories = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const categories = await courseService.getCategories();
    res.status(200).json({ categories });
  } catch (error) {
    next(error);
  }
};

// Admin
export const getAllCoursesAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit } = req.query;
    const result = await courseService.getAllCoursesAdmin({
      search: qs(req.query.search),
      category: qs(req.query.category),
      level: qs(req.query.level) as CourseLevel | undefined,
      type: qs(req.query.type) as CourseType | undefined,
      status: qs(req.query.status) === 'ALL' ? undefined : (qs(req.query.status) as CourseStatus | undefined),
      includeArchived: qs(req.query.status) === 'ALL',
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getCourseByIdAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const course = await courseService.getCourseById(String(req.params.id));
    res.status(200).json({ course });
  } catch (error) {
    next(error);
  }
};

export const createCourse = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const thumbnailPath = req.file
      ? `/uploads/thumbnails/${req.file.filename}`
      : undefined;
    const courseData = courseBody(req.body);
    const course = await courseService.createCourse({ ...courseData, thumbnail: thumbnailPath } as unknown as Parameters<typeof courseService.createCourse>[0]);
    res.status(201).json({ message: 'Course created successfully', course });
  } catch (error) {
    next(error);
  }
};

export const updateCourse = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const thumbnailPath = req.file
      ? `/uploads/thumbnails/${req.file.filename}`
      : undefined;
    const courseData = courseBody(req.body);
    const removeThumbnail = req.body.removeThumbnail === 'true' && !req.file;
    const course = await courseService.updateCourse(String(req.params.id), {
      ...courseData,
      ...(thumbnailPath && { thumbnail: thumbnailPath }),
      ...(removeThumbnail && { thumbnail: null }),
    });
    res.status(200).json({ message: 'Course updated successfully', course });
  } catch (error) {
    next(error);
  }
};

export const deleteCourse = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await courseService.deleteCourse(String(req.params.id));
    res.status(200).json({ message: 'Course deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const updateCourseStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { status } = req.body;
    const course = await courseService.updateCourseStatus(String(req.params.id), status as CourseStatus);
    res.status(200).json({ message: 'Course status updated successfully', course });
  } catch (error) {
    next(error);
  }
};

export const getAdminStats = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const stats = await courseService.getAdminStats();
    res.status(200).json(stats);
  } catch (error) {
    next(error);
  }
};

export const toggleFeatured = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const course = await courseService.toggleFeatured(String(req.params.id));
    res.status(200).json({ message: 'Course updated successfully', course });
  } catch (error) {
    next(error);
  }
};
