import { createServer } from 'node:http';
import { Redis } from 'ioredis';
import { buildServices, createApp } from './app.js';
import { ConfigError, loadEnv } from './config/env.js';
import { makeCipher, type Ctx } from './context.js';
import { keysFrom } from './lib/crypto.js';
import { loadExtraDisposable } from './lib/disposable.js';
import { createLogger } from './lib/logger.js';
import { checkMailDomain } from './lib/mailDomain.js';
import { ConsoleMailer, ConsoleSms, SmtpMailer, TwilioSms } from './notify/channels.js';
import { makeCaptchaVerifier } from './security/captcha.js';
import { Limits } from './security/limits.js';
import { createMemoryStore } from './store/memory.js';
import { createMongoStore } from './store/mongo.js';

async function main(): Promise<void> {
  let env;
  try {
    env = loadEnv();
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(`\nOSSA API cannot start. Fix the configuration:\n\n${e.message}\n`);
      process.exit(1);
    }
    throw e;
  }
  const log = createLogger(env);
  if (env.ephemeralSecrets.length) {
    log.warn({ secrets: env.ephemeralSecrets }, 'secrets were generated for this process only: sessions and stored data will not survive a restart. Run `npm run gen-secrets` and set them in .env');
  }
  if (env.DISPOSABLE_DOMAINS_FILE) log.info({ added: loadExtraDisposable(env.DISPOSABLE_DOMAINS_FILE) }, 'disposable-domain list loaded');

  const store = env.DATA_STORE === 'mongo' ? await createMongoStore(env.MONGO_URI!) : createMemoryStore();
  const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { enableOfflineQueue: false, maxRetriesPerRequest: 1, lazyConnect: false }) : null;
  redis?.on('error', (err: Error) => log.error({ err: err.message }, 'redis error: rate limits are falling back to this instance only'));

  const keys = keysFrom(env);
  const ctx: Ctx = {
    env,
    log,
    store,
    keys,
    cipher: makeCipher(keys),
    mailer: env.MAIL_DRIVER === 'smtp' ? new SmtpMailer(env, log) : new ConsoleMailer(),
    sms: env.SMS_DRIVER === 'twilio' ? new TwilioSms(env) : new ConsoleSms(),
    limits: new Limits({ redis, policies: { sms_budget: { points: env.SMS_DAILY_BUDGET, duration: 86_400 } } }),
    checkMailDomain: env.EMAIL_DNS_CHECK === 'off' ? async () => 'unknown' : checkMailDomain,
    verifyCaptcha: makeCaptchaVerifier(env),
    now: () => new Date(),
  };

  const services = buildServices(ctx);
  const server = createServer(createApp(ctx, services));
  // Slowloris and idle-connection defences.
  server.headersTimeout = 15_000;
  server.requestTimeout = 20_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 50;

  const sweep = setInterval(() => {
    services.applications.expireStale().then((n) => n && log.info({ expired: n }, 'expired unconfirmed applications'), (err: unknown) => log.error({ err }, 'expiry sweep failed'));
  }, 10 * 60_000);
  sweep.unref();

  server.listen(env.PORT, env.HOST, () => log.info({ port: env.PORT, env: env.NODE_ENV, store: env.DATA_STORE, limiter: redis ? 'redis' : 'memory' }, 'OSSA API listening'));

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    log.info({ signal }, 'shutting down');
    clearInterval(sweep);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close(async () => {
      await store.close().catch(() => undefined);
      redis?.disconnect();
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => log.error({ err }, 'unhandled rejection'));
}

void main();
