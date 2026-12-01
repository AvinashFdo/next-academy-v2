import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors';

// A NUL character (\u0000) is never legitimate in text a person typed, and PostgreSQL refuses to
// store or search for it ("invalid byte sequence"), which would otherwise surface as a 500 from
// any search box or form. It is refused up front, in the query string and in a JSON or form body.

const hasNul = (value: unknown, depth = 0): boolean => {
  if (typeof value === 'string') return value.includes('\u0000');
  if (depth > 8 || value === null || typeof value !== 'object') return false;
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    if (key.includes('\u0000') || hasNul(inner, depth + 1)) return true;
  }
  return false;
};

export const rejectNulBytes = (req: Request, _res: Response, next: NextFunction): void => {
  // The address itself too: an id such as /api/courses/%00 reaches the database as a NUL.
  if (/%00/i.test(req.originalUrl ?? '') || hasNul(req.query) || hasNul(req.body)) {
    return next(new AppError('The request contains characters that are not allowed.', 400));
  }
  next();
};
