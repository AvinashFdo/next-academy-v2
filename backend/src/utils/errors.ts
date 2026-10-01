export class AppError extends Error {
  statusCode: number;
  isOperational: boolean;
  // Optional machine-readable code + extra response fields (e.g. 'MODULE_GATED'
  // with { moduleId }), so the frontend can branch without string-matching
  // the message. Both are additive — existing two-arg callers are unaffected.
  code?: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    options?: { code?: string; details?: Record<string, unknown> }
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    this.code = options?.code;
    this.details = options?.details;
    Error.captureStackTrace(this, this.constructor);
  }
}
