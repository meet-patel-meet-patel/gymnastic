/**
 * Text hygiene and phishing/XSS signals.
 *
 * Principle: stored text can never form HTML, and anything shown to a human
 * (an email, the staff console) is encoded or defanged again at the point of
 * output. Neither layer relies on the other.
 */

// C0/C1 controls (except \t \n), bidi overrides/isolates, zero-width and invisible formatting, Unicode "tag" characters.
const INVISIBLE = /[\u{0}-\u{8}\u{B}-\u{C}\u{E}-\u{1F}\u{7F}-\u{9F}\u{AD}\u{34F}\u{61C}\u{115F}-\u{1160}\u{17B4}-\u{17B5}\u{180B}-\u{180F}\u{200B}-\u{200F}\u{202A}-\u{202E}\u{2060}-\u{206F}\u{3164}\u{FE00}-\u{FE0F}\u{FEFF}\u{FFA0}\u{FFF9}-\u{FFFB}\u{E0000}-\u{E007F}]/gu;

export function stripInvisible(s: string): string {
  return s.replace(INVISIBLE, '');
}

export interface CleanOptions {
  max: number;
  /** Keep line breaks (message body) or flatten to spaces (single-line fields). */
  multiline?: boolean;
}

/**
 * Normalise free text for storage.
 *  - Unicode NFC, invisible/bidi/control characters removed
 *  - angle brackets replaced with look-alike guillemets so no tag can ever form
 *  - whitespace collapsed, length capped
 */
export function cleanText(input: string, { max, multiline = false }: CleanOptions): string {
  let s = stripInvisible(input.normalize('NFC')).replace(/\r\n?/g, '\n');
  s = s.replace(/</g, '‹').replace(/>/g, '›');
  s = multiline ? s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
  return s.trim().slice(0, max);
}

/** HTML-encode for the (few) places we build HTML ourselves: email bodies. */
export function esc(s: string | null | undefined): string {
  return String(s ?? '').replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);
}

const URL_LIKE = /\b(?:(?:https?|ftp|file|javascript|data|vbscript):\/?\/?[^\s]*|www\.[^\s]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|info|biz|xyz|top|click|link|ru|cn|tk|ml|ga|cf|gq|zip|mov|shop|site|online|live|icu|cc|ws|co|io|me|ly|gl|is)(?:\/[^\s]*)?)\b/gi;
const SHORTENERS = /\b(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|cutt\.ly|rb\.gy|ow\.ly|buff\.ly|shorturl\.at|t\.me|wa\.me)\b/i;
const PHISH_PHRASES = /\b(?:verify your account|confirm your (?:account|identity|password)|your account (?:has been|will be) (?:suspended|locked|closed)|reset your password|click (?:here|the link)|wire transfer|gift ?card|bitcoin|crypto(?:currency)? wallet|seed phrase|urgent(?:ly)? (?:action|response)|you have won|claim your (?:prize|reward))\b/i;
const HTML_ISH = /<\s*\/?\s*[a-z!?][^>]*>|javascript:|vbscript:|data:text\/html|\bon[a-z]{3,}\s*=/i;

/** Defang URLs so a staff member cannot click through to a hostile page by accident: https://evil.com → hxxps://evil[.]com */
export function defangUrls(text: string): string {
  return text.replace(URL_LIKE, (m) =>
    m
      .replace(/^(h)tt(ps?)/i, '$1xx$2')
      .replace(/^ftp/i, 'fxp')
      .replace(/\./g, '[.]'),
  );
}

/** Signals worth a human's attention. They never block on their own; they are shown to staff. */
export function scanText(raw: string): string[] {
  const flags = new Set<string>();
  if (HTML_ISH.test(raw)) flags.add('markup_in_text');
  const urls = raw.match(URL_LIKE);
  if (urls?.length) flags.add('contains_link');
  if (urls?.some((u) => /xn--/i.test(u))) flags.add('punycode_link');
  if (urls?.some((u) => /\d{1,3}(?:\.\d{1,3}){3}/.test(u))) flags.add('ip_address_link');
  if (SHORTENERS.test(raw)) flags.add('link_shortener');
  if (PHISH_PHRASES.test(raw)) flags.add('phishing_phrase');
  return [...flags];
}

/**
 * Names are echoed back to the applicant and shown to staff, so they are a
 * classic phishing vector ("Dear Click http://…"). A real name is letters,
 * spaces and a little punctuation, so we can be strict.
 */
export function nameLooksLikePhishing(name: string): boolean {
  return (
    (name.match(URL_LIKE)?.length ?? 0) > 0 ||
    /\b(?:http|https|www|password|passcode|verify|verification|urgent|click|login|log in|wallet|bitcoin|paypal|giveaway|winner|customer care|helpdesk|help desk|service desk|support|security|admin|administrator|official|billing|moderator|staff|membership team|account team|(?:meet|ossa) (?:team|staff|membership|support|admin))\b/i.test(name) ||
    /[@#$%^&*=+_|\\/~`{}[\]<>:;"!?\d]/.test(name)
  );
}
