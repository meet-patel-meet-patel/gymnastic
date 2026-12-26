import { DuplicateError } from '../lib/errors.js';
import { challengeKey, decodeCursor, encodeCursor, planIssue } from './shared.js';
import type {
  AdminUserRecord,
  AdminUserRepo,
  ApplicationRecord,
  ApplicationRepo,
  AttemptResult,
  AuditEvent,
  AuditRepo,
  Challenge,
  ChallengeRepo,
  IdempotencyBegin,
  IdempotencyRepo,
  ListQuery,
  Page,
  RefreshToken,
  SessionFamily,
  SessionRepo,
  Store,
  Tally,
  VisitQuery,
  VisitRecord,
  VisitRepo,
} from './types.js';

const copy = <T>(v: T): T => structuredClone(v);

function pageOf<T extends { id: string }>(rows: T[], at: (r: T) => Date, limit: number, cursor?: string): Page<T> {
  const sorted = [...rows].sort((a, b) => at(b).getTime() - at(a).getTime() || (a.id < b.id ? 1 : -1));
  let start = 0;
  if (cursor) {
    const c = decodeCursor(cursor);
    start = sorted.findIndex((r) => at(r).getTime() < c.at.getTime() || (at(r).getTime() === c.at.getTime() && r.id < c.id));
    if (start === -1) start = sorted.length;
  }
  const items = sorted.slice(start, start + limit).map(copy);
  const more = start + limit < sorted.length;
  const last = items[items.length - 1];
  return { items, nextCursor: more && last ? encodeCursor(at(last), last.id) : undefined };
}

function tallyOf<S extends string>(rows: Iterable<{ status: S; nameEnc: string; updatedAt: Date }>): Tally<S> {
  const out: Tally<S> = {};
  for (const r of rows) {
    if (!r.nameEnc) continue; // erased
    const t = (out[r.status] ??= { count: 0, changedAt: r.updatedAt });
    t.count += 1;
    if (r.updatedAt > t.changedAt) t.changedAt = r.updatedAt;
  }
  return out;
}

class MemApplications implements ApplicationRepo {
  readonly rows = new Map<string, ApplicationRecord>();

  async insert(rec: ApplicationRecord): Promise<void> {
    if (rec.isActive) {
      for (const r of this.rows.values()) {
        if (!r.isActive) continue;
        if (r.kind === rec.kind && r.emailKey === rec.emailKey) throw new DuplicateError('email');
        if (rec.phoneKey && r.phoneKey === rec.phoneKey) throw new DuplicateError('phone');
      }
    }
    if (this.rows.has(rec.id)) throw new DuplicateError('id');
    this.rows.set(rec.id, copy(rec));
  }
  async get(id: string) {
    const r = this.rows.get(id);
    return r ? copy(r) : null;
  }
  async findActiveByEmailKey(kind: ApplicationRecord['kind'], emailKey: string) {
    for (const r of this.rows.values()) if (r.isActive && r.kind === kind && r.emailKey === emailKey) return copy(r);
    return null;
  }
  async findActiveByPhoneKey(phoneKey: string) {
    for (const r of this.rows.values()) if (r.isActive && r.phoneKey === phoneKey) return copy(r);
    return null;
  }
  async findSimilarByName(nameKey: string, fuzzyKey: string, excludeId: string) {
    return [...this.rows.values()]
      .filter((r) => r.id !== excludeId && (r.nameKey === nameKey || r.nameFuzzyKey === fuzzyKey))
      .slice(0, 5)
      .map(copy);
  }
  async patch(id: string, patch: Partial<ApplicationRecord>, ifStatus?: ApplicationRecord['status']) {
    const r = this.rows.get(id);
    if (!r || (ifStatus && r.status !== ifStatus)) return null;
    const next = { ...r, ...copy(patch), id: r.id };
    if (next.isActive && (patch.isActive === true || patch.emailKey || patch.phoneKey)) {
      for (const o of this.rows.values()) {
        if (o.id === id || !o.isActive) continue;
        if (o.kind === next.kind && o.emailKey === next.emailKey) throw new DuplicateError('email');
        if (next.phoneKey && o.phoneKey === next.phoneKey) throw new DuplicateError('phone');
      }
    }
    this.rows.set(id, next);
    return copy(next);
  }
  async list(q: ListQuery) {
    const rows = [...this.rows.values()].filter(
      (r) => (!q.status || r.status === q.status) && (!q.kind || r.kind === q.kind) && (!q.emailKey || r.emailKey === q.emailKey) && (!q.reference || r.reference === q.reference),
    );
    return pageOf(rows, (r) => r.createdAt, q.limit, q.cursor);
  }
  async tally() {
    return tallyOf(this.rows.values());
  }
  async expirePending(before: Date, now: Date) {
    let n = 0;
    for (const r of this.rows.values()) {
      if (r.status === 'pending_verification' && r.createdAt < before) {
        r.status = 'expired';
        r.isActive = false;
        r.updatedAt = now;
        n++;
      }
    }
    return n;
  }
  async anonymise(id: string, now: Date) {
    const r = this.rows.get(id);
    if (!r) return false;
    r.nameEnc = r.emailEnc = '';
    delete r.phoneEnc;
    delete r.messageEnc;
    delete r.notesEnc;
    delete r.phoneKey;
    r.emailKey = `erased:${r.id}`;
    r.nameKey = r.nameFuzzyKey = `erased:${r.id}`;
    r.isActive = false;
    r.updatedAt = now;
    return true;
  }
}

class MemVisits implements VisitRepo {
  private readonly rows = new Map<string, VisitRecord>();
  async insert(rec: VisitRecord) {
    if (this.rows.has(rec.id)) throw new DuplicateError('id');
    for (const r of this.rows.values()) if (r.reference === rec.reference) throw new DuplicateError('reference');
    this.rows.set(rec.id, copy(rec));
  }
  async get(id: string) {
    const r = this.rows.get(id);
    return r ? copy(r) : null;
  }
  async patch(id: string, patch: Partial<VisitRecord>, ifStatus?: VisitRecord['status']) {
    const r = this.rows.get(id);
    if (!r || (ifStatus && r.status !== ifStatus)) return null;
    const next = { ...r, ...copy(patch), id: r.id };
    this.rows.set(id, next);
    return copy(next);
  }
  async list(q: VisitQuery) {
    const rows = [...this.rows.values()].filter(
      (r) => (!q.status || r.status === q.status) && (!q.day || r.day === q.day) && (!q.emailKey || r.emailKey === q.emailKey) && (!q.reference || r.reference === q.reference),
    );
    return pageOf(rows, (r) => r.createdAt, q.limit, q.cursor);
  }
  async tally() {
    return tallyOf(this.rows.values());
  }
  async anonymise(id: string, now: Date) {
    const r = this.rows.get(id);
    if (!r) return false;
    r.nameEnc = r.emailEnc = '';
    delete r.phoneEnc;
    delete r.noteEnc;
    delete r.notesEnc;
    r.emailKey = `erased:${r.id}`;
    r.updatedAt = now;
    return true;
  }
}

class MemChallenges implements ChallengeRepo {
  private readonly rows = new Map<string, Challenge>();
  async issue(appId: Challenge['appId'], channel: Challenge['channel'], p: Parameters<ChallengeRepo['issue']>[2]) {
    const k = challengeKey(appId, channel);
    const { result, next } = planIssue(this.rows.get(k) ?? null, appId, channel, p);
    if (next) this.rows.set(k, next);
    return result;
  }
  async beginAttempt(appId: string, channel: Challenge['channel'], now: Date): Promise<AttemptResult> {
    const c = this.rows.get(challengeKey(appId, channel));
    if (!c) return { state: 'none' };
    if (c.consumedAt) return { state: 'consumed' };
    if (c.expiresAt <= now) return { state: 'expired' };
    c.attempts += 1;
    if (c.attempts > c.maxAttempts) return { state: 'locked' };
    return { state: 'ok', codeHash: c.codeHash, attemptsLeft: c.maxAttempts - c.attempts };
  }
  async consume(appId: string, channel: Challenge['channel'], now: Date) {
    const c = this.rows.get(challengeKey(appId, channel));
    if (!c || c.consumedAt) return false;
    c.consumedAt = now;
    return true;
  }
}

class MemAdmins implements AdminUserRepo {
  private readonly rows = new Map<string, AdminUserRecord>();
  async create(u: AdminUserRecord) {
    for (const r of this.rows.values()) if (r.email === u.email) throw new DuplicateError('email');
    this.rows.set(u.id, copy(u));
  }
  async findByEmail(email: string) {
    for (const r of this.rows.values()) if (r.email === email) return copy(r);
    return null;
  }
  async findById(id: string) {
    const r = this.rows.get(id);
    return r ? copy(r) : null;
  }
  async patch(id: string, patch: Partial<AdminUserRecord>) {
    const r = this.rows.get(id);
    if (!r) return null;
    const next = { ...r, ...copy(patch), id: r.id };
    this.rows.set(id, next);
    return copy(next);
  }
  async incFailedLogins(id: string) {
    const r = this.rows.get(id);
    if (!r) return 0;
    r.failedLogins += 1;
    return r.failedLogins;
  }
}

class MemSessions implements SessionRepo {
  private readonly families = new Map<string, SessionFamily>();
  private readonly tokens = new Map<string, RefreshToken>();
  async createFamily(f: SessionFamily) {
    this.families.set(f.id, copy(f));
  }
  async getFamily(id: string) {
    const f = this.families.get(id);
    return f ? copy(f) : null;
  }
  async revokeFamily(id: string, now: Date, reason: string) {
    const f = this.families.get(id);
    if (f && !f.revokedAt) {
      f.revokedAt = now;
      f.revokedReason = reason;
    }
  }
  async revokeUserFamilies(userId: string, now: Date, reason: string) {
    let n = 0;
    for (const f of this.families.values()) {
      if (f.userId === userId && !f.revokedAt) {
        f.revokedAt = now;
        f.revokedReason = reason;
        n++;
      }
    }
    return n;
  }
  async insertToken(t: RefreshToken) {
    this.tokens.set(t.id, copy(t));
  }
  async findToken(tokenHash: string) {
    for (const t of this.tokens.values()) if (t.tokenHash === tokenHash) return copy(t);
    return null;
  }
  async markTokenUsed(id: string, now: Date) {
    const t = this.tokens.get(id);
    if (!t || t.usedAt) return false;
    t.usedAt = now;
    return true;
  }
}

class MemAudit implements AuditRepo {
  readonly rows: AuditEvent[] = [];
  async append(e: AuditEvent) {
    this.rows.push(copy(e));
  }
  async list(q: { limit: number; cursor?: string; action?: string }) {
    return pageOf(
      this.rows.filter((r) => !q.action || r.action === q.action),
      (r) => r.at,
      q.limit,
      q.cursor,
    );
  }
}

interface IdemRow {
  fingerprint: string;
  state: 'in_flight' | 'done';
  status?: number;
  body?: string;
  lockUntil: number;
  expiresAt: number;
}

class MemIdempotency implements IdempotencyRepo {
  private readonly rows = new Map<string, IdemRow>();
  async begin(key: string, fingerprint: string, now: Date, lockMs: number, ttlMs: number): Promise<IdempotencyBegin> {
    const t = now.getTime();
    const r = this.rows.get(key);
    if (!r || r.expiresAt <= t || (r.state === 'in_flight' && r.lockUntil <= t)) {
      this.rows.set(key, { fingerprint, state: 'in_flight', lockUntil: t + lockMs, expiresAt: t + ttlMs });
      return { kind: 'new' };
    }
    if (r.fingerprint !== fingerprint) return { kind: 'mismatch' };
    if (r.state === 'in_flight') return { kind: 'in_flight' };
    return { kind: 'replay', status: r.status ?? 200, body: r.body ?? '{}' };
  }
  async complete(key: string, status: number, body: string, now: Date, ttlMs: number) {
    const r = this.rows.get(key);
    if (r) Object.assign(r, { state: 'done', status, body, expiresAt: now.getTime() + ttlMs });
  }
  async abort(key: string) {
    this.rows.delete(key);
  }
  async claim(key: string, now: Date, ttlMs: number) {
    const k = `claim:${key}`;
    const r = this.rows.get(k);
    if (r && r.expiresAt > now.getTime()) return false;
    this.rows.set(k, { fingerprint: '', state: 'done', lockUntil: 0, expiresAt: now.getTime() + ttlMs });
    return true;
  }
}

export function createMemoryStore(): Store {
  return {
    applications: new MemApplications(),
    visits: new MemVisits(),
    challenges: new MemChallenges(),
    admins: new MemAdmins(),
    sessions: new MemSessions(),
    audit: new MemAudit(),
    idempotency: new MemIdempotency(),
    async ping() {},
    async close() {},
  };
}
