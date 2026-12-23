import nodemailer, { type Transporter } from 'nodemailer';
import type { Env } from '../config/env.js';
import type { Log } from '../lib/logger.js';
import type { Rendered } from './templates.js';

export interface Mailer {
  send(to: string, msg: Rendered): Promise<void>;
}
export interface SmsSender {
  send(to: string, text: string): Promise<void>;
}

/** Header injection guard: refuse any value that could end a header line. */
function headerSafe(v: string): string {
  if (/[\r\n\u{0}]/u.test(v)) throw new Error('refusing to send: control characters in a header value');
  return v;
}

export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;
  constructor(
    private readonly env: Pick<Env, 'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_USER' | 'SMTP_PASS' | 'SMTP_SECURE' | 'MAIL_FROM'>,
    private readonly log: Log,
  ) {
    this.transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      requireTLS: !env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } : undefined,
      tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
      pool: true,
      maxConnections: 3,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  async send(to: string, msg: Rendered): Promise<void> {
    await this.transport.sendMail({
      from: headerSafe(this.env.MAIL_FROM),
      to: headerSafe(to),
      subject: headerSafe(msg.subject),
      text: msg.text,
      html: msg.html,
      headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' },
    });
    this.log.debug('mail sent');
  }
}

/** Development only: prints the message (including the code) so you can complete the flow locally. */
export class ConsoleMailer implements Mailer {
  async send(to: string, msg: Rendered): Promise<void> {
    console.log(`\n[mail → ${to}] ${msg.subject}\n${msg.text}\n`);
  }
}

export class ConsoleSms implements SmsSender {
  async send(to: string, text: string): Promise<void> {
    console.log(`\n[sms → ${to}] ${text}\n`);
  }
}

/**
 * Twilio Programmable Messaging over its REST API. Not exercised by the test
 * suite (it needs real credentials); see docs/DEPLOY.md for a smoke test.
 */
export class TwilioSms implements SmsSender {
  constructor(private readonly env: Pick<Env, 'TWILIO_ACCOUNT_SID' | 'TWILIO_AUTH_TOKEN' | 'TWILIO_FROM'>) {}
  async send(to: string, text: string): Promise<void> {
    const sid = this.env.TWILIO_ACCOUNT_SID ?? '';
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${this.env.TWILIO_AUTH_TOKEN ?? ''}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: this.env.TWILIO_FROM ?? '', Body: text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`sms provider answered ${res.status}`);
  }
}

/** Test double that records what would have been sent. */
export class MemoryOutbox implements Mailer, SmsSender {
  readonly mail: Array<{ to: string; msg: Rendered }> = [];
  readonly sms: Array<{ to: string; text: string }> = [];
  async send(to: string, second: Rendered | string): Promise<void> {
    if (typeof second === 'string') this.sms.push({ to, text: second });
    else this.mail.push({ to, msg: second });
  }
  /** Most recent six-digit code sent to this address or number. */
  lastCode(to: string): string | undefined {
    const text = this.mail.findLast((m) => m.to === to)?.msg.text ?? this.sms.findLast((m) => m.to === to)?.text;
    return text?.match(/\b(\d{6})\b/)?.[1];
  }
}
