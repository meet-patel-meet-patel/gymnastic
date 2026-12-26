# MEET API

The backend for the MEET website: membership applications and viewing requests, with verification of email, phone and name, duplicate protection, bot and abuse defences, and a staff review area behind two-step sign-in.

TypeScript · Node 22 · Express 5 · MongoDB · Redis · zod · Argon2id · JWT (jose)

```
src/
  config/env.ts        configuration, validated at boot (refuses unsafe production setups)
  lib/                 crypto, normalisers (email/phone/name), sanitiser, disposable domains
  security/            rate limits, captcha, form tokens
  store/               repositories: memory (tests/dev) and MongoDB, one contract
  modules/             applications, verification codes, audit
  auth/                passwords, TOTP, tokens, sessions, middleware
  http/                headers, CORS/CSRF, parsing guards, idempotency, routes, errors
  notify/              email and SMS senders and templates (no links in any message)
client/                browser SDK + debounce helpers for the website and admin screens
docs/                  SECURITY.md · API.md · DEPLOY.md · frontend-integration.md
test/                  unit, API, security, SDK and store-contract tests
```

## Quick start (development)

```bash
npm install
cp .env.example .env          # defaults are fine: in-memory store, codes printed to the console
npm run dev                   # http://localhost:8080
```
In development, throwaway secrets are generated each start and one-time codes are printed in the terminal. Nothing is persisted. To see the admin panel with invented people, run `npm run demo` here and `VITE_API_URL=http://127.0.0.1:8099 npm run dev` in `frontend/`, then open <http://localhost:5173/admin/>. How to make a real staff account: `docs/DEPLOY.md`.

```bash
npm test                      # no services needed (5 more tests run with REDIS_TEST_URL)
npm run typecheck
npm run build                 # → dist/
npm run gen-secrets           # four production secrets
npm run smoke -- --email you@example.com      # live SMTP / SMS / CAPTCHA checks
MONGO_URI=… npm run test:mongo                # store contract on a real MongoDB (disposable DB!)
REDIS_TEST_URL=redis://127.0.0.1:6379 npm test  # also runs the Redis limiter tests
```

## What it does

| Flow | Summary |
|---|---|
| Apply / request a viewing | `POST /applications` validates and normalises every field, rejects bots and abuse, stores personal data encrypted, and sends a code to the email (and phone). |
| Confirm | `POST /applications/:id/verify` checks the codes (5 guesses each, then dead). Once everything is confirmed the application reaches staff. |
| Duplicates | Same email (gmail dots and `+tags` ignored), same phone in any format: refused by the database. The form answers identically either way, and the real owner is told by email. Similar names are flagged for staff. |
| Staff | Sign in with password + authenticator app, review, change status, add notes, erase on request. Everything is audited. |

Full detail: [`docs/SECURITY.md`](docs/SECURITY.md) (controls and **limitations**), [`docs/API.md`](docs/API.md), [`docs/DEPLOY.md`](docs/DEPLOY.md), [`docs/frontend-integration.md`](docs/frontend-integration.md).

## Before you go live
1. Read **“What this does NOT cover”** in `docs/SECURITY.md`.
2. Run the live smoke tests (`npm run smoke`) once email is set up. The store contract suite (`npm run test:mongo`) has passed on a throwaway MongoDB; run it again after changing `src/store/`.
3. Set up SPF, DKIM and DMARC for your sending domain.
4. Wire the website to the API with the SDK in `client/`.
5. Have it reviewed independently before handling real personal data.
