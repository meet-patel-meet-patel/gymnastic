/**
 * Live checks for the three things the automated tests can only simulate:
 * your SMTP server, your Twilio account and your CAPTCHA secret.
 *
 *   npm run smoke -- --email you@yourdomain.com
 *   npm run smoke -- --phone +447400123456
 *   npm run smoke -- --captcha-token <token from your widget>
 *
 * Reads the same .env / environment as the API. Sends one real message per flag.
 */
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/lib/logger.js';
import { ConsoleMailer, ConsoleSms, SmtpMailer, TwilioSms } from '../src/notify/channels.js';
import { otpEmail, smsText } from '../src/notify/templates.js';
import { makeCaptchaVerifier } from '../src/security/captcha.js';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function main(): Promise<void> {
  const env = loadEnv();
  const log = createLogger(env);
  let ran = 0;

  const email = arg('email');
  if (email) {
    ran++;
    if (env.MAIL_DRIVER !== 'smtp') console.warn('MAIL_DRIVER is not "smtp": this only prints to the console.');
    const mailer = env.MAIL_DRIVER === 'smtp' ? new SmtpMailer(env, log) : new ConsoleMailer();
    await mailer.send(email, otpEmail({ site: env.SITE_NAME, firstName: 'Test', code: '123456', reference: 'MEET-TEST-0000', minutes: 10 }));
    console.log(`email: sent to ${email}. Check it arrives in the inbox (not spam) and that your mail client shows it as authenticated (SPF/DKIM/DMARC pass).`);
  }

  const phone = arg('phone');
  if (phone) {
    ran++;
    if (env.SMS_DRIVER !== 'twilio') console.warn('SMS_DRIVER is not "twilio": this only prints to the console.');
    const sms = env.SMS_DRIVER === 'twilio' ? new TwilioSms(env) : new ConsoleSms();
    await sms.send(phone, smsText(env.SITE_NAME, '123456', 10));
    console.log(`sms: sent to ${phone}.`);
  }

  const token = arg('captcha-token');
  if (token) {
    ran++;
    if (env.CAPTCHA_PROVIDER === 'none') throw new Error('CAPTCHA_PROVIDER is "none": nothing to check.');
    const ok = await makeCaptchaVerifier(env)(token, '127.0.0.1');
    console.log(`captcha (${env.CAPTCHA_PROVIDER}): ${ok ? 'accepted' : 'rejected'}. A fresh token from your widget should be accepted once, and the same token again should be rejected.`);
  }

  if (!ran) console.log('Nothing to do. Pass --email, --phone and/or --captcha-token.');
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
