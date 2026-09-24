import { Request, Response, NextFunction } from 'express';
import * as financeService from '../services/finance.service';
import { TransactionStatus } from '../generated/prisma';

const csvEscape = (value: string): string => `"${value.replace(/"/g, '""')}"`;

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
      from: from ? new Date(String(from)) : undefined,
      to: to ? new Date(String(to)) : undefined,
    };

    if (format === 'csv') {
      const transactions = await financeService.getTransactionsForExport(filters);
      const header = ['Date', 'Learner', 'Email', 'Course', 'Amount', 'Currency', 'Status'];
      const rows = transactions.map((t) => [
        t.createdAt.toISOString(),
        t.user.name,
        t.user.email,
        t.course.title,
        t.amount.toFixed(2),
        t.currency,
        t.status,
      ]);
      const csv = [header, ...rows].map((row) => row.map((cell) => csvEscape(String(cell))).join(',')).join('\n');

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
