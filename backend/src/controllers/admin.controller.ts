import { Request, Response, NextFunction } from 'express';
import * as adminDashboardService from '../services/adminDashboard.service';
import { adminSearch, type SearchScope } from '../services/adminSearch.service';
import { getAttention } from '../services/adminAttention.service';
import { AppError } from '../utils/errors';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

// GET /admin/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD
// Both dates are inclusive and read as UTC days, like the finance pages. With no
// dates the last 30 days are used. At most a year, and never in the future.
const parseRange = (req: Request): adminDashboardService.DashboardRange | undefined => {
  const { from, to } = req.query;
  if (from === undefined && to === undefined) return undefined;
  if (typeof from !== 'string' || typeof to !== 'string' || !DAY_FORMAT.test(from) || !DAY_FORMAT.test(to)) {
    throw new AppError('Choose a valid date range', 400);
  }
  const start = new Date(from);
  const end = new Date(new Date(to).getTime() + DAY_MS);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) throw new AppError('Choose a valid date range', 400);
  if (end.getTime() - start.getTime() > 366 * DAY_MS) throw new AppError('Choose a range of a year or less', 400);
  if (start.getTime() > Date.now()) throw new AppError('Choose a range that is not in the future', 400);
  return { from: start, to: end };
};

export const getDashboard = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const dashboard = await adminDashboardService.getAdminDashboard(parseRange(req));
    res.status(200).json(dashboard);
  } catch (error) {
    next(error);
  }
};

const SCOPES: SearchScope[] = ['all', 'courses', 'learners', 'transactions'];

// GET /admin/search?q=&scope=  (Admin and Finance; Finance only ever gets transactions)
export const search = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const scope = SCOPES.includes(req.query.scope as SearchScope) ? (req.query.scope as SearchScope) : 'all';
    res.status(200).json(await adminSearch(req.query.q, scope, req.user!.role === 'FINANCE' ? 'FINANCE' : 'ADMIN'));
  } catch (error) {
    next(error);
  }
};

// GET /admin/attention  (the bell; Finance only sees payments)
export const attention = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json(await getAttention(req.user!.role === 'FINANCE' ? 'FINANCE' : 'ADMIN', req.query.fresh === '1'));
  } catch (error) {
    next(error);
  }
};
