import { Request, Response, NextFunction } from 'express';
import * as financeService from '../services/finance.service';
import { TransactionStatus } from '../generated/prisma';

import { toCsv } from '../utils/csv';

// A bare date from the date pickers (YYYY-MM-DD) means the whole day, so the
// "to" end is pushed to the last millisecond of that day.
const parseDate = (value: unknown, endOfDay = false): Date | undefined => {
  if (!value) return undefined;
  const text = String(value);
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return undefined;
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(text)) date.setUTCHours(23, 59, 59, 999);
  return date;
};

export const getFinanceSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { year } = req.query;
    const summary = await financeService.getFinanceSummary(year ? Number(year) : undefined);
    res.status(200).json(summary);
  } catch (error) {
    next(error);
  }
};

export const getMonthlyRevenue = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { year } = req.query;
    const months = await financeService.getMonthlyRevenue(year ? Number(year) : undefined);
    res.status(200).json({ months });
  } catch (error) {
    next(error);
  }
};

export const getRevenueByCourse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { year } = req.query;
    const courses = await financeService.getRevenueByCourse(year ? Number(year) : undefined);
    res.status(200).json({ courses });
  } catch (error) {
    next(error);
  }
};

export const getTransactions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status, search, from, to, page, limit, format } = req.query;

    const filters = {
      status: status as TransactionStatus | undefined,
      search: search as string | undefined,
      from: parseDate(from),
      to: parseDate(to, true),
    };

    if (format === 'csv') {
      const transactions = await financeService.getTransactionsForExport(filters);
      const csv = toCsv(
        ['Date', 'Order reference', 'Stripe ID', 'Learner', 'Email', 'Course', 'Amount', 'Currency', 'Status'],
        transactions.map((t) => [
          t.date.toISOString(), t.orderRef, t.stripeId ?? '', t.learner, t.email, t.course,
          t.amount.toFixed(2), t.currency, t.status,
        ])
      );

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="transactions.csv"');
      res.status(200).send(csv);
      return;
    }

    const result = await financeService.getTransactions({
      ...filters,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
