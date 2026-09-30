import rateLimit from 'express-rate-limit';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const generalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  // A single learner-area page load fires 10-20 parallel API calls
  // (enrollments, stats, progress, course data, ...), so this limiter is
  // dev/test-only friction rather than real protection — skip it locally.
  // The auth limiter stays active in every environment, since it's the one
  // actually guarding against brute-force login/reset attempts.
  skip: () => process.env.NODE_ENV === 'development',
});
