// The Express app, with no listener and no environment loading, so tests can import it.
// server.ts loads .env (first, before this file is imported) and starts listening.
import express, { Request, Response, NextFunction, Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import multer from 'multer';
import { Prisma } from './generated/prisma';

import authRoutes from './routes/auth.routes';
import courseRoutes from './routes/course.routes';
import lessonRoutes from './routes/lesson.routes';
import quizRoutes from './routes/quiz.routes';
import enrollmentRoutes from './routes/enrollment.routes';
import progressRoutes from './routes/progress.routes';
import resourceRoutes from './routes/resource.routes';
import userRoutes from './routes/user.routes';
import certificateRoutes from './routes/certificate.routes';
import paymentRoutes from './routes/payment.routes';
import { stripeWebhook } from './controllers/payment.controller';
import financeRoutes from './routes/finance.routes';
import categoryRoutes from './routes/category.routes';
import instructorRoutes from './routes/instructor.routes';
import moduleRoutes from './routes/module.routes';
import reviewRoutes from './routes/review.routes';
import contactRoutes from './routes/contact.routes';
import assessmentRoutes from './routes/assessment.routes';
import adminRoutes from './routes/admin.routes';
import { invalidateAttention } from './services/adminAttention.service';
import attemptRoutes from './routes/attempt.routes';
import devEmailRoutes from './routes/devEmails.routes';
import { AppError } from './utils/errors';
import { generalRateLimiter } from './middlewares/rateLimiter.middleware';
import { rejectNulBytes } from './middlewares/input.middleware';

const app = express();

// Security middleware
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));

// Only serve thumbnails as static — resources and interactive content go
// through authenticated handlers (see resourceRoutes / lessonRoutes).
// Defense-in-depth on top of the F10 multer fileFilter: reject any request
// for a non-image extension outright, so even a file that somehow ended up
// here with an unexpected extension can't be served as e.g. text/html.
app.use('/uploads/thumbnails', (req: Request, res: Response, next: NextFunction) => {
  const ext = path.extname(req.path).toLowerCase();
  const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
  if (!allowedExts.includes(ext)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  next();
}, express.static(path.join(__dirname, '..', 'uploads', 'thumbnails')));

// Stripe webhook — MUST be registered before express.json() (and before the
// /api rate limiter below): signature verification needs the untouched raw
// bytes, and Stripe deliveries shouldn't compete with the per-IP request
// budget. Not authenticated — the Stripe signature is the only credential.
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), stripeWebhook);

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(rejectNulBytes);

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Rate limiting
app.use('/api', generalRateLimiter);

// Any successful write can change what needs attention (reviews, payments, certificates,
// draft courses), so the bell's cache is dropped straight after it.
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    res.on('finish', () => { if (res.statusCode < 400) invalidateAttention(); });
  }
  next();
});

// Health check
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date(), environment: process.env.NODE_ENV });
});

// Routes. Kept as a table so the authorisation tests can list every route from the routers.
export const MOUNTS: { prefix: string; router: Router }[] = [
  { prefix: '/api/auth', router: authRoutes },
  { prefix: '/api/courses', router: courseRoutes },
  { prefix: '/api/lessons', router: lessonRoutes },
  { prefix: '/api/quizzes', router: quizRoutes },
  { prefix: '/api/enrollments', router: enrollmentRoutes },
  { prefix: '/api/progress', router: progressRoutes },
  { prefix: '/api/resources', router: resourceRoutes },
  { prefix: '/api/users', router: userRoutes },
  { prefix: '/api/certificates', router: certificateRoutes },
  { prefix: '/api/payments', router: paymentRoutes },
  { prefix: '/api/finance', router: financeRoutes },
  // Email template preview: mounted ONLY when NODE_ENV is exactly 'development'. It has no
  // sign-in, so any other value (test, staging, production, or a typo) leaves it off.
  ...(process.env.NODE_ENV === 'development' ? [{ prefix: '/api/dev/emails', router: devEmailRoutes }] : []),
  { prefix: '/api/categories', router: categoryRoutes },
  { prefix: '/api/instructors', router: instructorRoutes },
  { prefix: '/api/modules', router: moduleRoutes },
  { prefix: '/api/reviews', router: reviewRoutes },
  { prefix: '/api/contact', router: contactRoutes },
  { prefix: '/api/assessments', router: assessmentRoutes },
  { prefix: '/api/admin', router: adminRoutes },
  { prefix: '/api/attempts', router: attemptRoutes },
];
for (const { prefix, router } of MOUNTS) app.use(prefix, router);

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: `Route ${req.originalUrl} not found` });
});

// Global error handler
// Rule: a 5xx never shows the underlying error in production, only a fixed sentence.
const isBodyParserError = (e: unknown): e is { status?: number; statusCode?: number; type: string } =>
  typeof e === 'object' && e !== null && typeof (e as { type?: unknown }).type === 'string' &&
  /^(entity\.|encoding\.|charset\.|request\.|stream\.|parameters\.)/.test((e as { type: string }).type);

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((error: Error | AppError, req: Request, res: Response, _next: NextFunction) => {
  // Handle operational AppErrors - safe to send details
  if (error instanceof AppError && error.isOperational) {
    return res.status(error.statusCode).json({
      error: error.message,
      ...(error.code ? { code: error.code } : {}),
      ...(error.details ?? {}),
    });
  }

  // Errors from the body parser (too large, not valid JSON, unsupported encoding) are the
  // caller's mistake: a 4xx with a plain sentence, never a 500 and never the parser's own text.
  if (isBodyParserError(error)) {
    const status = error.status ?? error.statusCode ?? 400;
    return res.status(status).json({
      error:
        error.type === 'entity.too.large' ? 'The request is too large.'
        : error.type === 'entity.parse.failed' ? 'The request body is not valid JSON.'
        : 'The request could not be read.',
    });
  }

  // Anything else that already carries a client-error status (Express rejecting an address it
  // cannot decode, such as /api/courses/%) is the caller's mistake: that status, a plain sentence.
  const clientStatus = (error as { status?: unknown }).status ?? (error as { statusCode?: unknown }).statusCode;
  if (!(error instanceof AppError) && typeof clientStatus === 'number' && clientStatus >= 400 && clientStatus < 500) {
    return res.status(clientStatus).json({ error: clientStatus === 400 ? 'The address contains characters that cannot be read.' : 'The request could not be completed.' });
  }

  // Handle Multer upload errors
  if (error instanceof multer.MulterError) {
    switch (error.code) {
      case 'LIMIT_FILE_SIZE':
        return res.status(413).json({
          error: 'File is too large. Please upload a smaller file.',
        });
      case 'LIMIT_FILE_COUNT':
        return res.status(400).json({
          error: 'Too many files. Please upload one file at a time.',
        });
      case 'LIMIT_UNEXPECTED_FILE':
        return res.status(400).json({
          error: `Unexpected file field: ${error.field}`,
        });
      default:
        return res.status(400).json({
          error: `Upload error: ${error.message}`,
        });
    }
  }

  // Handle Prisma known request errors
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2002': {
        // Unique constraint violation
        const field = Array.isArray(error.meta?.target)
          ? (error.meta.target as string[]).join(', ')
          : 'field';
        return res.status(409).json({
          error: `A record with this ${field} already exists`,
        });
      }
      case 'P2025':
        // Record not found (thrown by update/delete on missing record)
        return res.status(404).json({
          error: 'Record not found',
        });
      case 'P2003':
        // Foreign key constraint violation
        return res.status(400).json({
          error: 'Related record not found',
        });
      case 'P2014':
        // Required relation violation
        return res.status(400).json({
          error: 'Invalid relation',
        });
      default:
        // Other Prisma errors - log internally, send generic message
        console.error('Unhandled Prisma error:', {
          code: error.code,
          meta: error.meta,
          path: req.path,
          method: req.method,
        });
        return res.status(500).json({
          error: process.env.NODE_ENV === 'production'
            ? 'Database error'
            : `Database error: ${error.code}`,
        });
    }
  }

  // Handle Prisma validation errors (malformed queries)
  if (error instanceof Prisma.PrismaClientValidationError) {
    console.error('Prisma validation error:', {
      path: req.path,
      method: req.method,
    });
    return res.status(400).json({
      error: 'Invalid request data',
    });
  }

  // Handle unexpected/programmer errors
  // Never expose internal details in production
  console.error('Unexpected error:', {
    message: error.message,
    stack: error.stack,
    path: req.path,
    method: req.method,
  });

  return res.status(500).json({
    error: process.env.NODE_ENV === 'production'
      ? 'Something went wrong'
      : error.message,
  });
});

export default app;
