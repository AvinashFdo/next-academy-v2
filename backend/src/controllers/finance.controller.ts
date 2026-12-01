import { Request, Response, NextFunction } from 'express';
import * as financeService from '../services/finance.service';
import { ZipArchive } from 'archiver';
import { AppError } from '../utils/errors';
import { buildReceiptPdf } from '../services/receipt.service';
import { toCsv } from '../utils/csv';
import { requestRefund } from '../services/refund.service';
import { pagingParams, queryInt } from '../utils/validate';

// The year of a finance figure: anything outside this range is clamped, never an error.
const MIN_YEAR = 1970;
const MAX_YEAR = 2200;

type TransactionTab = financeService.TransactionTab;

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
    const summary = await financeService.getFinanceSummary(queryInt(year, MIN_YEAR, MAX_YEAR));
    res.status(200).json(summary);
  } catch (error) {
    next(error);
  }
};

export const getMonthlyRevenue = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { year } = req.query;
    const months = await financeService.getMonthlyRevenue(queryInt(year, MIN_YEAR, MAX_YEAR));
    res.status(200).json({ months });
  } catch (error) {
    next(error);
  }
};

export const getRevenueByCourse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { year } = req.query;
    const courses = await financeService.getRevenueByCourse(queryInt(year, MIN_YEAR, MAX_YEAR));
    res.status(200).json({ courses });
  } catch (error) {
    next(error);
  }
};

export const getTransactions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status, search, from, to, page, limit, format } = req.query;

    const filters = {
      status: status as TransactionTab | undefined,
      search: search as string | undefined,
      from: parseDate(from),
      to: parseDate(to, true),
    };

    if (format === 'csv') {
      const transactions = await financeService.getTransactionsForExport(filters);
      const csv = toCsv(
        ['Date', 'Order reference', 'Stripe ID', 'Learner', 'Email', 'Course', 'Amount', 'Currency', 'Status', 'Review flag'],
        transactions.map((t) => [
          t.date.toISOString(), t.orderRef, t.stripeId ?? '', t.learner, t.email, t.course,
          t.amount.toFixed(2), t.currency, t.status, t.review,
        ])
      );

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="transactions.csv"');
      res.status(200).send(csv);
      return;
    }

    const result = await financeService.getTransactions({
      ...filters,
      ...pagingParams(page, limit),
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getTransactionCounts = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json(await financeService.getTransactionCounts());
  } catch (error) {
    next(error);
  }
};

export const getTransactionDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json({ transaction: await financeService.getTransactionDetail(String(req.params.id)) });
  } catch (error) {
    next(error);
  }
};

export const markTransactionReviewed = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const transaction = await financeService.markTransactionReviewed(String(req.params.id), req.user!.id);
    res.status(200).json({ transaction });
  } catch (error) {
    next(error);
  }
};

// Staff download of any paid receipt (Finance and Admin).
export const downloadTransactionReceipt = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { buffer, fileName } = await buildReceiptPdf(null, String(req.params.id));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
};

const SECTION_FILES: Record<financeService.ReportSection, string> = {
  summary: 'summary',
  'monthly': 'monthly-revenue',
  'by-course': 'revenue-by-course',
};

// GET /finance/export?from&to&sections=summary,monthly,by-course
// One section returns a single CSV; more than one returns a ZIP of CSVs.
export const exportReport = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const from = parseDate(req.query.from);
    const to = parseDate(req.query.to, true);
    if (!from || !to || from > to) throw new AppError('Choose a valid date range', 400);

    const requested = String(req.query.sections ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const sections = [...new Set(requested)] as financeService.ReportSection[];
    if (sections.length === 0 || sections.some((s) => !(s in SECTION_FILES))) {
      throw new AppError('Choose at least one section: summary, monthly, by-course', 400);
    }

    const data = await financeService.getReportData(from, to, sections);
    const money = (n: number) => n.toFixed(2);

    const files: { name: string; csv: string }[] = [];
    if (data.summary) {
      const s = data.summary;
      files.push({
        name: SECTION_FILES.summary,
        csv: toCsv(
          ['Period start', 'Period end', 'Payments', 'Gross', 'Refunds issued', 'Refunded amount', 'Net revenue'],
          [[String(req.query.from), String(req.query.to), s.paymentCount, money(s.gross), s.refundCount, money(s.refunds), money(s.net)]]
        ),
      });
    }
    if (data.monthly) {
      files.push({
        name: SECTION_FILES.monthly,
        csv: toCsv(['Month', 'Gross', 'Refunds', 'Net'], data.monthly.map((m) => [m.month, money(m.gross), money(m.refunds), money(m.net)])),
      });
    }
    if (data.byCourse) {
      files.push({
        name: SECTION_FILES['by-course'],
        csv: toCsv(
          ['Course', 'Payments', 'Gross', 'Refunds', 'Net'],
          data.byCourse.map((c) => [c.course, c.payments, money(c.gross), money(c.refunds), money(c.net)])
        ),
      });
    }

    const range = `${String(req.query.from)}_to_${String(req.query.to)}`;
    if (files.length === 1) {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${files[0].name}-${range}.csv"`);
      res.status(200).send(files[0].csv);
      return;
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="finance-report-${range}.zip"`);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    archive.on('error', next);
    archive.pipe(res);
    for (const f of files) archive.append(f.csv, { name: `${f.name}-${range}.csv` });
    await archive.finalize();
  } catch (error) {
    next(error);
  }
};

// ADMIN only. Asks Stripe to refund; our records change when the webhook lands.
export const refundTransaction = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { amount, reason } = req.body ?? {};
    const result = await requestRefund(String(req.params.id), req.user!.id, { amount, reason });
    res.status(202).json({ refund: result });
  } catch (error) {
    next(error);
  }
};
