import { badRequest } from '../lib/errors.js';
import type { Challenge, Channel, IssueParams, IssueResult } from './types.js';

export const challengeKey = (appId: string, channel: Channel): string => `${appId}:${channel}`;

/**
 * The send/cooldown/hourly-cap rules for one-time codes, kept pure so both
 * stores apply exactly the same policy and only differ in how they persist it.
 */
export function planIssue(existing: Challenge | null, appId: string, channel: Channel, p: IssueParams): { result: IssueResult; next?: Challenge } {
  const now = p.now.getTime();
  if (existing) {
    const sinceLast = now - existing.lastSentAt.getTime();
    if (sinceLast < p.cooldownMs) {
      return { result: { ok: false, reason: 'cooldown', retryAfterSec: Math.ceil((p.cooldownMs - sinceLast) / 1000) } };
    }
  }
  let windowStart = existing?.windowStart ?? p.now;
  let sendCount = existing?.sendCount ?? 0;
  if (now - windowStart.getTime() >= 3_600_000) {
    windowStart = p.now;
    sendCount = 0;
  }
  if (sendCount >= p.maxSendsPerHour) {
    return { result: { ok: false, reason: 'too_many', retryAfterSec: Math.ceil((windowStart.getTime() + 3_600_000 - now) / 1000) } };
  }
  return {
    result: { ok: true },
    next: {
      appId,
      channel,
      codeHash: p.codeHash,
      expiresAt: p.expiresAt,
      attempts: 0,
      maxAttempts: p.maxAttempts,
      sendCount: sendCount + 1,
      windowStart,
      lastSentAt: p.now,
      rev: (existing?.rev ?? 0) + 1,
    },
  };
}

/** Opaque pagination cursor: (createdAt, id) of the last item. */
export function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
}
export function decodeCursor(cursor: string): { at: Date; id: string } {
  try {
    const [iso, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as [unknown, unknown];
    if (typeof iso !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(iso)) || id.length > 80) throw new Error('bad');
    return { at: new Date(iso), id };
  } catch {
    throw badRequest('bad_cursor', 'That page cursor is not valid.');
  }
}
