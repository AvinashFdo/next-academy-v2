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

// Starting a Stripe Checkout Session creates a real object at Stripe, so it
// gets its own tight per-USER budget (not per IP) on top of the general limiter.
// "Email me a copy" of a receipt: a small per-USER budget, so it cannot be used to mail-bomb.
export const receiptEmailRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anonymous',
  validate: { keyGeneratorIpFallback: false },
});

export const checkoutRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { error: 'Too many checkout attempts, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anonymous',
  validate: { keyGeneratorIpFallback: false },
});

// Writing, editing or deleting a review: a small per-USER budget.
export const reviewWriteRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anonymous',
  validate: { keyGeneratorIpFallback: false },
});

// The contact form is public and sends email, so: 5 messages per IP per hour.
export const contactRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: 'Too many messages. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Certificate number checks are public and hit the database: 30 per IP per minute.
export const certificateLookupRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Too many checks. Please wait a minute and try again.' },
  standardHeaders: true,
  legacyHeaders: false,
});
