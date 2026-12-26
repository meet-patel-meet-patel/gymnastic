/**
 * Persistence contracts. Services depend on these interfaces only, so the same
 * business rules run against MongoDB in production and an in-memory store in
 * tests (test/store.contract.test.ts runs one suite against both).
 */

export type Kind = 'application' | 'viewing';
export type Channel = 'email' | 'phone';
export type AppStatus = 'pending_verification' | 'submitted' | 'in_review' | 'accepted' | 'waitlisted' | 'declined' | 'withdrawn' | 'expired';
export type Role = 'admin' | 'reviewer';

/** Personal data is stored encrypted (`*Enc`) with keyed blind indexes (`*Key`) for lookups. */
export interface ApplicationRecord {
  id: string;
  reference: string;
  kind: Kind;
  status: AppStatus;
  /** True while the application occupies its email/phone. Drives the partial unique indexes. */
  isActive: boolean;

  nameEnc: string;
  emailEnc: string;
  phoneEnc?: string;
  messageEnc?: string;
  notesEnc?: string;

  emailKey: string;
  phoneKey?: string;
  nameKey: string;
  nameFuzzyKey: string;
  emailDomain: string;

  tier?: string;
  programmes: string[];
  experience?: string;

  /** SHA-256 of the secret handed to the applicant; required to verify or resend. */
  verifyTokenHash: string;
  requiresPhone: boolean;
  emailVerifiedAt?: Date;
  phoneVerifiedAt?: Date;

  flags: string[];
  duplicateOf: string[];
  consentAt: Date;
  consentVersion: string;
  ipHash: string;
  uaHash: string;

  createdAt: Date;
  updatedAt: Date;
  submittedAt?: Date;
  reviewedAt?: Date;
  reviewedBy?: string;
}

export interface ListQuery {
  status?: AppStatus;
  kind?: Kind;
  emailKey?: string;
  reference?: string;
  limit: number;
  cursor?: string;
}
export interface Page<T> {
  items: T[];
  nextCursor?: string;
}

/** How many records stand at each status, and when one of them last changed. Erased records do not count. */
export type Tally<S extends string> = Partial<Record<S, { count: number; changedAt: Date }>>;

export interface ApplicationRepo {
  /** Throws DuplicateError('email' | 'phone') if an active record already holds the value. */
  insert(rec: ApplicationRecord): Promise<void>;
  get(id: string): Promise<ApplicationRecord | null>;
  findActiveByEmailKey(kind: Kind, emailKey: string): Promise<ApplicationRecord | null>;
  findActiveByPhoneKey(phoneKey: string): Promise<ApplicationRecord | null>;
  findSimilarByName(nameKey: string, fuzzyKey: string, excludeId: string): Promise<ApplicationRecord[]>;
  /** Atomic update. With `ifStatus`, applies only while the record still has that status (compare-and-set). */
  patch(id: string, patch: Partial<ApplicationRecord>, ifStatus?: AppStatus): Promise<ApplicationRecord | null>;
  list(q: ListQuery): Promise<Page<ApplicationRecord>>;
  tally(): Promise<Tally<AppStatus>>;
  /** Marks pending records created before `before` as expired and frees their email/phone. */
  expirePending(before: Date, now: Date): Promise<number>;
  /** Erasure: removes personal data, keeps the row for statistics and audit continuity. */
  anonymise(id: string, now: Date): Promise<boolean>;
}

export type VisitStatus = 'requested' | 'confirmed' | 'declined' | 'completed' | 'cancelled';

/** A request to come and see the club. Personal data is encrypted, as for applications. */
export interface VisitRecord {
  id: string;
  reference: string;
  status: VisitStatus;
  nameEnc: string;
  emailEnc: string;
  phoneEnc?: string;
  /** What the visitor wrote. */
  noteEnc?: string;
  /** What staff wrote. */
  notesEnc?: string;
  emailKey: string;
  /** Calendar date at the club, YYYY-MM-DD. */
  day: string;
  time: string;
  interests: string[];
  membership?: string;
  flags: string[];
  ipHash: string;
  uaHash: string;
  createdAt: Date;
  updatedAt: Date;
  reviewedAt?: Date;
  reviewedBy?: string;
}

export interface VisitQuery {
  status?: VisitStatus;
  day?: string;
  emailKey?: string;
  reference?: string;
  limit: number;
  cursor?: string;
}

export interface VisitRepo {
  /** Throws DuplicateError if the id or reference is taken. */
  insert(rec: VisitRecord): Promise<void>;
  get(id: string): Promise<VisitRecord | null>;
  /** Atomic update. With `ifStatus`, applies only while the record still has that status. */
  patch(id: string, patch: Partial<VisitRecord>, ifStatus?: VisitStatus): Promise<VisitRecord | null>;
  list(q: VisitQuery): Promise<Page<VisitRecord>>;
  tally(): Promise<Tally<VisitStatus>>;
  /** Erasure: removes personal data, keeps the row. */
  anonymise(id: string, now: Date): Promise<boolean>;
}

export interface Challenge {
  appId: string;
  channel: Channel;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  maxAttempts: number;
  sendCount: number;
  windowStart: Date;
  lastSentAt: Date;
  consumedAt?: Date;
  /** Compare-and-swap counter for stores without transactions. */
  rev: number;
}

export interface IssueParams {
  codeHash: string;
  expiresAt: Date;
  maxAttempts: number;
  now: Date;
  cooldownMs: number;
  maxSendsPerHour: number;
}
export type IssueResult = { ok: true } | { ok: false; reason: 'cooldown' | 'too_many'; retryAfterSec: number };

export type AttemptResult =
  | { state: 'ok'; codeHash: string; attemptsLeft: number }
  | { state: 'none' | 'expired' | 'locked' | 'consumed' };

export interface ChallengeRepo {
  issue(appId: string, channel: Channel, p: IssueParams): Promise<IssueResult>;
  /** Atomically counts one guess. The caller compares the code only on `state: 'ok'`. */
  beginAttempt(appId: string, channel: Channel, now: Date): Promise<AttemptResult>;
  consume(appId: string, channel: Channel, now: Date): Promise<boolean>;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  role: Role;
  disabled: boolean;
  failedLogins: number;
  lockedUntil?: Date;
  mfaEnabled: boolean;
  mfaSecretEnc?: string;
  mfaPendingSecretEnc?: string;
  mfaLastStep?: number;
  recoveryHashes: string[];
  passwordChangedAt: Date;
  createdAt: Date;
  lastLoginAt?: Date;
}

export interface AdminUserRepo {
  create(u: AdminUserRecord): Promise<void>;
  findByEmail(email: string): Promise<AdminUserRecord | null>;
  findById(id: string): Promise<AdminUserRecord | null>;
  patch(id: string, patch: Partial<AdminUserRecord>): Promise<AdminUserRecord | null>;
  /** Atomic increment; returns the new count. */
  incFailedLogins(id: string): Promise<number>;
}

export interface SessionFamily {
  id: string;
  userId: string;
  createdAt: Date;
  /** Hard stop: the family cannot be refreshed after this, however active. */
  absoluteExpiresAt: Date;
  revokedAt?: Date;
  revokedReason?: string;
}
export interface RefreshToken {
  id: string;
  familyId: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
  usedAt?: Date;
  ipHash: string;
}

export interface SessionRepo {
  createFamily(f: SessionFamily): Promise<void>;
  getFamily(id: string): Promise<SessionFamily | null>;
  revokeFamily(id: string, now: Date, reason: string): Promise<void>;
  revokeUserFamilies(userId: string, now: Date, reason: string): Promise<number>;
  insertToken(t: RefreshToken): Promise<void>;
  findToken(tokenHash: string): Promise<RefreshToken | null>;
  /** Atomic "use once": returns false if the token was already used. */
  markTokenUsed(id: string, now: Date): Promise<boolean>;
}

export interface AuditEvent {
  id: string;
  at: Date;
  actorId?: string;
  actorRole?: Role;
  action: string;
  outcome: 'ok' | 'denied' | 'error';
  targetType?: string;
  targetId?: string;
  ipHash: string;
  requestId: string;
  meta?: Record<string, string | number | boolean>;
}
export interface AuditRepo {
  append(e: AuditEvent): Promise<void>;
  list(q: { limit: number; cursor?: string; action?: string }): Promise<Page<AuditEvent>>;
}

export type IdempotencyBegin =
  | { kind: 'new' }
  | { kind: 'in_flight' }
  | { kind: 'mismatch' }
  | { kind: 'replay'; status: number; body: string };

export interface IdempotencyRepo {
  /** Atomically claims `key`. A stale in-flight claim (past `lockMs`) can be taken over. */
  begin(key: string, fingerprint: string, now: Date, lockMs: number, ttlMs: number): Promise<IdempotencyBegin>;
  complete(key: string, status: number, body: string, now: Date, ttlMs: number): Promise<void>;
  abort(key: string): Promise<void>;
  /** Set-if-absent. True for the first caller only. Used for single-use tokens. */
  claim(key: string, now: Date, ttlMs: number): Promise<boolean>;
}

export interface Store {
  applications: ApplicationRepo;
  visits: VisitRepo;
  challenges: ChallengeRepo;
  admins: AdminUserRepo;
  sessions: SessionRepo;
  audit: AuditRepo;
  idempotency: IdempotencyRepo;
  ping(): Promise<void>;
  close(): Promise<void>;
}
