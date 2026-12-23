import { SignJWT, jwtVerify, errors } from 'jose';
import { randomToken } from '../lib/crypto.js';
import type { Env } from '../config/env.js';
import type { Keys } from '../lib/crypto.js';
import type { Role } from '../store/types.js';

export type Scope = 'full' | 'setup';

export interface AccessClaims {
  sub: string;
  role: Role;
  /** Session family id: lets logout and reuse detection kill access tokens immediately. */
  sid: string;
  scope: Scope;
  iat: number;
  jti: string;
}

const ISSUER = 'ossa-api';
const ACCESS_AUD = 'ossa-admin';
const MFA_AUD = 'ossa-mfa';

/** Access tokens are short-lived. HS256 is pinned on verify, so `alg: none` and key-confusion tokens are refused. */
export async function signAccess(keys: Keys, env: Pick<Env, 'ACCESS_TOKEN_TTL_SEC'>, c: Omit<AccessClaims, 'iat' | 'jti'>, now: Date): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({ role: c.role, sid: c.sid, scope: c.scope })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(c.sub)
    .setIssuer(ISSUER)
    .setAudience(ACCESS_AUD)
    .setIssuedAt(iat)
    .setExpirationTime(iat + env.ACCESS_TOKEN_TTL_SEC)
    .setJti(randomToken(12))
    .sign(keys.jwt);
}

export async function verifyAccess(keys: Keys, token: string, now: Date): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, keys.jwt, { algorithms: ['HS256'], issuer: ISSUER, audience: ACCESS_AUD, currentDate: now, clockTolerance: 5 });
    const { sub, role, sid, scope, iat, jti } = payload as Record<string, unknown>;
    if (typeof sub !== 'string' || typeof sid !== 'string' || typeof iat !== 'number' || typeof jti !== 'string') return null;
    if (role !== 'admin' && role !== 'reviewer') return null;
    if (scope !== 'full' && scope !== 'setup') return null;
    return { sub, role, sid, scope, iat, jti };
  } catch (e) {
    if (e instanceof errors.JOSEError) return null;
    throw e;
  }
}

/** Short-lived ticket proving the password step passed. Different audience, so it can never be used as an access token. */
export async function signMfaTicket(keys: Keys, userId: string, now: Date, ttlSec = 300): Promise<{ token: string; jti: string }> {
  const iat = Math.floor(now.getTime() / 1000);
  const jti = randomToken(12);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(MFA_AUD)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ttlSec)
    .setJti(jti)
    .sign(keys.jwt);
  return { token, jti };
}

export async function verifyMfaTicket(keys: Keys, token: string, now: Date): Promise<{ sub: string; jti: string } | null> {
  try {
    const { payload } = await jwtVerify(token, keys.jwt, { algorithms: ['HS256'], issuer: ISSUER, audience: MFA_AUD, currentDate: now, clockTolerance: 5 });
    if (typeof payload.sub !== 'string' || typeof payload.jti !== 'string') return null;
    return { sub: payload.sub, jti: payload.jti };
  } catch (e) {
    if (e instanceof errors.JOSEError) return null;
    throw e;
  }
}
