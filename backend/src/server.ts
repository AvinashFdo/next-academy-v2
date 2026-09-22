import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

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
import financeRoutes from './routes/finance.routes';
import { AppError } from './utils/errors';
import { generalRateLimiter } from './middlewares/rateLimiter.middleware';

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

// Only serve thumbnails and interactive content as static — resources go through authenticated handlers
app.use('/uploads/thumbnails', express.static(path.join(__dirname, '..', 'uploads', 'thumbnails')));

// Interactive HTML files are embedded in an iframe by the frontend (a
// different origin in dev). Helmet's global "frame-ancestors 'self'" CSP
// would otherwise block that framing, so override it for this path only.
app.use('/uploads/interactive', (req, res, next) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  res.setHeader('Content-Security-Policy', `frame-ancestors 'self' ${frontendUrl}`);
  res.removeHeader('X-Frame-Options');
  next();
});
app.use(
  '/uploads/interactive',
  express.static(path.join(__dirname, '..', 'uploads', 'interactive'))
);

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Rate limiting
app.use('/api', generalRateLimiter);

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

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: `Route ${req.originalUrl} not found` });
});

// Global error handler
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((error: Error | AppError, req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof AppError && error.isOperational) {
    return res.status(error.statusCode).json({ error: error.message });
  }

  // Unexpected errors
  console.error('Unexpected error:', error);
  res.status(500).json({
    error: process.env.NODE_ENV === 'production' ? 'Something went wrong' : error.message,
  });
});

app.listen(PORT, () => {
  console.log(`Backend running on port ${PORT} in ${process.env.NODE_ENV} mode`);
});

export default app;
