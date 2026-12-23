import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { Ctx } from '../context.js';
import { AppError } from '../lib/errors.js';
import { fieldErrors } from '../modules/schema.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'Not found.', requestId: req.id } });
};

interface HttpishError {
  status?: number;
  statusCode?: number;
  type?: string;
}

/**
 * One error shape for everything: { error: { code, message, details?, requestId } }.
 * Expected failures (AppError) say what happened. Anything unexpected is logged
 * with the request id and reported as an opaque 500: no stack, no query, no path.
 */
export const errorHandler =
  (ctx: Ctx): ErrorRequestHandler =>
  (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const body = (status: number, code: string, message: string, details?: unknown) => {
      res.status(status).json({ error: { code, message, ...(details !== undefined ? { details } : {}), requestId: req.id } });
    };

    if (err instanceof AppError) {
      if (err.retryAfterSec) res.setHeader('Retry-After', String(err.retryAfterSec));
      return body(err.status, err.code, err.message, err.details);
    }
    if (err instanceof ZodError) return body(422, 'validation_failed', 'Please check the highlighted fields.', { fields: fieldErrors(err) });

    // body-parser and friends
    const e = err as HttpishError;
    if (e.type === 'entity.too.large') return body(413, 'payload_too_large', 'The request is too large.');
    if (e.type === 'entity.parse.failed') return body(400, 'invalid_json', 'The request body is not valid JSON.');
    if (e.type === 'encoding.unsupported' || e.type === 'charset.unsupported') return body(415, 'unsupported_media_type', 'Unsupported encoding.');
    const status = e.status ?? e.statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) return body(status, 'bad_request', 'The request could not be processed.');

    ctx.log.error({ err, requestId: req.id, path: req.path, method: req.method }, 'unhandled error');
    return body(500, 'internal', 'Something went wrong on our side. Please try again.');
  };
