import { Request, Response, NextFunction } from 'express';
import * as paymentService from '../services/payment.service';
import { buildReceiptPdf } from '../services/receipt.service';
import { AppError } from '../utils/errors';

// Stripe webhook — NOT authenticated: the signature is the only credential.
// Mounted in server.ts with express.raw() BEFORE express.json(), so req.body is
// the untouched Buffer the signature was computed over.
// Responds 200 only after the work has committed (or is a confirmed duplicate /
// an event we deliberately ignore); any real failure goes to the global handler
// as a 500 so Stripe retries, and a bad signature is a 400.
export const stripeWebhook = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const signature = req.headers['stripe-signature'];
    const result = await paymentService.handleWebhook(
      req.body as Buffer,
      Array.isArray(signature) ? signature[0] : signature
    );
    res.status(200).json({ received: true, result });
  } catch (error) {
    next(error);
  }
};

export const createCheckoutSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    // Only the course id is read from the client — never a price.
    const courseId = typeof req.body?.courseId === 'string' ? req.body.courseId : '';
    if (!courseId) throw new AppError('courseId is required', 400);
    const data = await paymentService.createCheckoutSession(req.user!.id, courseId);
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const getSessionStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const data = await paymentService.getSessionStatus(req.user!.id, String(req.params.sessionId));
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const getMyPayments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const payments = await paymentService.getMyPayments(req.user!.id);
    res.status(200).json({ payments });
  } catch (error) {
    next(error);
  }
};

export const getMyPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const payment = await paymentService.getMyPayment(req.user!.id, String(req.params.transactionId));
    res.status(200).json({ payment });
  } catch (error) {
    next(error);
  }
};

export const downloadReceiptPdf = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { buffer, fileName } = await buildReceiptPdf(req.user!.id, String(req.params.transactionId));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
};
