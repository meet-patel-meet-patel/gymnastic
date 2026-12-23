/**
 * Every failure the API reports on purpose is an AppError. Anything else is a
 * bug and is reported to the client as an opaque 500 (see http/errorHandler).
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly retryAfterSec?: number;

  constructor(status: number, code: string, message: string, opts: { details?: unknown; retryAfterSec?: number } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = opts.details;
    this.retryAfterSec = opts.retryAfterSec;
  }
}

export const badRequest = (code: string, message: string, details?: unknown) => new AppError(400, code, message, { details });
export const unauthorized = (message = 'Authentication required.') => new AppError(401, 'unauthenticated', message);
export const forbidden = (message = 'You do not have permission to do that.') => new AppError(403, 'forbidden', message);
export const notFound = (message = 'Not found.') => new AppError(404, 'not_found', message);
export const conflict = (code: string, message: string, retryAfterSec?: number) => new AppError(409, code, message, { retryAfterSec });
export const unprocessable = (message: string, details?: unknown) => new AppError(422, 'validation_failed', message, { details });
export const tooMany = (retryAfterSec: number, message = 'Too many requests. Please wait and try again.') =>
  new AppError(429, 'rate_limited', message, { retryAfterSec: Math.max(1, Math.ceil(retryAfterSec)) });

/** Thrown by the store when a unique constraint is violated. */
export class DuplicateError extends Error {
  constructor(public readonly field: string) {
    super(`duplicate ${field}`);
    this.name = 'DuplicateError';
  }
}
