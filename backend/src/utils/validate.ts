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

// ─── Query parameters ────────────────────────────────────────────────────────
// A query string is as untrusted as a body: values can be missing, repeated (an array), empty,
// non-numeric or huge. These helpers turn them into safe values (clamped) or undefined.

/** The text of a query value: the first one if it was repeated, undefined if absent or not text. */
export const queryText = (value: unknown): string | undefined => {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first : undefined;
};

/** A whole number clamped to min..max, or undefined when it is absent or not a number. */
export const queryInt = (value: unknown, min: number, max: number): number | undefined => {
  const text = queryText(value)?.trim();
  if (!text) return undefined;
  const n = Number(text);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, Math.trunc(n)));
};

export const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 1_000_000;

/** page is at least 1 and limit is 1..max (defaults are left to the service when absent). */
export const pagingParams = (page: unknown, limit: unknown, maxLimit = MAX_PAGE_SIZE) => ({
  page: queryInt(page, 1, MAX_PAGE),
  limit: queryInt(limit, 1, maxLimit),
});

/** A search string, capped in length (very long ones are cut, never an error). */
export const querySearch = (value: unknown, maxLength = 200): string | undefined => {
  const text = queryText(value)?.trim();
  return text ? text.slice(0, maxLength) : undefined;
};
