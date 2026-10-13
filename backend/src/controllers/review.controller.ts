import { Request, Response, NextFunction } from 'express';
import * as reviewService from '../services/review.service';
import { ReviewStatus } from '../generated/prisma';

const VALID_SORTS = ['recent', 'highest', 'lowest'] as const;

export const getCourseReviews = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page, limit, sort } = req.query;
    const sortValue = VALID_SORTS.includes(sort as (typeof VALID_SORTS)[number])
      ? (sort as (typeof VALID_SORTS)[number])
      : undefined;
    const result = await reviewService.getCourseReviews(
      String(req.params.courseId),
      page ? Number(page) : undefined,
      limit ? Number(limit) : undefined,
      sortValue
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getCourseReviewBreakdown = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const breakdown = await reviewService.getCourseReviewBreakdown(String(req.params.courseId));
    res.status(200).json({ breakdown });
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
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const result = await reviewService.getAdminReviews(status, page, limit);
    res.status(200).json(result);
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
