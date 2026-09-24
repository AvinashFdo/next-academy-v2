import { Request, Response, NextFunction } from 'express';
import * as enrollmentService from '../services/enrollment.service';
import { PaymentStatus } from '../generated/prisma';

const csvEscape = (value: string): string => `"${value.replace(/"/g, '""')}"`;

// Admin
export const getAllEnrollments = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { search, courseId, paymentStatus, page, limit, format } = req.query;

    const filters = {
      search: search as string,
      courseId: courseId as string,
      paymentStatus: paymentStatus as PaymentStatus,
    };

    if (format === 'csv') {
      const enrollments = await enrollmentService.getAllEnrollmentsForExport(filters);
      const header = ['Learner', 'Email', 'Course', 'Payment status', 'Progress', 'Enrolled at', 'Completed at'];
      const rows = enrollments.map((e) => [
        e.user.name,
        e.user.email,
        e.course.title,
        e.paymentStatus,
        `${e.progress}%`,
        e.enrolledAt.toISOString(),
        e.completedAt ? e.completedAt.toISOString() : '',
      ]);
      const csv = [header, ...rows].map((row) => row.map((cell) => csvEscape(String(cell))).join(',')).join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="enrollments.csv"');
      res.status(200).send(csv);
      return;
    }

    const result = await enrollmentService.getAllEnrollments({
      ...filters,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const adminEnrollLearner = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { userId, courseId } = req.body;

    if (!userId || !courseId) {
      res.status(400).json({ error: 'userId and courseId are required' });
      return;
    }

    const enrollment = await enrollmentService.adminEnrollLearner(
      userId,
      courseId
    );

    res.status(201).json({
      message: 'Learner enrolled successfully',
      enrollment,
    });
  } catch (error) {
    next(error);
  }
};

export const removeEnrollment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await enrollmentService.removeEnrollment(String(req.params.id));
    res.status(200).json({ message: 'Enrollment removed successfully' });
  } catch (error) {
    next(error);
  }
};

// Learner
export const enrollInCourse = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { courseId } = req.body;

    if (!courseId) {
      res.status(400).json({ error: 'courseId is required' });
      return;
    }

    const enrollment = await enrollmentService.enrollLearnerInCourse(
      req.user!.id,
      courseId
    );

    res.status(201).json({
      message: 'Enrolled successfully',
      enrollment,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyEnrollments = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const enrollments = await enrollmentService.getMyEnrollments(
      req.user!.id
    );
    res.status(200).json({ enrollments });
  } catch (error) {
    next(error);
  }
};

export const checkEnrollment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const result = await enrollmentService.checkEnrollment(
      req.user!.id,
      String(req.params.courseId)
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getDashboardStats = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const stats = await enrollmentService.getLearnerDashboardStats(req.user!.id);
    res.status(200).json(stats);
  } catch (error) {
    next(error);
  }
};
