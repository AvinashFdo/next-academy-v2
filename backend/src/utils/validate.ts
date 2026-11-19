import { AppError } from './errors';

// Small input checks for request bodies that are not covered by a schema. Every failure is a
// 400 with a sentence the caller can act on; none of them throws a TypeError later on.

export const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The request body as an object, or a 400 (a JSON array, string or number is not a valid body here). */
export const bodyObject = (body: unknown): Record<string, unknown> => {
  if (!isPlainObject(body)) throw new AppError('The request body must be a JSON object.', 400);
  return body;
};

export const requireString = (value: unknown, label: string, opts: { max?: number } = {}): string => {
  if (typeof value !== 'string' || value.trim() === '') throw new AppError(`${label} is required.`, 400);
  const text = value.trim();
  if (opts.max && text.length > opts.max) throw new AppError(`${label} must be at most ${opts.max} characters.`, 400);
  return text;
};

/** undefined stays undefined; null and "" become null when `nullable`. Anything else must be a string. */
export const optionalString = (value: unknown, label: string, opts: { max?: number; nullable?: boolean } = {}): string | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === '') {
    if (opts.nullable) return null;
    throw new AppError(`${label} must be text.`, 400);
  }
  if (typeof value !== 'string') throw new AppError(`${label} must be text.`, 400);
  if (opts.max && value.length > opts.max) throw new AppError(`${label} must be at most ${opts.max} characters.`, 400);
  return value;
};

export const optionalInt = (value: unknown, label: string, opts: { min?: number; max?: number } = {}): number | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new AppError(`${label} must be a whole number.`, 400);
  if (opts.min !== undefined && value < opts.min) throw new AppError(`${label} must be at least ${opts.min}.`, 400);
  if (opts.max !== undefined && value > opts.max) throw new AppError(`${label} must be at most ${opts.max}.`, 400);
  return value;
};

export const HEX_COLOUR = /^#[0-9A-Fa-f]{6}$/;
