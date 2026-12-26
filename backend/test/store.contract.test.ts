/**
 * One behavioural contract, run against every store implementation.
 *
 *   npm test                                  runs it on the in-memory store
 *   MONGO_URI=mongodb://… npm run test:mongo  also runs it on MongoDB
 *
 * The MongoDB run uses a throwaway database named ossa_contract_<random> and
 * drops it afterwards. Point it at a disposable server, never production.
 */
import { MongoClient } from 'mongodb';
import { afterAll, describe, expect, it } from 'vitest';
import { DuplicateError } from '../src/lib/errors.js';
import { createMemoryStore } from '../src/store/memory.js';
import { createMongoStore } from '../src/store/mongo.js';
import type { ApplicationRecord, Store, VisitRecord } from '../src/store/types.js';

interface Made {
  store: Store;
  cleanup: () => Promise<void>;
}
const impls: Array<[string, () => Promise<Made>]> = [['memory', async () => ({ store: createMemoryStore(), cleanup: async () => undefined })]];

const MONGO_URI = process.env.MONGO_URI;
if (MONGO_URI) {
  impls.push([
    'mongodb',
    async () => {
      const name = `ossa_contract_${Math.random().toString(36).slice(2, 10)}`;
      const store = await createMongoStore(MONGO_URI, name);
      return {
        store,
        cleanup: async () => {
          await store.close();
          const c = new MongoClient(MONGO_URI);
          await c.connect();
          await c.db(name).dropDatabase();
          await c.close();
        },
      };
    },
  ]);
}

let n = 0;
const T0 = new Date('2026-03-01T12:00:00Z');
const at = (ms: number) => new Date(T0.getTime() + ms);

function visit(over: Partial<VisitRecord> = {}): VisitRecord {
  n += 1;
  return {
    id: `vis_${n.toString().padStart(6, '0')}`,
    reference: `VISIT-${n.toString().padStart(4, '0')}-ABCD`,
    status: 'requested',
    nameEnc: 'v1.n',
    emailEnc: 'v1.e',
    noteEnc: 'v1.note',
    emailKey: `ek_${n}`,
    day: '2026-03-03',
    time: 'morning',
    interests: ['strength'],
    flags: [],
    ipHash: 'ip',
    uaHash: 'ua',
    createdAt: T0,
    updatedAt: T0,
    ...over,
  };
}

function rec(over: Partial<ApplicationRecord> = {}): ApplicationRecord {
  n += 1;
  return {
    id: `app_${n.toString().padStart(6, '0')}${Math.random().toString(36).slice(2, 8)}`,
    reference: `OSSA-${n.toString().padStart(4, '0')}-ABCD`,
    kind: 'application',
    status: 'pending_verification',
    isActive: true,
    nameEnc: 'v1.n',
    emailEnc: 'v1.e',
    phoneEnc: undefined,
    emailKey: `ek_${n}`,
    phoneKey: undefined,
    nameKey: `nk_${n}`,
    nameFuzzyKey: `fk_${n}`,
    emailDomain: 'example.com',
    programmes: [],
    verifyTokenHash: 'hash',
    requiresPhone: false,
    flags: [],
    duplicateOf: [],
    consentAt: T0,
    consentVersion: '2026-01',
    ipHash: 'ip',
    uaHash: 'ua',
    createdAt: T0,
    updatedAt: T0,
    ...over,
  };
}

const challengeParams = (now: Date, over: Partial<{ maxAttempts: number; cooldownMs: number; maxSendsPerHour: number; codeHash: string; ttlMs: number }> = {}) => ({
  codeHash: over.codeHash ?? 'h1',
  expiresAt: new Date(now.getTime() + (over.ttlMs ?? 600_000)),
  maxAttempts: over.maxAttempts ?? 5,
  now,
  cooldownMs: over.cooldownMs ?? 60_000,
  maxSendsPerHour: over.maxSendsPerHour ?? 3,
});

describe.each(impls)('store contract: %s', (_name, make) => {
  let made: Made;
  const fresh = async (): Promise<Store> => {
    if (made) await made.cleanup();
    made = await make();
    return made.store;
  };
  afterAll(async () => made?.cleanup());

  describe('applications', () => {
    it('round-trips a record, including dates and optional fields', async () => {
      const s = await fresh();
      const r = rec({ phoneEnc: 'v1.p', phoneKey: 'pk1', tier: 'residence', programmes: ['robur'], flags: ['contains_link'], submittedAt: at(5) });
      await s.applications.insert(r);
      const got = (await s.applications.get(r.id))!;
      expect(got).toMatchObject({ id: r.id, tier: 'residence', programmes: ['robur'], flags: ['contains_link'], phoneKey: 'pk1' });
      expect(got.createdAt).toEqual(T0);
      expect(got.submittedAt).toEqual(at(5));
      expect(await s.applications.get('app_missing')).toBeNull();
    });

    it('refuses a second active record for the same email, per kind', async () => {
      const s = await fresh();
      await s.applications.insert(rec({ emailKey: 'same' }));
      await expect(s.applications.insert(rec({ emailKey: 'same' }))).rejects.toMatchObject({ field: 'email' });
      await expect(s.applications.insert(rec({ emailKey: 'same' }))).rejects.toBeInstanceOf(DuplicateError);
      await s.applications.insert(rec({ emailKey: 'same', kind: 'viewing' })); // a viewing and an application may share a mailbox
    });

    it('refuses a second active record for the same phone', async () => {
      const s = await fresh();
      await s.applications.insert(rec({ phoneKey: 'ph' }));
      await expect(s.applications.insert(rec({ phoneKey: 'ph' }))).rejects.toMatchObject({ field: 'phone' });
      await s.applications.insert(rec()); // no phone: unlimited
      await s.applications.insert(rec());
    });

    it('lets an inactive record release its email and phone', async () => {
      const s = await fresh();
      const a = rec({ emailKey: 'e1', phoneKey: 'p1' });
      await s.applications.insert(a);
      await s.applications.patch(a.id, { status: 'declined', isActive: false });
      await s.applications.insert(rec({ emailKey: 'e1', phoneKey: 'p1' }));
      await s.applications.insert(rec({ emailKey: 'e1', phoneKey: 'p2', isActive: false })); // inactive inserts never conflict
    });

    it('is race-safe: of many simultaneous inserts for one email exactly one wins', async () => {
      const s = await fresh();
      const results = await Promise.allSettled(Array.from({ length: 12 }, () => s.applications.insert(rec({ emailKey: 'race' }))));
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of results) if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(DuplicateError);
    });

    it('finds active records by email and phone key, and ignores inactive ones', async () => {
      const s = await fresh();
      const a = rec({ emailKey: 'fe', phoneKey: 'fp' });
      await s.applications.insert(a);
      expect((await s.applications.findActiveByEmailKey('application', 'fe'))?.id).toBe(a.id);
      expect(await s.applications.findActiveByEmailKey('viewing', 'fe')).toBeNull();
      expect((await s.applications.findActiveByPhoneKey('fp'))?.id).toBe(a.id);
      await s.applications.patch(a.id, { isActive: false, status: 'declined' });
      expect(await s.applications.findActiveByEmailKey('application', 'fe')).toBeNull();
      expect(await s.applications.findActiveByPhoneKey('fp')).toBeNull();
    });

    it('patches atomically with compare-and-set on status', async () => {
      const s = await fresh();
      const a = rec();
      await s.applications.insert(a);
      expect((await s.applications.patch(a.id, { status: 'submitted' }, 'pending_verification'))?.status).toBe('submitted');
      expect(await s.applications.patch(a.id, { status: 'in_review' }, 'pending_verification')).toBeNull();
      expect((await s.applications.get(a.id))?.status).toBe('submitted');
      expect(await s.applications.patch('app_missing', { status: 'declined' })).toBeNull();
      const wins = await Promise.all(Array.from({ length: 10 }, () => s.applications.patch(a.id, { status: 'accepted' }, 'submitted')));
      expect(wins.filter(Boolean)).toHaveLength(1);
    });

    it('never lets a patch change the id', async () => {
      const s = await fresh();
      const a = rec();
      await s.applications.insert(a);
      await s.applications.patch(a.id, { id: 'app_hijack', updatedAt: at(9) } as Partial<ApplicationRecord>);
      expect(await s.applications.get('app_hijack')).toBeNull();
      expect((await s.applications.get(a.id))?.updatedAt).toEqual(at(9));
    });

    it('expires only old pending records and frees them', async () => {
      const s = await fresh();
      const old = rec({ createdAt: at(-48 * 3_600_000), emailKey: 'old' });
      const young = rec({ createdAt: at(-1_000), emailKey: 'young' });
      const done = rec({ createdAt: at(-48 * 3_600_000), status: 'submitted', emailKey: 'done' });
      for (const r of [old, young, done]) await s.applications.insert(r);
      expect(await s.applications.expirePending(at(-24 * 3_600_000), T0)).toBe(1);
      expect((await s.applications.get(old.id))).toMatchObject({ status: 'expired', isActive: false });
      expect((await s.applications.get(young.id))?.status).toBe('pending_verification');
      expect((await s.applications.get(done.id))?.status).toBe('submitted');
      await s.applications.insert(rec({ emailKey: 'old' }));
    });

    it('anonymises: removes personal data, keeps the row, is idempotent', async () => {
      const s = await fresh();
      const a = rec({ phoneEnc: 'v1.p', phoneKey: 'pk', messageEnc: 'v1.m', notesEnc: 'v1.n', status: 'submitted', tier: 'patron' });
      await s.applications.insert(a);
      expect(await s.applications.anonymise(a.id, at(10))).toBe(true);
      const got = (await s.applications.get(a.id))!;
      expect(got.nameEnc ?? '').toBe('');
      expect(got.emailEnc ?? '').toBe('');
      expect(got.phoneEnc).toBeFalsy();
      expect(got.messageEnc).toBeFalsy();
      expect(got.notesEnc).toBeFalsy();
      expect(got.isActive).toBe(false);
      expect(got.tier).toBe('patron');
      expect(await s.applications.findActiveByEmailKey('application', a.emailKey)).toBeNull();
      expect(await s.applications.anonymise(a.id, at(11))).toBe(true);
      expect(await s.applications.anonymise('app_missing', at(11))).toBe(false);
      await s.applications.insert(rec({ emailKey: a.emailKey, phoneKey: 'pk' }));
    });

    it('lists newest first, filters, and pages without gaps or repeats', async () => {
      const s = await fresh();
      const all: ApplicationRecord[] = [];
      for (let i = 0; i < 7; i++) {
        const r = rec({ createdAt: at(i * 1000), status: i % 2 ? 'submitted' : 'pending_verification', kind: i === 6 ? 'viewing' : 'application', emailKey: `l${i}` });
        all.push(r);
        await s.applications.insert(r);
      }
      const seen: string[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 10; page++) {
        const p = await s.applications.list({ limit: 3, cursor });
        seen.push(...p.items.map((x) => x.id));
        cursor = p.nextCursor;
        if (!cursor) break;
      }
      expect(seen).toHaveLength(7);
      expect(new Set(seen).size).toBe(7);
      expect(seen[0]).toBe(all[6]!.id);
      expect(seen[6]).toBe(all[0]!.id);
      expect((await s.applications.list({ limit: 50, status: 'submitted' })).items).toHaveLength(3);
      expect((await s.applications.list({ limit: 50, kind: 'viewing' })).items).toHaveLength(1);
      expect((await s.applications.list({ limit: 50, emailKey: 'l2' })).items.map((x) => x.id)).toEqual([all[2]!.id]);
      expect((await s.applications.list({ limit: 50, reference: all[4]!.reference })).items.map((x) => x.id)).toEqual([all[4]!.id]);
      expect((await s.applications.list({ limit: 50, status: 'declined' })).items).toEqual([]);
      expect((await s.applications.list({ limit: 2 })).nextCursor).toBeTruthy();
      expect((await s.applications.list({ limit: 50 })).nextCursor).toBeUndefined();
    });

    it('treats operator-looking strings as plain values, never as queries', async () => {
      const s = await fresh();
      await s.applications.insert(rec({ emailKey: 'real' }));
      expect(await s.applications.findActiveByEmailKey('application', '{"$ne":""}')).toBeNull();
      expect((await s.applications.list({ limit: 10, emailKey: '$ne' })).items).toEqual([]);
      expect(await s.applications.get('{"$ne":null}')).toBeNull();
      await expect(s.applications.list({ limit: 10, cursor: '$gt' })).rejects.toMatchObject({ status: 400, code: 'bad_cursor' });
    });

    it('finds similar names by exact or fuzzy key, excluding itself', async () => {
      const s = await fresh();
      const a = rec({ nameKey: 'n1', nameFuzzyKey: 'f1', emailKey: 'sa' });
      const b = rec({ nameKey: 'n2', nameFuzzyKey: 'f1', emailKey: 'sb' });
      const c = rec({ nameKey: 'n3', nameFuzzyKey: 'f3', emailKey: 'sc' });
      for (const r of [a, b, c]) await s.applications.insert(r);
      expect((await s.applications.findSimilarByName('n2', 'f1', b.id)).map((x) => x.id)).toEqual([a.id]);
      expect(await s.applications.findSimilarByName('zz', 'zz', '')).toEqual([]);
    });
  });

  describe('visits', () => {
    it('stores, reads back, and refuses a repeated id or reference', async () => {
      const s = made.store;
      const v = visit({ phoneEnc: 'v1.p', membership: 'club' });
      await s.visits.insert(v);
      expect(await s.visits.get(v.id)).toMatchObject({ id: v.id, day: '2026-03-03', interests: ['strength'], membership: 'club', createdAt: T0 });
      expect(await s.visits.get('vis_nobody')).toBeNull();
      await expect(s.visits.insert(visit({ reference: v.reference }))).rejects.toMatchObject({ field: 'reference' });
      await expect(s.visits.insert(visit({ id: v.id }))).rejects.toMatchObject({ field: 'id' });
    });

    it('patches only while the status still matches', async () => {
      const s = made.store;
      const v = visit();
      await s.visits.insert(v);
      const race = await Promise.all([s.visits.patch(v.id, { status: 'confirmed' }, 'requested'), s.visits.patch(v.id, { status: 'declined' }, 'requested')]);
      expect(race.filter(Boolean)).toHaveLength(1);
    });

    it('lists newest first with filters and a stable cursor', async () => {
      const s = made.store;
      const rows = [0, 1, 2].map((i) => visit({ day: '2026-04-01', createdAt: at(i * 1000) }));
      for (const r of rows) await s.visits.insert(r);
      const p1 = await s.visits.list({ day: '2026-04-01', limit: 2 });
      expect(p1.items.map((x) => x.id)).toEqual([rows[2]!.id, rows[1]!.id]);
      const p2 = await s.visits.list({ day: '2026-04-01', limit: 2, cursor: p1.nextCursor });
      expect(p2.items.map((x) => x.id)).toEqual([rows[0]!.id]);
      expect(p2.nextCursor).toBeUndefined();
      expect((await s.visits.list({ emailKey: rows[1]!.emailKey, limit: 5 })).items).toHaveLength(1);
      expect((await s.visits.list({ reference: rows[1]!.reference, status: 'confirmed', limit: 5 })).items).toHaveLength(0);
    });

    it('counts by status and says when something last changed, without the erased ones', async () => {
      const s = made.store;
      const before = (await s.visits.tally()).declined?.count ?? 0;
      const [a, b, c] = [1, 2, 3].map((i) => visit({ status: 'declined', updatedAt: at(i * 1000) }));
      for (const v of [a!, b!, c!]) await s.visits.insert(v);
      expect((await s.visits.tally()).declined!.count).toBe(before + 3);
      await s.visits.patch(a!.id, { status: 'requested', updatedAt: at(9e9) });
      await s.visits.anonymise(b!.id, at(9e9));
      const now = await s.visits.tally();
      expect(now.declined!.count).toBe(before + 1);
      expect(now.requested!.changedAt).toEqual(at(9e9));
      expect(Object.values(await s.applications.tally()).every((t) => t.count > 0)).toBe(true);
    });

    it('erases personal data but keeps the row', async () => {
      const s = made.store;
      const v = visit({ phoneEnc: 'v1.p', notesEnc: 'v1.s' });
      await s.visits.insert(v);
      expect(await s.visits.anonymise(v.id, at(5))).toBe(true);
      const after = (await s.visits.get(v.id))!;
      expect(after).toMatchObject({ nameEnc: '', emailEnc: '', reference: v.reference });
      expect(after.phoneEnc ?? after.noteEnc ?? after.notesEnc).toBeUndefined();
      expect(await s.visits.anonymise('vis_nobody', at(5))).toBe(false);
    });
  });

  describe('challenges (one-time codes)', () => {
    const KEY = ['app_c1', 'email'] as const;

    it('issues a code, then enforces the resend cooldown and the hourly cap', async () => {
      const s = await fresh();
      expect(await s.challenges.issue(...KEY, challengeParams(T0))).toEqual({ ok: true });
      const soon = await s.challenges.issue(...KEY, challengeParams(at(10_000)));
      expect(soon).toMatchObject({ ok: false, reason: 'cooldown' });
      if (!soon.ok) expect(soon.retryAfterSec).toBeGreaterThan(40);
      expect((await s.challenges.issue(...KEY, challengeParams(at(61_000)))).ok).toBe(true);
      expect((await s.challenges.issue(...KEY, challengeParams(at(122_000)))).ok).toBe(true);
      const capped = await s.challenges.issue(...KEY, challengeParams(at(183_000)));
      expect(capped).toMatchObject({ ok: false, reason: 'too_many' });
      expect((await s.challenges.issue(...KEY, challengeParams(at(3_700_000)))).ok).toBe(true); // a new hour
    });

    it('keeps channels and applications separate', async () => {
      const s = await fresh();
      await s.challenges.issue('app_a', 'email', challengeParams(T0, { codeHash: 'A' }));
      await s.challenges.issue('app_a', 'phone', challengeParams(T0, { codeHash: 'B' }));
      await s.challenges.issue('app_b', 'email', challengeParams(T0, { codeHash: 'C' }));
      expect(await s.challenges.beginAttempt('app_a', 'email', T0)).toMatchObject({ state: 'ok', codeHash: 'A' });
      expect(await s.challenges.beginAttempt('app_a', 'phone', T0)).toMatchObject({ state: 'ok', codeHash: 'B' });
      expect(await s.challenges.beginAttempt('app_b', 'email', T0)).toMatchObject({ state: 'ok', codeHash: 'C' });
    });

    it('counts every guess and locks at the limit, even for the correct code afterwards', async () => {
      const s = await fresh();
      await s.challenges.issue(...KEY, challengeParams(T0, { maxAttempts: 3 }));
      for (let i = 0; i < 3; i++) expect(await s.challenges.beginAttempt(...KEY, at(1000))).toMatchObject({ state: 'ok' });
      expect((await s.challenges.beginAttempt(...KEY, at(1000))).state).toBe('locked');
      expect((await s.challenges.beginAttempt(...KEY, at(1000))).state).toBe('locked');
    });

    it('is race-safe: concurrent guesses can never exceed the attempt limit', async () => {
      const s = await fresh();
      await s.challenges.issue(...KEY, challengeParams(T0, { maxAttempts: 5 }));
      const states = await Promise.all(Array.from({ length: 30 }, () => s.challenges.beginAttempt(...KEY, at(1000))));
      expect(states.filter((x) => x.state === 'ok')).toHaveLength(5);
      expect(states.filter((x) => x.state === 'locked')).toHaveLength(25);
    });

    it('reports expired, none and consumed', async () => {
      const s = await fresh();
      expect((await s.challenges.beginAttempt('app_zz', 'email', T0)).state).toBe('none');
      await s.challenges.issue(...KEY, challengeParams(T0, { ttlMs: 1000 }));
      expect((await s.challenges.beginAttempt(...KEY, at(2000))).state).toBe('expired');
      await s.challenges.issue(...KEY, challengeParams(at(70_000)));
      expect(await s.challenges.consume(...KEY, at(71_000))).toBe(true);
      expect(await s.challenges.consume(...KEY, at(71_000))).toBe(false);
      expect((await s.challenges.beginAttempt(...KEY, at(72_000))).state).toBe('consumed');
    });

    it('consumes exactly once under concurrency', async () => {
      const s = await fresh();
      await s.challenges.issue(...KEY, challengeParams(T0));
      const r = await Promise.all(Array.from({ length: 12 }, () => s.challenges.consume(...KEY, at(1000))));
      expect(r.filter(Boolean)).toHaveLength(1);
    });

    it('a new code replaces the old one and resets the attempt counter', async () => {
      const s = await fresh();
      await s.challenges.issue(...KEY, challengeParams(T0, { maxAttempts: 2, codeHash: 'old' }));
      await s.challenges.beginAttempt(...KEY, at(1000));
      await s.challenges.beginAttempt(...KEY, at(1000));
      expect((await s.challenges.beginAttempt(...KEY, at(1000))).state).toBe('locked');
      await s.challenges.issue(...KEY, challengeParams(at(61_000), { maxAttempts: 2, codeHash: 'new' }));
      expect(await s.challenges.beginAttempt(...KEY, at(62_000))).toMatchObject({ state: 'ok', codeHash: 'new' });
    });
  });

  describe('staff accounts and sessions', () => {
    const admin = (over: Record<string, unknown> = {}) => ({
      id: `adm_${++n}`, email: `s${n}@ossa.test`, passwordHash: 'x', role: 'admin' as const, disabled: false, failedLogins: 0, mfaEnabled: false, recoveryHashes: [], passwordChangedAt: T0, createdAt: T0, ...over,
    });

    it('creates, finds, and enforces a unique email', async () => {
      const s = await fresh();
      const a = admin({ email: 'one@ossa.test' });
      await s.admins.create(a);
      expect((await s.admins.findByEmail('one@ossa.test'))?.id).toBe(a.id);
      expect((await s.admins.findById(a.id))?.email).toBe('one@ossa.test');
      expect(await s.admins.findByEmail('missing@ossa.test')).toBeNull();
      await expect(s.admins.create(admin({ email: 'one@ossa.test' }))).rejects.toBeDefined();
    });

    it('patches fields, and `undefined` removes a field', async () => {
      const s = await fresh();
      const a = admin();
      await s.admins.create(a);
      await s.admins.patch(a.id, { lockedUntil: at(5000), mfaLastStep: 7, recoveryHashes: ['h1', 'h2'] });
      expect(await s.admins.findById(a.id)).toMatchObject({ lockedUntil: at(5000), mfaLastStep: 7, recoveryHashes: ['h1', 'h2'] });
      await s.admins.patch(a.id, { lockedUntil: undefined });
      expect((await s.admins.findById(a.id))?.lockedUntil).toBeUndefined();
      expect(await s.admins.patch('adm_missing', { disabled: true })).toBeNull();
    });

    it('counts failed logins atomically', async () => {
      const s = await fresh();
      const a = admin();
      await s.admins.create(a);
      const counts = await Promise.all(Array.from({ length: 20 }, () => s.admins.incFailedLogins(a.id)));
      expect([...counts].sort((x, y) => x - y)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    });

    it('stores session families and refresh tokens; a token can be used once', async () => {
      const s = await fresh();
      const fam = { id: 'fam_1', userId: 'u1', createdAt: T0, absoluteExpiresAt: at(86_400_000) };
      await s.sessions.createFamily(fam);
      await s.sessions.insertToken({ id: 'rt_1', familyId: 'fam_1', userId: 'u1', tokenHash: 'th1', expiresAt: at(1000), createdAt: T0, ipHash: 'ip' });
      expect((await s.sessions.findToken('th1'))?.familyId).toBe('fam_1');
      expect(await s.sessions.findToken('nope')).toBeNull();
      const used = await Promise.all(Array.from({ length: 10 }, () => s.sessions.markTokenUsed('rt_1', at(5))));
      expect(used.filter(Boolean)).toHaveLength(1);
      expect((await s.sessions.findToken('th1'))?.usedAt).toEqual(at(5));
    });

    it('revokes one family or all of a user\'s families', async () => {
      const s = await fresh();
      for (const [id, user] of [['f1', 'u1'], ['f2', 'u1'], ['f3', 'u2']] as const) await s.sessions.createFamily({ id, userId: user, createdAt: T0, absoluteExpiresAt: at(86_400_000) });
      await s.sessions.revokeFamily('f1', at(10), 'logout');
      expect(await s.sessions.getFamily('f1')).toMatchObject({ revokedAt: at(10), revokedReason: 'logout' });
      expect((await s.sessions.getFamily('f2'))?.revokedAt).toBeUndefined();
      expect(await s.sessions.revokeUserFamilies('u1', at(20), 'password_changed')).toBeGreaterThanOrEqual(1);
      expect((await s.sessions.getFamily('f2'))?.revokedAt).toEqual(at(20));
      expect((await s.sessions.getFamily('f3'))?.revokedAt).toBeUndefined();
      expect(await s.sessions.getFamily('missing')).toBeNull();
    });
  });

  describe('audit trail', () => {
    it('appends, lists newest first, filters by action and pages', async () => {
      const s = await fresh();
      for (let i = 0; i < 6; i++) await s.audit.append({ id: `aud_${i}`, at: at(i * 1000), action: i % 2 ? 'auth.login' : 'application.view', outcome: 'ok', ipHash: 'ip', requestId: `r${i}`, meta: { n: i } });
      const first = await s.audit.list({ limit: 4 });
      expect(first.items.map((e) => e.id)).toEqual(['aud_5', 'aud_4', 'aud_3', 'aud_2']);
      const second = await s.audit.list({ limit: 4, cursor: first.nextCursor });
      expect(second.items.map((e) => e.id)).toEqual(['aud_1', 'aud_0']);
      expect(second.nextCursor).toBeUndefined();
      expect((await s.audit.list({ limit: 10, action: 'auth.login' })).items.map((e) => e.id)).toEqual(['aud_5', 'aud_3', 'aud_1']);
    });
  });

  describe('idempotency', () => {
    const LOCK = 30_000;
    const TTL = 86_400_000;

    it('runs the first request, reports in-flight, then replays the stored response', async () => {
      const s = await fresh();
      expect((await s.idempotency.begin('k1', 'fp', T0, LOCK, TTL)).kind).toBe('new');
      expect((await s.idempotency.begin('k1', 'fp', at(100), LOCK, TTL)).kind).toBe('in_flight');
      await s.idempotency.complete('k1', 202, '{"ok":true}', at(200), TTL);
      expect(await s.idempotency.begin('k1', 'fp', at(300), LOCK, TTL)).toEqual({ kind: 'replay', status: 202, body: '{"ok":true}' });
    });

    it('detects reuse of a key with different content', async () => {
      const s = await fresh();
      await s.idempotency.begin('k2', 'fpA', T0, LOCK, TTL);
      expect((await s.idempotency.begin('k2', 'fpB', at(10), LOCK, TTL)).kind).toBe('mismatch');
    });

    it('forgets a failed attempt so the retry can run', async () => {
      const s = await fresh();
      await s.idempotency.begin('k3', 'fp', T0, LOCK, TTL);
      await s.idempotency.abort('k3');
      expect((await s.idempotency.begin('k3', 'fp', at(10), LOCK, TTL)).kind).toBe('new');
    });

    it('lets a crashed attempt be taken over after the lock expires, and forgets completed ones after the TTL', async () => {
      const s = await fresh();
      await s.idempotency.begin('k4', 'fp', T0, LOCK, TTL);
      expect((await s.idempotency.begin('k4', 'fp', at(LOCK + 1), LOCK, TTL)).kind).toBe('new');
      await s.idempotency.complete('k4', 202, '{}', at(LOCK + 2), 1000);
      expect((await s.idempotency.begin('k4', 'fp', at(LOCK + 5000), LOCK, TTL)).kind).toBe('new');
    });

    it('lets exactly one of many simultaneous identical requests proceed', async () => {
      const s = await fresh();
      const r = await Promise.all(Array.from({ length: 15 }, () => s.idempotency.begin('k5', 'fp', T0, LOCK, TTL)));
      expect(r.filter((x) => x.kind === 'new')).toHaveLength(1);
      expect(r.filter((x) => x.kind === 'in_flight')).toHaveLength(14);
    });

    it('claims a single-use value once', async () => {
      const s = await fresh();
      const r = await Promise.all(Array.from({ length: 12 }, () => s.idempotency.claim('ft:abc', T0, TTL)));
      expect(r.filter(Boolean)).toHaveLength(1);
      expect(await s.idempotency.claim('ft:other', T0, TTL)).toBe(true);
      expect(await s.idempotency.claim('ft:abc', at(TTL + 1), TTL)).toBe(true);
    });
  });
});
