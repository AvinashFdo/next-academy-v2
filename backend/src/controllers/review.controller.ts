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

export const getOverallRating = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json(await reviewService.getOverallRating());
  } catch (error) {
    next(error);
  }
};

// ─── Learner ──────────────────────────────────────────────────────────────────

export const getMyReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json(await reviewService.getMyReview(req.user!.id, String(req.params.courseId)));
  } catch (error) {
    next(error);
  }
};

export const createReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const review = await reviewService.createReview(req.user!.id, String(req.params.courseId), req.body ?? {});
    res.status(201).json({ review });
  } catch (error) {
    next(error);
  }
};

export const editMyReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const review = await reviewService.editMyReview(req.user!.id, String(req.params.id), req.body ?? {});
    res.status(200).json({ review });
  } catch (error) {
    next(error);
  }
};

export const deleteMyReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await reviewService.deleteMyReview(req.user!.id, String(req.params.id));
    res.status(200).json({ message: 'Review deleted' });
  } catch (error) {
    next(error);
  }
};

// ─── Admin ────────────────────────────────────────────────────────────────────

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

export const getAdminReviewDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json({ review: await reviewService.getAdminReviewDetail(String(req.params.id)) });
  } catch (error) {
    next(error);
  }
};

export const updateReviewStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await reviewService.updateReviewStatus(
      String(req.params.id),
      req.body?.status as ReviewStatus,
      req.user!.id,
      typeof req.body?.note === 'string' ? req.body.note : undefined
    );
    res.status(200).json({ message: 'Review updated successfully', review: result.review, eventId: result.eventId });
  } catch (error) {
    next(error);
  }
};

export const publishEdit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await reviewService.publishEdit(String(req.params.id), req.user!.id);
    res.status(200).json({ review: result.review, eventId: result.eventId });
  } catch (error) {
    next(error);
  }
};

export const keepPrevious = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await reviewService.keepPrevious(String(req.params.id), req.user!.id);
    res.status(200).json({ review: result.review, eventId: result.eventId });
  } catch (error) {
    next(error);
  }
};

export const undoModeration = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const review = await reviewService.undoModeration(String(req.params.id), String(req.body?.eventId ?? ''), req.user!.id);
    res.status(200).json({ review });
  } catch (error) {
    next(error);
  }
};
