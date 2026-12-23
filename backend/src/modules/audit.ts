import { randomToken } from '../lib/crypto.js';
import type { Ctx } from '../context.js';
import type { AuditEvent, Role } from '../store/types.js';

export interface Actor {
  id?: string;
  role?: Role;
}
export interface RequestMeta {
  ipHash: string;
  requestId: string;
}

/**
 * Append-only record of security-relevant events: sign-ins, failures, lockouts,
 * token theft signals, every staff action on an application. Never raise from
 * here: a failed audit write must not turn a successful action into an error,
 * but it is logged loudly so the gap is noticed.
 */
export async function audit(
  ctx: Pick<Ctx, 'store' | 'log' | 'now'>,
  meta: RequestMeta,
  action: string,
  outcome: AuditEvent['outcome'],
  extra: { actor?: Actor; targetType?: string; targetId?: string; meta?: AuditEvent['meta'] } = {},
): Promise<void> {
  try {
    await ctx.store.audit.append({
      id: `aud_${randomToken(12)}`,
      at: ctx.now(),
      actorId: extra.actor?.id,
      actorRole: extra.actor?.role,
      action,
      outcome,
      targetType: extra.targetType,
      targetId: extra.targetId,
      ipHash: meta.ipHash,
      requestId: meta.requestId,
      meta: extra.meta,
    });
  } catch (err) {
    ctx.log.error({ err, action }, 'audit write failed');
  }
}
