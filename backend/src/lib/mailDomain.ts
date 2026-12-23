import { promises as dns } from 'node:dns';

export type MailDomainStatus = 'ok' | 'none' | 'unknown';
export type MailDomainCheck = (domain: string) => Promise<MailDomainStatus>;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    t = setTimeout(() => reject(Object.assign(new Error('dns timeout'), { code: 'ETIMEOUT' })), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}

/**
 * Does this domain publish a way to receive mail (MX, or A/AAAA as the RFC
 * fallback)? "none" is definitive (NXDOMAIN, no records, or a null MX);
 * "unknown" means DNS itself failed and we should not blame the applicant.
 */
export const checkMailDomain: MailDomainCheck = async (domain) => {
  const lookup = async (): Promise<MailDomainStatus> => {
    try {
      const mx = await dns.resolveMx(domain);
      if (mx.length === 0) throw Object.assign(new Error('no mx'), { code: 'ENODATA' });
      return mx.every((m) => m.exchange === '' || m.exchange === '.') ? 'none' : 'ok';
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== 'ENODATA' && code !== 'ENOTFOUND') return 'unknown';
    }
    for (const resolve of [dns.resolve4, dns.resolve6]) {
      try {
        if ((await resolve(domain)).length) return 'ok';
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code !== 'ENODATA' && code !== 'ENOTFOUND') return 'unknown';
      }
    }
    return 'none';
  };
  try {
    return await withTimeout(lookup(), 2500);
  } catch {
    return 'unknown';
  }
};
