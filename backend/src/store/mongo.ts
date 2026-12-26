import { MongoClient, MongoServerError, type Collection, type Db, type Filter } from 'mongodb';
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

/**
 * MongoDB store, on the official driver. Every method that takes a lookup value
 * runs it through `str()` first, so an attacker-supplied object such as
 * {"$ne": ""} can never reach a query filter even if validation upstream failed.
 */

type Doc<T extends { id: string }> = Omit<T, 'id'> & { _id: string };

const str = (v: unknown): string => {
  if (typeof v !== 'string') throw new TypeError('query value must be a string');
  return v;
};

function toDoc<T extends { id: string }>(rec: T): Doc<T> {
  const { id, ...rest } = rec;
  return { _id: id, ...rest } as Doc<T>;
}
function fromDoc<T extends { id: string }>(doc: Doc<T>): T {
  const { _id, ...rest } = doc;
  return { id: _id, ...rest } as unknown as T;
}
function withoutId<T extends { id?: string }>(patch: T): Omit<T, 'id'> {
  const { id: _ignored, ...rest } = patch;
  return rest;
}

const isDup = (e: unknown): e is MongoServerError => e instanceof MongoServerError && e.code === 11000;

async function tallyOf<S extends string>(c: { aggregate<T extends object>(pipeline: object[]): { toArray(): Promise<T[]> } }): Promise<Tally<S>> {
  const rows = await c.aggregate<{ _id: S; count: number; changedAt: Date }>([
    { $match: { nameEnc: { $ne: '' } } }, // not the erased ones
    { $group: { _id: '$status', count: { $sum: 1 }, changedAt: { $max: '$updatedAt' } } },
  ]).toArray();
  return Object.fromEntries(rows.map(({ _id, count, changedAt }) => [_id, { count, changedAt }])) as Tally<S>;
}

class MongoApplications implements ApplicationRepo {
  constructor(private readonly c: Collection<Doc<ApplicationRecord>>) {}

  async insert(rec: ApplicationRecord) {
    try {
      await this.c.insertOne(toDoc(rec));
    } catch (e) {
      if (!isDup(e)) throw e;
      const kp = Object.keys(e.keyPattern ?? {});
      if (kp.includes('emailKey')) throw new DuplicateError('email');
      if (kp.includes('phoneKey')) throw new DuplicateError('phone');
      throw new DuplicateError(kp.includes('reference') ? 'reference' : 'id');
    }
  }
  async get(id: string) {
    const d = await this.c.findOne({ _id: str(id) });
    return d ? fromDoc<ApplicationRecord>(d) : null;
  }
  async findActiveByEmailKey(kind: ApplicationRecord['kind'], emailKey: string) {
    const d = await this.c.findOne({ kind: str(kind) as ApplicationRecord['kind'], emailKey: str(emailKey), isActive: true });
    return d ? fromDoc<ApplicationRecord>(d) : null;
  }
  async findActiveByPhoneKey(phoneKey: string) {
    const d = await this.c.findOne({ phoneKey: str(phoneKey), isActive: true });
    return d ? fromDoc<ApplicationRecord>(d) : null;
  }
  async findSimilarByName(nameKey: string, fuzzyKey: string, excludeId: string) {
    const docs = await this.c
      .find({ _id: { $ne: str(excludeId) }, $or: [{ nameKey: str(nameKey) }, { nameFuzzyKey: str(fuzzyKey) }] })
      .limit(5)
      .toArray();
    return docs.map((d) => fromDoc<ApplicationRecord>(d));
  }
  async patch(id: string, patch: Partial<ApplicationRecord>, ifStatus?: ApplicationRecord['status']) {
    try {
      const filter: Filter<Doc<ApplicationRecord>> = { _id: str(id) };
      if (ifStatus) filter.status = str(ifStatus) as ApplicationRecord['status'];
      const d = await this.c.findOneAndUpdate(filter, { $set: withoutId(patch) as Partial<Doc<ApplicationRecord>> }, { returnDocument: 'after' });
      return d ? fromDoc<ApplicationRecord>(d) : null;
    } catch (e) {
      if (isDup(e)) throw new DuplicateError(Object.keys(e.keyPattern ?? {}).includes('phoneKey') ? 'phone' : 'email');
      throw e;
    }
  }
  async list(q: ListQuery): Promise<Page<ApplicationRecord>> {
    const filter: Filter<Doc<ApplicationRecord>> = {};
    if (q.status) filter.status = str(q.status) as ApplicationRecord['status'];
    if (q.kind) filter.kind = str(q.kind) as ApplicationRecord['kind'];
    if (q.emailKey) filter.emailKey = str(q.emailKey);
    if (q.reference) filter.reference = str(q.reference);
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      filter.$or = [{ createdAt: { $lt: c.at } }, { createdAt: c.at, _id: { $lt: c.id } }];
    }
    const docs = await this.c
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(q.limit + 1)
      .toArray();
    const items = docs.slice(0, q.limit).map((d) => fromDoc<ApplicationRecord>(d));
    const last = items[items.length - 1];
    return { items, nextCursor: docs.length > q.limit && last ? encodeCursor(last.createdAt, last.id) : undefined };
  }
  async tally() {
    return tallyOf<ApplicationRecord['status']>(this.c);
  }
  async expirePending(before: Date, now: Date) {
    const r = await this.c.updateMany(
      { status: 'pending_verification', createdAt: { $lt: before } },
      { $set: { status: 'expired', isActive: false, updatedAt: now } },
    );
    return r.modifiedCount;
  }
  async anonymise(id: string, now: Date) {
    const r = await this.c.updateOne(
      { _id: str(id) },
      {
        $set: { nameEnc: '', emailEnc: '', emailKey: `erased:${id}`, nameKey: `erased:${id}`, nameFuzzyKey: `erased:${id}`, isActive: false, updatedAt: now },
        $unset: { phoneEnc: '', messageEnc: '', notesEnc: '', phoneKey: '' },
      },
    );
    return r.matchedCount === 1;
  }
}

class MongoVisits implements VisitRepo {
  constructor(private readonly c: Collection<Doc<VisitRecord>>) {}

  async insert(rec: VisitRecord) {
    try {
      await this.c.insertOne(toDoc(rec));
    } catch (e) {
      if (!isDup(e)) throw e;
      throw new DuplicateError(Object.keys(e.keyPattern ?? {}).includes('reference') ? 'reference' : 'id');
    }
  }
  async get(id: string) {
    const d = await this.c.findOne({ _id: str(id) });
    return d ? fromDoc<VisitRecord>(d) : null;
  }
  async patch(id: string, patch: Partial<VisitRecord>, ifStatus?: VisitRecord['status']) {
    const filter: Filter<Doc<VisitRecord>> = { _id: str(id) };
    if (ifStatus) filter.status = str(ifStatus) as VisitRecord['status'];
    const d = await this.c.findOneAndUpdate(filter, { $set: withoutId(patch) as Partial<Doc<VisitRecord>> }, { returnDocument: 'after' });
    return d ? fromDoc<VisitRecord>(d) : null;
  }
  async list(q: VisitQuery): Promise<Page<VisitRecord>> {
    const filter: Filter<Doc<VisitRecord>> = {};
    if (q.status) filter.status = str(q.status) as VisitRecord['status'];
    if (q.day) filter.day = str(q.day);
    if (q.emailKey) filter.emailKey = str(q.emailKey);
    if (q.reference) filter.reference = str(q.reference);
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      filter.$or = [{ createdAt: { $lt: c.at } }, { createdAt: c.at, _id: { $lt: c.id } }];
    }
    const docs = await this.c
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(q.limit + 1)
      .toArray();
    const items = docs.slice(0, q.limit).map((d) => fromDoc<VisitRecord>(d));
    const last = items[items.length - 1];
    return { items, nextCursor: docs.length > q.limit && last ? encodeCursor(last.createdAt, last.id) : undefined };
  }
  async tally() {
    return tallyOf<VisitRecord['status']>(this.c);
  }
  async anonymise(id: string, now: Date) {
    const r = await this.c.updateOne(
      { _id: str(id) },
      { $set: { nameEnc: '', emailEnc: '', emailKey: `erased:${id}`, updatedAt: now }, $unset: { phoneEnc: '', noteEnc: '', notesEnc: '' } },
    );
    return r.matchedCount === 1;
  }
}

type ChallengeDoc = Challenge & { _id: string };

class MongoChallenges implements ChallengeRepo {
  constructor(private readonly c: Collection<ChallengeDoc>) {}

  async issue(appId: string, channel: Challenge['channel'], p: Parameters<ChallengeRepo['issue']>[2]) {
    const key = challengeKey(str(appId), channel);
    const existing = await this.c.findOne({ _id: key });
    const { result, next } = planIssue(existing, appId, channel, p);
    if (!next) return result;
    const doc: ChallengeDoc = { _id: key, ...next };
    try {
      if (existing) {
        // Compare-and-swap on `rev`: if two requests race, exactly one wins.
        const r = await this.c.replaceOne({ _id: key, rev: existing.rev }, doc);
        if (r.matchedCount === 0) return { ok: false, reason: 'cooldown', retryAfterSec: 1 } as const;
      } else {
        await this.c.insertOne(doc);
      }
    } catch (e) {
      if (isDup(e)) return { ok: false, reason: 'cooldown', retryAfterSec: 1 } as const;
      throw e;
    }
    return result;
  }
  async beginAttempt(appId: string, channel: Challenge['channel'], now: Date): Promise<AttemptResult> {
    const key = challengeKey(str(appId), channel);
    // One atomic increment: parallel guesses cannot slip past the attempt cap.
    const hit = await this.c.findOneAndUpdate(
      { _id: key, consumedAt: { $exists: false }, expiresAt: { $gt: now } },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' },
    );
    if (hit) {
      return hit.attempts > hit.maxAttempts ? { state: 'locked' } : { state: 'ok', codeHash: hit.codeHash, attemptsLeft: hit.maxAttempts - hit.attempts };
    }
    const doc = await this.c.findOne({ _id: key });
    if (!doc) return { state: 'none' };
    return doc.consumedAt ? { state: 'consumed' } : { state: 'expired' };
  }
  async consume(appId: string, channel: Challenge['channel'], now: Date) {
    const r = await this.c.updateOne({ _id: challengeKey(str(appId), channel), consumedAt: { $exists: false } }, { $set: { consumedAt: now } });
    return r.modifiedCount === 1;
  }
}

class MongoAdmins implements AdminUserRepo {
  constructor(private readonly c: Collection<Doc<AdminUserRecord>>) {}
  async create(u: AdminUserRecord) {
    try {
      await this.c.insertOne(toDoc(u));
    } catch (e) {
      if (isDup(e)) throw new DuplicateError('email');
      throw e;
    }
  }
  async findByEmail(email: string) {
    const d = await this.c.findOne({ email: str(email) });
    return d ? fromDoc<AdminUserRecord>(d) : null;
  }
  async findById(id: string) {
    const d = await this.c.findOne({ _id: str(id) });
    return d ? fromDoc<AdminUserRecord>(d) : null;
  }
  async patch(id: string, patch: Partial<AdminUserRecord>) {
    const set: Record<string, unknown> = {};
    const unset: Record<string, ''> = {};
    for (const [k, v] of Object.entries(withoutId(patch))) (v === undefined ? (unset[k] = '') : (set[k] = v));
    const update: Record<string, unknown> = {};
    if (Object.keys(set).length) update.$set = set;
    if (Object.keys(unset).length) update.$unset = unset;
    if (!Object.keys(update).length) return this.findById(id);
    const d = await this.c.findOneAndUpdate({ _id: str(id) }, update, { returnDocument: 'after' });
    return d ? fromDoc<AdminUserRecord>(d) : null;
  }
  async incFailedLogins(id: string) {
    const d = await this.c.findOneAndUpdate({ _id: str(id) }, { $inc: { failedLogins: 1 } }, { returnDocument: 'after' });
    return d?.failedLogins ?? 0;
  }
}

class MongoSessions implements SessionRepo {
  constructor(
    private readonly families: Collection<Doc<SessionFamily>>,
    private readonly tokens: Collection<Doc<RefreshToken>>,
  ) {}
  async createFamily(f: SessionFamily) {
    await this.families.insertOne(toDoc(f));
  }
  async getFamily(id: string) {
    const d = await this.families.findOne({ _id: str(id) });
    return d ? fromDoc<SessionFamily>(d) : null;
  }
  async revokeFamily(id: string, now: Date, reason: string) {
    await this.families.updateOne({ _id: str(id), revokedAt: { $exists: false } } as Filter<Doc<SessionFamily>>, { $set: { revokedAt: now, revokedReason: reason } });
  }
  async revokeUserFamilies(userId: string, now: Date, reason: string) {
    const r = await this.families.updateMany({ userId: str(userId), revokedAt: { $exists: false } } as Filter<Doc<SessionFamily>>, { $set: { revokedAt: now, revokedReason: reason } });
    return r.modifiedCount;
  }
  async insertToken(t: RefreshToken) {
    await this.tokens.insertOne(toDoc(t));
  }
  async findToken(tokenHash: string) {
    const d = await this.tokens.findOne({ tokenHash: str(tokenHash) });
    return d ? fromDoc<RefreshToken>(d) : null;
  }
  async markTokenUsed(id: string, now: Date) {
    const r = await this.tokens.updateOne({ _id: str(id), usedAt: { $exists: false } } as Filter<Doc<RefreshToken>>, { $set: { usedAt: now } });
    return r.modifiedCount === 1;
  }
}

class MongoAudit implements AuditRepo {
  constructor(private readonly c: Collection<Doc<AuditEvent>>) {}
  async append(e: AuditEvent) {
    await this.c.insertOne(toDoc(e));
  }
  async list(q: { limit: number; cursor?: string; action?: string }): Promise<Page<AuditEvent>> {
    const filter: Filter<Doc<AuditEvent>> = {};
    if (q.action) filter.action = str(q.action);
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      filter.$or = [{ at: { $lt: c.at } }, { at: c.at, _id: { $lt: c.id } }];
    }
    const docs = await this.c
      .find(filter)
      .sort({ at: -1, _id: -1 })
      .limit(q.limit + 1)
      .toArray();
    const items = docs.slice(0, q.limit).map((d) => fromDoc<AuditEvent>(d));
    const last = items[items.length - 1];
    return { items, nextCursor: docs.length > q.limit && last ? encodeCursor(last.at, last.id) : undefined };
  }
}

interface IdemDoc {
  _id: string;
  fingerprint: string;
  state: 'in_flight' | 'done';
  status?: number;
  body?: string;
  lockUntil: Date;
  expiresAt: Date;
}

class MongoIdempotency implements IdempotencyRepo {
  constructor(private readonly c: Collection<IdemDoc>) {}

  async begin(key: string, fingerprint: string, now: Date, lockMs: number, ttlMs: number): Promise<IdempotencyBegin> {
    const k = str(key);
    const fresh = { fingerprint, state: 'in_flight' as const, lockUntil: new Date(now.getTime() + lockMs), expiresAt: new Date(now.getTime() + ttlMs) };
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.c.insertOne({ _id: k, ...fresh });
        return { kind: 'new' };
      } catch (e) {
        if (!isDup(e)) throw e;
      }
      // Someone holds it. Take over only if it has expired or its lock went stale.
      const taken = await this.c.findOneAndUpdate(
        { _id: k, $or: [{ expiresAt: { $lte: now } }, { state: 'in_flight', lockUntil: { $lte: now } }] },
        { $set: fresh, $unset: { status: '', body: '' } },
        { returnDocument: 'after' },
      );
      if (taken) return { kind: 'new' };
      const r = await this.c.findOne({ _id: k });
      if (!r) continue; // it vanished (TTL sweep) between calls: try to claim again
      if (r.fingerprint !== fingerprint) return { kind: 'mismatch' };
      if (r.state === 'in_flight') return { kind: 'in_flight' };
      return { kind: 'replay', status: r.status ?? 200, body: r.body ?? '{}' };
    }
    return { kind: 'in_flight' };
  }
  async complete(key: string, status: number, body: string, now: Date, ttlMs: number) {
    await this.c.updateOne({ _id: str(key) }, { $set: { state: 'done', status, body, expiresAt: new Date(now.getTime() + ttlMs) } });
  }
  async abort(key: string) {
    await this.c.deleteOne({ _id: str(key) });
  }
  async claim(key: string, now: Date, ttlMs: number) {
    const k = `claim:${str(key)}`;
    const expiresAt = new Date(now.getTime() + ttlMs);
    try {
      await this.c.insertOne({ _id: k, fingerprint: '', state: 'done', lockUntil: now, expiresAt });
      return true;
    } catch (e) {
      if (!isDup(e)) throw e;
    }
    const r = await this.c.findOneAndUpdate({ _id: k, expiresAt: { $lte: now } }, { $set: { expiresAt } });
    return r !== null;
  }
}

export async function ensureIndexes(db: Db): Promise<void> {
  const apps = db.collection('applications');
  await apps.createIndexes([
    { key: { kind: 1, emailKey: 1 }, name: 'uniq_active_email', unique: true, partialFilterExpression: { isActive: true } },
    { key: { phoneKey: 1 }, name: 'uniq_active_phone', unique: true, partialFilterExpression: { isActive: true, phoneKey: { $exists: true } } },
    { key: { reference: 1 }, name: 'uniq_reference', unique: true },
    { key: { nameKey: 1 }, name: 'by_name' },
    { key: { nameFuzzyKey: 1 }, name: 'by_name_fuzzy' },
    { key: { status: 1, createdAt: -1 }, name: 'by_status' },
    { key: { createdAt: -1, _id: -1 }, name: 'by_created' },
  ]);
  await db.collection('visits').createIndexes([
    { key: { reference: 1 }, name: 'uniq_reference', unique: true },
    { key: { emailKey: 1 }, name: 'by_email' },
    { key: { status: 1, createdAt: -1 }, name: 'by_status' },
    { key: { day: 1, createdAt: -1 }, name: 'by_day' },
    { key: { createdAt: -1, _id: -1 }, name: 'by_created' },
  ]);
  await db.collection('challenges').createIndex({ expiresAt: 1 }, { name: 'ttl_challenge', expireAfterSeconds: 86_400 });
  await db.collection('admins').createIndex({ email: 1 }, { name: 'uniq_admin_email', unique: true });
  await db.collection('session_families').createIndexes([
    { key: { userId: 1 }, name: 'by_user' },
    { key: { absoluteExpiresAt: 1 }, name: 'ttl_family', expireAfterSeconds: 7 * 86_400 },
  ]);
  await db.collection('refresh_tokens').createIndexes([
    { key: { tokenHash: 1 }, name: 'uniq_token_hash', unique: true },
    { key: { expiresAt: 1 }, name: 'ttl_token', expireAfterSeconds: 86_400 },
  ]);
  await db.collection('audit').createIndexes([
    { key: { at: -1, _id: -1 }, name: 'by_time' },
    { key: { action: 1, at: -1 }, name: 'by_action' },
  ]);
  await db.collection('idempotency').createIndex({ expiresAt: 1 }, { name: 'ttl_idem', expireAfterSeconds: 0 });
}

export async function createMongoStore(uri: string, dbName?: string): Promise<Store> {
  const client = new MongoClient(uri, { ignoreUndefined: true, serverSelectionTimeoutMS: 5000, retryWrites: true, appName: 'ossa-api' });
  await client.connect();
  const db = client.db(dbName);
  await ensureIndexes(db);
  return {
    applications: new MongoApplications(db.collection('applications')),
    visits: new MongoVisits(db.collection('visits')),
    challenges: new MongoChallenges(db.collection('challenges')),
    admins: new MongoAdmins(db.collection('admins')),
    sessions: new MongoSessions(db.collection('session_families'), db.collection('refresh_tokens')),
    audit: new MongoAudit(db.collection('audit')),
    idempotency: new MongoIdempotency(db.collection('idempotency')),
    async ping() {
      await db.command({ ping: 1 });
    },
    async close() {
      await client.close();
    },
  };
}
