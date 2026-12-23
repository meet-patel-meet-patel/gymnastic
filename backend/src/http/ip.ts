import { isIPv6 } from 'node:net';

/** Expand an IPv6 literal to eight 16-bit groups. */
function expand(ip: string): string[] | null {
  const [head = '', tail] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  if (tail === undefined) return h.length === 8 ? h : null;
  const missing = 8 - h.length - t.length;
  return missing < 0 ? null : [...h, ...Array<string>(missing).fill('0'), ...t];
}

/**
 * The unit rate limits count by. IPv4 is the address; IPv6 is the /64, because
 * one subscriber normally controls a whole /64 and could otherwise rotate
 * through billions of addresses to dodge every limit.
 */
export function clientNetwork(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!isIPv6(ip)) return ip;
  const groups = expand(ip.split('%')[0]!.toLowerCase());
  return groups ? groups.slice(0, 4).map((g) => g.padStart(4, '0')).join(':') + '::/64' : ip;
}
