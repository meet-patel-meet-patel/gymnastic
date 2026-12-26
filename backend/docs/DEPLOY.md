# Deploying the MEET API

## What you need
- Node 22 (or the supplied `Dockerfile`)
- **MongoDB** 6+ (a managed service with authentication and TLS is best)
- **Redis** (rate-limit state shared by all instances)
- An **SMTP** account for your sending domain, a **Twilio** account (if phones are verified), and optionally a **Cloudflare Turnstile** or **hCaptcha** site
- TLS in front of the API (nginx, Caddy or a cloud load balancer)

## 1. Secrets and configuration
```bash
npm ci
npm run gen-secrets            # prints JWT_SECRET, HMAC_KEY, DATA_ENCRYPTION_KEY, BLIND_INDEX_KEY
cp .env.example .env           # fill it in; in production use your platform's secret store instead
```
Back up `DATA_ENCRYPTION_KEY` and `BLIND_INDEX_KEY` **separately from the database**. Without the first, stored applications cannot be read; without the second, duplicate detection stops working for existing records.

The server **refuses to start** in production and lists every problem if, for example, the store is not Mongo, mail or SMS is the console driver, secrets are missing or reused, CORS has `*` or plain `http://`, `TRUST_PROXY` is 0, Redis is missing, MFA is switched off, or `STAFF_NOTIFY_EMAIL` is empty.

## 2. Run
```bash
npm run build && npm start
# or
docker compose up --build      # api + mongo + redis (local, production-shaped; see the file for the extra .env keys)
```
Behind a proxy, set `TRUST_PROXY` to the number of proxies in front of the app. Get this right: too low and every visitor shares one rate limit; too high and visitors can spoof their address. To measure it, open `/healthz` in a browser and read `hops` for that request in the log.

### Render (where the live API runs)
- Set the four secrets in the service's Environment page before the first real request. Without them new ones are made at every start, and data saved earlier can no longer be read.
- `CORS_ORIGINS` must be the website's exact address. If it is not, both forms say that the server cannot be reached.
- Render adds several proxies of its own, so measure `TRUST_PROXY` as above. It was 3 in December 2026.
- Free services cannot send on the usual mail ports (25, 465 and 587). Use a provider that also accepts mail on port 2525.
- Free services sleep after 15 minutes without a request and can take a minute to wake. Requests may be turned away until then, so the website keeps trying for 75 seconds (`wakeMs`) and tells the visitor.

### nginx (TLS terminated here; `TRUST_PROXY=1`)
```nginx
server {
  listen 80;
  server_name api.ossa.example;
  return 301 https://$host$request_uri;
}
server {
  listen 443 ssl;
  http2 on;
  server_name api.ossa.example;
  ssl_certificate     /etc/letsencrypt/live/api.ossa.example/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/api.ossa.example/privkey.pem;
  ssl_protocols TLSv1.2 TLSv1.3;

  client_max_body_size 32k;
  client_header_timeout 10s;
  client_body_timeout 10s;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    # OVERWRITE (not append) so a client cannot smuggle its own X-Forwarded-For past the app.
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 25s;
  }
}
```
Behind a CDN as well (two hops), set `TRUST_PROXY=2` and make sure the CDN overwrites `X-Forwarded-For` itself.

Put the API on the **same site** as the website (for example `ossa.example` and `api.ossa.example`) so the `SameSite=Strict` refresh cookie is sent. If it must be a different site, let the website's domain pass on the three routes that deal with the cookie, as `frontend/vercel.json` does.

## 3. Create the first staff account
Without a command line (Render's free plan has none): set `STAFF_SETUP_CODE` on the server to a text of at least 16 characters that nobody can guess, open `/admin` on the website and choose **Use a setup code**. Each code works once. A new one makes the next account, or gives somebody who lost the password or the phone a new start.

With a command line:
```bash
DATA_STORE=mongo MONGO_URI=… npm run create-admin -- --email you@ossa.example --role admin
```
The password is typed at a hidden prompt (never on the command line). At first sign-in the account is forced to set up an authenticator app and receives recovery codes (shown once). To reset someone's second factor: `npm run create-admin -- --email … --reset-mfa`. Re-running without `--reset-mfa` resets the password and ends all that person's sessions.

## 4. Acceptance checks (do these before launch)

**Run the store contract suite on a real MongoDB.** It last passed on 24 December 2026 (MongoDB 8.3, 72 tests):
```bash
MONGO_URI="mongodb://user:pass@host:27017/?authSource=admin" npm run test:mongo
```
It creates and drops a throwaway database named `ossa_contract_…`. Point it at a disposable instance. Every test must pass; they cover the unique-index duplicate races, atomic code-attempt counting and the single-use token semantics.

**Live notification and CAPTCHA smoke tests:**
```bash
npm run smoke -- --email you@yourdomain.com
npm run smoke -- --phone +447400123456
npm run smoke -- --captcha-token <token from your widget>
```
Confirm the email lands in the inbox, shows as authenticated, and the code text is readable; confirm the SMS arrives; confirm a CAPTCHA token is accepted once and rejected the second time. (Cloudflare publishes always-pass and always-fail Turnstile test keys for staging.)

**Redis-backed limits** (needs a throwaway Redis): `REDIS_TEST_URL=redis://127.0.0.1:6379 npm test`.

**One end-to-end pass by hand** with `NODE_ENV=production` against staging: submit → receive email and SMS → confirm both → see the application in the admin → change status → erase it.

## 5. Email authentication (DNS)
Add, for the domain in `MAIL_FROM`:
- **SPF**: a TXT record authorising your SMTP provider
- **DKIM**: the signing key your provider gives you
- **DMARC**: start with `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain` to watch reports, then move to `p=quarantine` and `p=reject` once legitimate mail all passes

Without these anyone can send mail that looks like yours, and your own codes may land in spam.

## 6. Operating it
- **Alerts worth wiring up** (search the audit log or the JSON logs): `auth.account_locked`, `auth.refresh_reuse` (likely token theft), repeated `auth.login` denials, a spike in `429`s, `sms_budget` exhaustion (`rate_limited` on submissions with phones), `code delivery failed` errors (mail or SMS provider trouble).
- **Logs** are JSON on stdout with personal data redacted. Ship them to your log store; keep request ids so a user-reported error can be traced.
- **Backups**: back up MongoDB and the two data keys separately. Test a restore.
- **Retention**: decide how long to keep accepted/declined/expired applications and erase accordingly (`DELETE /admin/applications/:id`). Pending applications expire by themselves after `PENDING_TTL_HOURS`.
- **Updates**: `npm audit --omit=dev` and a dependency update on a schedule; run the test suite before deploying.
- **Disposable-mail list**: point `DISPOSABLE_DOMAINS_FILE` at a maintained list (one domain per line) and refresh it monthly.
- **Scaling**: the API is stateless; run several instances behind the load balancer. Rate limits, idempotency and one-time-code state are in Redis and MongoDB, not in memory.

## 7. Environment reference
See `.env.example`: every variable is documented there.
