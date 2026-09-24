import { Request, Response, NextFunction } from 'express';
import * as reviewService from '../services/review.service';
import { ReviewStatus } from '../generated/prisma';

export const getCourseReviews = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page, limit } = req.query;
    const result = await reviewService.getCourseReviews(
      String(req.params.courseId),
      page ? Number(page) : undefined,
      limit ? Number(limit) : undefined
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const createReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const review = await reviewService.createReview(req.user!.id, String(req.params.courseId), req.body);
    res.status(201).json({ message: 'Review submitted — it will appear once approved', review });
  } catch (error) {
    next(error);
  }
};

export const getAdminReviews = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const status = req.query.status as ReviewStatus | undefined;
    const reviews = await reviewService.getAdminReviews(status);
    res.status(200).json({ reviews });
  } catch (error) {
    next(error);
  }
};

export const updateReviewStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const review = await reviewService.updateReviewStatus(String(req.params.id), req.body.status as ReviewStatus);
    res.status(200).json({ message: 'Review updated successfully', review });
  } catch (error) {
    next(error);
  }
};
