import { createHash } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

/** OWASP's minimum Argon2id profile: 19 MiB, 2 iterations, 1 lane. Raise memoryCost if your hardware allows. */
/** `algorithm: 2` is Argon2id (the library's const enum cannot be imported under isolatedModules). */
const OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string): Promise<string> => hash(password, OPTIONS);

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  try {
    return await verify(stored, password);
  } catch {
    return false;
  }
}

let dummy: Promise<string> | undefined;
/**
 * Spend the same time as a real check when the account does not exist (or is
 * locked), so response time cannot be used to discover which emails are staff.
 */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummy ??= hash('ossa-timing-equaliser', OPTIONS);
  await verifyPassword(await dummy, password);
}

const COMMON = new Set(
  (
    'password,password1,password12,password123,passw0rd,p@ssw0rd,qwerty,qwerty123,qwertyuiop,asdfghjkl,zxcvbnm,letmein,welcome,welcome1,admin,administrator,' +
    'iloveyou,monkey,dragon,master,sunshine,princess,football,baseball,superman,batman,trustno1,changeme,secret,login,starwars,whatever,freedom,shadow,' +
    'michael,jordan,harley,ranger,hunter,buster,soccer,hockey,killer,george,charlie,andrew,michelle,jessica,pepper,ginger,summer,winter,spring,autumn,' +
    'abc123,abcd1234,123456,1234567,12345678,123456789,1234567890,111111,000000,654321,123123,121212,987654321,qazwsx,1q2w3e4r,1qaz2wsx,zaq12wsx,' +
    'ossa,ossa123,ossaossa,gymgymgym,training,lifting,membership'
  ).split(','),
);

/** Returns a message for the user, or null if the password is acceptable. Length and blocklists, not composition rules (NIST SP 800-63B). */
export function checkPasswordPolicy(password: string, context: { email?: string } = {}): string | null {
  if (password.length < 12) return 'Use at least 12 characters.';
  if (password.length > 128) return 'Use at most 128 characters.';
  if (/^(.)\1+$/.test(password)) return 'That password is too repetitive.';
  const letters = password.toLowerCase().replace(/[^a-z]/g, '');
  if (COMMON.has(password.toLowerCase()) || (letters.length >= 6 && COMMON.has(letters))) return 'That password is too common.';
  if (/(password|qwerty|letmein|12345678|abcdefgh)/i.test(password)) return 'That password is too easy to guess.';
  const local = context.email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) return 'The password must not contain your email name.';
  if (new Set(password).size < 6) return 'Use a greater variety of characters.';
  return null;
}

/**
 * Have I Been Pwned range check (k-anonymity: only the first 5 hex characters
 * of the SHA-1 leave the server). Fails open: an outage must not block a
 * password change, and the result is advisory beyond the local blocklist.
 */
export async function isBreached(password: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
  try {
    const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return false;
    const suffix = sha1.slice(5);
    return (await res.text()).split('\n').some((line) => line.startsWith(suffix) && Number(line.split(':')[1]) > 0);
  } catch {
    return false;
  }
}
