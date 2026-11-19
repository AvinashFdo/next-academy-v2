// Load .env before anything else. This must stay the very first import: imports run in
// order, and modules such as utils/prisma read process.env (DATABASE_URL) the moment
// they are first imported, so a later dotenv.config() call is too late for them.
import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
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
import { resumePendingRenders } from './services/certificateRender.service';
import { invalidateAttention } from './services/adminAttention.service';
import attemptRoutes from './routes/attempt.routes';
import { AppError } from './utils/errors';
import { generalRateLimiter } from './middlewares/rateLimiter.middleware';
import { checkEmailConfig } from './utils/email';

const app = express();
const PORT = process.env.PORT || 5000;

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

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/lessons', lessonRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/users', userRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/finance', financeRoutes);

// Email template preview: development only, never mounted in production.
if (process.env.NODE_ENV !== 'production') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  app.use('/api/dev/emails', require('./routes/devEmails.routes').default);
}
app.use('/api/categories', categoryRoutes);
app.use('/api/instructors', instructorRoutes);
app.use('/api/modules', moduleRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/assessments', assessmentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/attempts', attemptRoutes);

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: `Route ${req.originalUrl} not found` });
});

// Global error handler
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

app.listen(PORT, () => {
  console.log(`Backend running on port ${PORT} in ${process.env.NODE_ENV} mode`);
});

// Certificates issued but not yet rendered (e.g. the server restarted mid-queue).
setTimeout(() => void resumePendingRenders(), 5000).unref();

// Google sign-in needs both halves of the OAuth client.
if (process.env.GOOGLE_CLIENT_ID && !process.env.GOOGLE_CLIENT_SECRET) {
  console.warn('[google] GOOGLE_CLIENT_ID is set but GOOGLE_CLIENT_SECRET is not: Google sign-in will answer 503 until it is.');
}

// Email settings: in production a missing one stops the server; in development
// this only warns and tests the SMTP connection.
checkEmailConfig().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

export default app;
