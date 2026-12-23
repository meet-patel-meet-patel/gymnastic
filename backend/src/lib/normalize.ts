import { domainToASCII, domainToUnicode } from 'node:url';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import { isDisposable } from './disposable.js';
import { nameLooksLikePhishing, stripInvisible } from './sanitize.js';

/** Raised by the normalisers. `message` is safe to show to the person who typed the value. */
export class ValueError extends Error {}

/* ------------------------------------------------------------------ email */

export interface NormalEmail {
  /** What we send mail to: lower-cased, domain in ASCII (punycode). */
  address: string;
  /** What we compare for duplicates: removes +tags and Gmail dots. */
  canonical: string;
  domain: string;
  flags: string[];
}

const LOCAL = /^[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
// Long names only: a one-letter slip from a short domain is too often a different, real domain.
const POPULAR = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'proton.me', 'protonmail.com'];
const PLUS_ALIAS_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'proton.me', 'protonmail.com', 'pm.me', 'fastmail.com']);

/** Edit distance where swapping two neighbouring letters counts as one edit ("gmial" is one slip from "gmail"). */
function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, dp[i - 2]![j - 2]! + 1);
      dp[i]![j] = d;
    }
  return dp[a.length]![b.length]!;
}

/** Latin, Cyrillic, Greek... — the scripts whose letters are routinely used to spoof each other. */
const SCRIPTS = ['Latin', 'Cyrillic', 'Greek', 'Armenian', 'Georgian', 'Hebrew', 'Arabic', 'Devanagari', 'Han', 'Hiragana', 'Katakana', 'Hangul', 'Thai'] as const;
const SCRIPT_RE = SCRIPTS.map((s) => [s, new RegExp(`\\p{Script=${s}}`, 'u')] as const);

export function scriptsIn(word: string): string[] {
  const found = new Set<string>();
  for (const ch of word) for (const [name, re] of SCRIPT_RE) if (re.test(ch)) found.add(name);
  return [...found];
}

export function normalizeEmail(raw: string): NormalEmail {
  const input = raw.trim();
  if (input.length < 6 || input.length > 254) throw new ValueError('Please enter a valid email address.');
  // Control characters, whitespace and angle brackets are never legitimate (header injection, markup).
  if (/[\s\u{0}-\u{1F}\u{7F}<>(),;:"\\[\]]/u.test(input)) throw new ValueError('Please enter a valid email address.');
  const at = input.lastIndexOf('@');
  if (at < 1 || input.indexOf('@') !== at) throw new ValueError('Please enter a valid email address.');

  if (/[\u{80}-\u{10FFFF}]/u.test(input.slice(0, at))) throw new ValueError('Please enter a valid email address.');
  const local = input.slice(0, at).toLowerCase();
  // Non-ASCII mailbox names (SMTPUTF8) are a spoofing and compatibility risk; internationalised *domains* are handled below.
  if (local.length > 64 || !LOCAL.test(local)) throw new ValueError('Please enter a valid email address.');

  const domain = domainToASCII(input.slice(at + 1).toLowerCase().replace(/\.$/, ''));
  if (!domain || domain.length > 253) throw new ValueError('Please enter a valid email address.');
  const labels = domain.split('.');
  const tld = labels[labels.length - 1] ?? '';
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l)) || !(/^[a-z]{2,24}$/.test(tld) || /^xn--[a-z0-9-]{2,59}$/.test(tld))) {
    throw new ValueError('Please enter a valid email address.');
  }

  const flags: string[] = [];
  if (domain.split('.').some((l) => l.startsWith('xn--'))) {
    // Internationalised domain: allow only if every label is a single script (blocks Latin+Cyrillic look-alikes).
    const unicode = domainToUnicode(domain);
    if (unicode.split('.').some((l) => scriptsIn(l).length > 1)) throw new ValueError('Please use an email address with a standard domain.');
    flags.push('idn_domain');
  }

  if (isDisposable(domain)) throw new ValueError('Please use a permanent email address, not a disposable one.');

  const typo = POPULAR.find((p) => p !== domain && levenshtein(p, domain) === 1);
  if (typo) throw new ValueError(`Did you mean ${local}@${typo}?`);

  let canonLocal = local;
  let canonDomain = domain;
  if (domain === 'googlemail.com') canonDomain = 'gmail.com';
  if (PLUS_ALIAS_DOMAINS.has(domain)) canonLocal = canonLocal.split('+')[0] ?? canonLocal;
  if (canonDomain === 'gmail.com') canonLocal = canonLocal.replace(/\./g, '');

  return { address: `${local}@${domain}`, canonical: `${canonLocal}@${canonDomain}`, domain, flags };
}

/* ------------------------------------------------------------------ phone */

export interface NormalPhone {
  e164: string;
  country: string;
  flags: string[];
}

const BLOCKED_TYPES = new Set(['PREMIUM_RATE', 'SHARED_COST', 'TOLL_FREE', 'PAGER', 'UAN', 'VOICEMAIL', 'PERSONAL_NUMBER']);

export function normalizePhone(raw: string, opts: { defaultRegion: string; allowedRegions: string[] }): NormalPhone {
  const input = stripInvisible(raw).trim();
  if (!/^[+()\d\s.-]{6,24}$/.test(input)) throw new ValueError('Please check this phone number.');
  const p = parsePhoneNumberFromString(input, opts.defaultRegion as CountryCode);
  if (!p || !p.isValid()) throw new ValueError('Please check this phone number.');
  const type = p.getType();
  if (type && BLOCKED_TYPES.has(type)) throw new ValueError('Please give us a mobile or landline number.');
  const country = p.country ?? '';
  if (opts.allowedRegions.length && !opts.allowedRegions.includes(country)) {
    throw new ValueError('We cannot verify phone numbers from that country yet. Please leave the phone blank or use a different number.');
  }
  const flags: string[] = [];
  if (type === 'VOIP') flags.push('voip_number');
  return { e164: p.number, country, flags };
}

/* ------------------------------------------------------------------- name */

export interface NormalName {
  display: string;
  /** Casefolded, accent-free, word-order independent: "José  Müller" == "muller jose". */
  exactKey: string;
  /** Phonetic key so "Jon Smyth" and "John Smith" collide. */
  fuzzyKey: string;
  first: string;
}

function fold(word: string): string {
  return word.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en').replace(/['’.-]/g, '');
}

function soundex(word: string): string {
  const letters = fold(word).toUpperCase().replace(/[^A-Z]/g, '');
  if (!letters) return fold(word); // non-Latin script: compare as-is
  const codes: Record<string, string> = { B: '1', F: '1', P: '1', V: '1', C: '2', G: '2', J: '2', K: '2', Q: '2', S: '2', X: '2', Z: '2', D: '3', T: '3', L: '4', M: '5', N: '5', R: '6' };
  let out = letters[0]!;
  let prev = codes[out] ?? '';
  for (let i = 1; i < letters.length && out.length < 4; i++) {
    const ch = letters[i]!;
    const code = codes[ch] ?? '';
    if (code && code !== prev) out += code;
    if (ch !== 'H' && ch !== 'W') prev = code;
  }
  return out.padEnd(4, '0');
}

export function normalizeName(raw: string): NormalName {
  const display = stripInvisible(raw.normalize('NFKC')).replace(/\s+/g, ' ').trim();
  const bad = new ValueError('Please enter your name as you would sign it.');
  if (display.length < 2 || display.length > 80) throw bad;
  if (!/^[\p{L}\p{M}][\p{L}\p{M}'’. -]*$/u.test(display)) throw bad;
  if (/(['’.-]){2,}/.test(display) || /\p{L}/u.test(display) === false) throw bad;
  if (nameLooksLikePhishing(display)) throw bad;
  const words = display.split(' ');
  if (words.length > 6) throw bad;
  // One word, one script: "Pаul" with a Cyrillic "а" is a spoof, not a name.
  if (words.some((w) => scriptsIn(w).length > 1)) throw bad;
  const folded = words.map(fold).filter(Boolean);
  if (folded.length === 0) throw bad;
  return {
    display,
    exactKey: [...folded].sort().join(' '),
    fuzzyKey: [...new Set(folded.map(soundex))].sort().join(' '),
    first: words[0]!,
  };
}
