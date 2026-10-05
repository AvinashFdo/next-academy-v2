import { Request, Response, NextFunction } from 'express';
import * as adminDashboardService from '../services/adminDashboard.service';

export const getDashboard = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const dashboard = await adminDashboardService.getAdminDashboard();
    res.status(200).json(dashboard);
  } catch (error) {
    next(error);
  }
};
