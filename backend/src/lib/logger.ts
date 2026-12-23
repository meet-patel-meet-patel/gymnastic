import { pino, type Logger } from 'pino';
import type { Env } from '../config/env.js';

export type Log = Logger;

/**
 * Structured logs with personal data and credentials removed at the logger,
 * so a careless `log.info({ body })` cannot leak them.
 */
export function createLogger(env: Pick<Env, 'LOG_LEVEL' | 'isProd'>): Log {
  return pino({
    level: env.LOG_LEVEL,
    base: { svc: 'ossa-api' },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-form-token"]',
        'res.headers["set-cookie"]',
        '*.password',
        '*.currentPassword',
        '*.newPassword',
        '*.code',
        '*.token',
        '*.verificationToken',
        '*.mfaToken',
        '*.refreshToken',
        '*.accessToken',
        '*.email',
        '*.phone',
        '*.name',
        '*.message',
        '*.to',
      ],
      censor: '[redacted]',
    },
    formatters: { level: (label) => ({ level: label }) },
  });
}
