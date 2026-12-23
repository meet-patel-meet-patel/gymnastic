import { readFileSync } from 'node:fs';

/**
 * Throwaway-mailbox providers. This list is deliberately short and embedded so
 * the service works offline; for production point DISPOSABLE_DOMAINS_FILE at a
 * maintained list (one domain per line) such as the open-source
 * "disposable-email-domains" project and refresh it on a schedule.
 */
const BUILT_IN = [
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamail.biz', 'guerrillamail.de',
  'guerrillamailblock.com', 'sharklasers.com', 'grr.la', 'spam4.me', '10minutemail.com', '10minutemail.net', '20minutemail.com',
  'temp-mail.org', 'temp-mail.io', 'tempmail.com', 'tempmail.net', 'tempmailo.com', 'tempr.email', 'tempinbox.com', 'throwawaymail.com',
  'yopmail.com', 'yopmail.fr', 'yopmail.net', 'trashmail.com', 'trashmail.net', 'trashmail.de', 'getnada.com', 'nada.email',
  'maildrop.cc', 'dispostable.com', 'fakeinbox.com', 'mailnesia.com', 'mintemail.com', 'mytemp.email', 'spamgourmet.com',
  'discard.email', 'mohmal.com', 'emailondeck.com', 'burnermail.io', 'anonbox.net', 'mail.tm', 'mailcatch.com', 'moakt.com',
  'spambox.us', 'jetable.org', 'mailforspam.com', 'mailtemp.info', 'tmail.ws', 'tmpmail.org', 'tmpmail.net', 'fakemail.net',
  'getairmail.com', 'harakirimail.com', 'inboxbear.com', 'incognitomail.com', 'instant-mail.de', 'mailexpire.com', 'mailmoat.com',
  'mailnull.com', 'mailscrap.com', 'mailzilla.com', 'meltmail.com', 'nowmymail.com', 'objectmail.com', 'proxymail.eu', 'rcpt.at',
  'safetymail.info', 'sneakemail.com', 'spamfree24.org', 'spamhole.com', 'tempemail.net', 'tempmailaddress.com', 'trash-mail.com',
  'wegwerfmail.de', 'wegwerfmail.net', 'zetmail.com', 'dropmail.me', 'emailfake.com', 'emltmp.com', 'minuteinbox.com', 'luxusmail.org',
  'byom.de', 'cs.email', 'internxt.com.invalid', 'mail7.io', 'mailsac.com', 'inboxkitten.com', 'tempail.com', 'gufum.com', 'vomoto.com',
];

const domains = new Set<string>(BUILT_IN);

export function loadExtraDisposable(path: string): number {
  const extra = readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l && !l.startsWith('#'));
  for (const d of extra) domains.add(d);
  return extra.length;
}

/** True for the domain itself or any subdomain of a listed provider. */
export function isDisposable(domain: string): boolean {
  const d = domain.toLowerCase();
  if (domains.has(d)) return true;
  const parts = d.split('.');
  for (let i = 1; i < parts.length - 1; i++) if (domains.has(parts.slice(i).join('.'))) return true;
  return false;
}
