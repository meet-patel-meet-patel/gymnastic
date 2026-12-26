# MEET API: security model

What the service defends against, how, where in the code, and, just as important, what it does **not** cover. Read the last two sections before going live.

## 1. Assets and who we defend against

| Asset | Why it matters |
|---|---|
| Applicants' name, email, phone, message | Personal data. A leak harms real people and triggers legal duties. |
| Staff accounts | Staff see every applicant's details and decide who is accepted. |
| The brand's email/SMS reputation | Abuse of the "send me a code" feature gets the sending domain blocklisted and costs money (SMS). |
| The list of who has applied | Membership itself can be sensitive; the form must not reveal it. |

| Adversary | Typical attempt |
|---|---|
| Bots and scripters | Spam the form, fill the database, burn SMS budget, bomb a victim's inbox or phone |
| Someone who knows an email address | Find out whether that person applied; apply "as" them; block them |
| Credential attacker | Guess staff passwords, replay stolen tokens, bypass MFA |
| Malicious applicant | Put script or links in free text hoping staff (or a mail client) will act on it; impersonate staff in the name field |
| Network attacker | Read or alter traffic, hijack sessions |
| Insider with database access | Read personal data directly from a stolen backup or a misconfigured database |

## 2. Controls, by threat

### Authentication (staff)
- **Passwords**: Argon2id (19 MiB, 2 passes, 1 lane: the OWASP minimum profile). 12 to 128 characters; blocklist of common passwords; must not contain the email name; optional breach check (`HIBP_CHECK`, k-anonymity, only 5 hash characters leave the server). No composition rules, per NIST SP 800-63B. `src/auth/password.ts`
- **No user enumeration**: unknown account, wrong password, disabled account and locked account give the same status, message and (by burning an equivalent hash) roughly the same time.
- **Brute force**: failed logins are limited per account (5 / 15 min) *and* per client (20 / 15 min); only failures count. A **database lock** (15 min after 10 consecutive failures) holds even if Redis is wiped or instances disagree. `src/auth/service.ts`, `src/security/limits.ts`
- **Two-step sign-in**: TOTP (RFC 6238, SHA-1, 6 digits, ±1 step), verified against the RFC test vectors. A code works **once** (replay protection). 8 single-use recovery codes, stored as hashes. **Mandatory for staff in production**; until enrolled, a password yields a token scoped only to setup. Enrolment re-asks for the password; an enrolled account cannot be re-enrolled by a session. The TOTP secret is encrypted at rest. `src/auth/totp.ts`
- **Sessions**: 15-minute access JWT (HS256, algorithm, issuer and audience pinned, so `alg: none`, key-confusion and cross-purpose tokens are refused) held in memory by the client; refresh token only in an `HttpOnly; Secure; SameSite=Strict` `__Host-` cookie, **rotated on every use**; presenting an already-used refresh token is treated as theft and **revokes the whole session family**; 14-day absolute limit however active. Every request re-checks that the session is live, the account enabled and the password unchanged since the token was issued, so logout, disablement and password change take effect immediately. The role comes from the database, never from the token. `src/auth/middleware.ts`, `src/auth/tokens.ts`
- **First account and lost phones**: `POST /auth/setup` takes the code that the owner put on the server (`STAFF_SETUP_CODE`, at least 16 characters). Whoever can set the server's variables owns the data anyway, so this gives nobody new power. A code works **once**, wrong ones count as failed sign-ins, and every use is audited. `src/auth/service.ts`
- **A website on another domain** (vercel.app and onrender.com here): browsers drop a `SameSite=Strict` cookie from the API's domain. The page signs in directly, so limits see the visitor's own address, and then asks for the cookie through three routes that its own domain passes on (`vercel.json`). `POST /auth/session` hands it out once per session, within 2 minutes after signing in, so a stolen access token cannot be turned into a long session.

### Authorisation
- Two roles. Reviewers read and move applications through review. Only admins can erase data or read the audit trail. Every staff read and change of personal data is written to the audit log. `src/http/routes/admin.ts`
- Mass assignment is impossible: every body is parsed by a **strict** schema that rejects unknown fields.

### Injection (NoSQL, prototype pollution, header and log injection)
- All input is parsed by zod schemas with length caps; nothing is concatenated into a query.
- Any request body containing a key that starts with `$`, contains `.`, or is `__proto__` / `constructor` / `prototype` is rejected outright (`src/http/middleware.ts`). Query strings are parsed flat (no `a[b]=c` objects). The MongoDB adapter additionally coerces every lookup value to a string.
- Email addresses with CR/LF, quotes, comments or control characters are rejected, so a submitted address cannot inject mail headers; the SMTP layer refuses header values containing line breaks as a second line of defence.
- Logs are structured JSON with redaction of credentials, codes, tokens and personal fields; query strings are never logged.

### Cross-site scripting (XSS) and content injection
- The API only returns JSON, with `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy`, and `Cache-Control: no-store`.
- Free text is normalised (Unicode NFC), stripped of control, zero-width and bidirectional-override characters, and `<` / `>` are neutralised **before storage**. Names are limited to letters, marks, spaces and `' ’ . -`.
- Everything interpolated into an HTML email is HTML-escaped; messages carry **no links**.
- Staff-facing text has URLs defanged (`evil[.]example`) so a link in an application cannot be clicked by accident, and `scanText` raises flags (`contains_link`, `link_shortener`, `punycode_link`, `ip_address_link`, `phishing_phrase`, `markup_in_text`) shown to reviewers.
- **The frontend must still render API text as text** (`textContent`, framework text bindings), never `innerHTML`. See `docs/frontend-integration.md`.

### Cross-site request forgery
- Staff API calls use a bearer token that browsers do not attach on their own. The routes that set or use the cookie (`/auth/session`, `/auth/refresh`, `/auth/logout`) require a whitelisted `Origin` **and** a custom `X-OSSA-CSRF` header (which a cross-site page cannot send without passing CORS), on top of `SameSite=Strict`.
- Any state-changing request carrying an `Origin` that is not on `CORS_ORIGINS` is refused before reaching a handler. CORS is an exact-match allowlist; `*` and `null` are rejected at startup.

### Phishing and impersonation
- **Outbound**: no link, ever, in any email or text; every message carries the applicant's reference code and a plain notice that staff will never ask for passwords or payment by message. The text message says the code must never be read out to anyone.
- **Applicant-supplied text can't be used to phish through us**: names that contain URLs, digits, `@`, markup, or words such as *security, admin, support, verify, password, official, billing* are refused; mixing scripts inside a word (a Cyrillic *а* in "Paypal") is refused; the message field is flagged, not trusted. Notices about existing applications go **only to the mailbox on file**, never to whoever typed the address.
- **Look-alike domains**: internationalised domains are accepted only if each label is a single script; slips and swaps of the big providers ("gmial.com", the names typosquatters register) are rejected with a suggestion; disposable-mail domains are blocked (embedded list plus `DISPOSABLE_DOMAINS_FILE`); the domain must be able to receive mail (`EMAIL_DNS_CHECK`).
- **Email authentication (SPF, DKIM, DMARC) is DNS configuration, not code**: see `docs/DEPLOY.md`. Without it, mail from this service can be spoofed and may be junked.

### Verification of email, phone and name
- **Email**: syntax, canonicalisation (gmail dots/`+tag`, googlemail), disposable and typo checks, MX/A lookup, then **proof of control** with a one-time code.
- **Phone**: parsed with libphonenumber to E.164; only countries on `ALLOWED_PHONE_REGIONS` can be texted; premium-rate, shared-cost, toll-free, pager, UAN, voicemail and personal-number types are refused; VoIP is accepted but flagged; then proof of control with a code.
- **Name**: see above. Names are not proof of identity and the service does not claim they are: verification proves the person controls the mailbox and number.
- **One-time codes**: 6 digits from a CSPRNG, stored only as an HMAC; valid 10 minutes; **5 guesses, counted atomically before comparison** (concurrent guessing cannot exceed it), after which the code is dead even if later guessed right; comparison is constant-time; a new code invalidates the old; resend cooldown 60 s and 3 sends per hour; one use only. The applicant also needs the `verificationToken` returned at submission (a 192-bit secret), so knowing an application id is useless.

### Duplicates
- Lookups use **HMAC blind indexes** of the normalised email, phone and name, so duplicates are found with an indexed equality query while the database holds no readable value.
- Uniqueness is enforced **by the database**, not by check-then-insert: partial unique indexes on active records (email per kind, and phone). Concurrent identical submissions create exactly one record (tested).
- A declined or withdrawn applicant can apply again; an application that is never confirmed expires after `PENDING_TTL_HOURS` and releases its email/phone.
- Similar names (same soundex per word, so *Smith* / *Smyth*) are **flagged for staff**, not blocked, because real people share names.

### Not revealing who has applied (anti-enumeration)
- Submitting details that already belong to someone returns **the same `202` shape** as a new submission, plus an email to the *real owner* ("you already have an application"). The decoy has real code state: wrong guesses are counted and locked, resends hit the same cooldown and hourly cap, and nothing is ever delivered or accepted. A test replays an identical probing script against a real and a decoy application and requires identical answers.
- Verify and resend answer an unknown id, a wrong token and a finished application identically.
- There is deliberately **no "is this email taken?" endpoint**, and the client SDK does not offer one.

### Bots, abuse and cost control
- **Honeypot** field (a filled one gets a convincing success and nothing is stored); **form token** (HMAC-signed ticket: must be at least `MIN_FORM_AGE_MS` old, at most 2 h old, single use); optional **CAPTCHA** (Turnstile or hCaptcha; fails closed); progressive **throttling** (requests slow down past a small allowance rather than being refused); **rate limits** and a **debounce** (table below).
- **SMS pumping**: allowlisted countries, number-type blocks, 3 texts per number per day, 10 per client per day, and a hard global daily budget (`SMS_DAILY_BUDGET`). When the budget is spent, texts stop and the API says so rather than spending more.
- Client identity for limits is the IPv4 address or the **IPv6 /64**, so one subscriber cannot rotate through billions of addresses. `X-Forwarded-For` is trusted only to the configured number of proxies (`TRUST_PROXY`; startup refuses `0` in production).

### Rate limits (all in `src/security/limits.ts`)

| Limit | Counted by | Budget |
|---|---|---|
| Every request | client | 600 / 10 min |
| Form tokens | client | 30 / 10 min |
| Submissions (not those refused for a too new, too old or malformed form token) | client | 5 / hour |
| **Debounce** (fresh submissions) | client | 1 / 2 s |
| Submissions about one person | email or phone | 3 / day |
| Codes sent to one mailbox / one number | email / phone | 5 / day, 3 / day |
| Code sends per application | application | 6 / hour (and 3 / hour per channel) |
| Texts triggered | client; everyone | 10 / day; `SMS_DAILY_BUDGET` / day |
| "You already applied" notices | email | 1 / day |
| Code entry | client; application | 30 / 15 min; 20 / hour (and 5 per code) |
| Staff login failures | client; account | 20 / 15 min; 5 / 15 min |
| Second-factor failures | client; sign-in attempt | 20 / 15 min; 5 / 5 min |
| Refresh | session; client, for unknown tokens | 60 / 15 min each |
| Password / MFA enrolment attempts | user | 5 / hour |
| Staff API | user | 300 / 15 min |

State lives in Redis (shared by every instance). If Redis is unreachable the limiter falls back to per-instance memory rather than failing open.

### Idempotency and double submission
Every submission is executed once. A repeat with the same `Idempotency-Key` returns the original response (`Idempotent-Replay: true`) and does no new work; a repeat while the first is running gets `409`; the same key with different content gets `422`; without a key, an identical body from the same client within two minutes is treated as the same request. Failures are not remembered, so a corrected retry works.

### Data protection
- Name, email, phone, message and staff notes are encrypted at rest with **AES-256-GCM**, bound to the record and field (`AAD = id:field`), so a ciphertext copied to another record or field fails to decrypt. Tampering is detected.
- Four independent 32-byte secrets (`JWT_SECRET`, `HMAC_KEY`, `DATA_ENCRYPTION_KEY`, `BLIND_INDEX_KEY`), required and mutually distinct in production.
- Client IP and user agent are stored only as keyed hashes (for abuse analysis, not identification).
- **Erasure**: an admin can anonymise an application: personal fields and lookup keys are removed, the row stays for statistics and audit continuity.
- Pending applications expire automatically.

### Transport and platform
HSTS (production), `Secure` cookies, SMTP requires TLS ≥ 1.2, request body limit 16 KB, JSON only (`415` otherwise), header/request/keep-alive timeouts (slow-connection attacks), Argon2 input capped at 128 characters (hash-DoS), graceful shutdown. Container runs as a non-root user with a read-only root filesystem and no capabilities (`docker-compose.yml`). The server **refuses to start** in production if any of these is misconfigured, and lists every problem at once.

## 3. How the controls are verified

`npm test` runs more than 300 automated tests (unit, API end-to-end with supertest, and the browser SDK over real HTTP). They include the attack cases above: operator injection, prototype pollution, forged and `alg:none` tokens, token reuse, CSRF, CORS, code brute-force and concurrency, duplicate races, enumeration probes, XSS in mail, header injection, mixed-script names, rate-limit and throttle behaviour, replay, key tampering and AAD binding. A shared **store contract suite** runs against the in-memory store and, when you set `MONGO_URI`, against MongoDB. Redis behaviour is tested when `REDIS_TEST_URL` is set.

## 4. What this does NOT cover (read this)

- **The MongoDB adapter has been tested against a throwaway MongoDB 8.3, not against MongoDB Atlas.** All 72 contract tests passed on 24 December 2026. After changing anything in `src/store/`, run `MONGO_URI=mongodb://… npm run test:mongo` against a disposable database again.
- **Twilio SMS, SMTP delivery and the live CAPTCHA endpoints have not been called**, only exercised through test doubles. Do the smoke tests in `docs/DEPLOY.md`.
- **Email authentication (SPF/DKIM/DMARC), TLS certificates, DNS and the reverse proxy are your deployment's job.** Nothing in code can make a spoofable domain safe.
- **Network-layer DoS** (volumetric floods) needs a CDN or WAF in front. The app limits per client; it cannot absorb a botnet.
- **Staff lock-out is a trade-off.** Anyone who knows a staff email can lock that account for 15 minutes by failing logins. The lock is short, audited (`auth.account_locked`), and can be cleared with `npm run create-admin`. Alert on it.
- **TOTP replay protection has a tiny race window**: two perfectly simultaneous requests with the same valid code could both pass. Exploiting it needs the password *and* a fresh code.
- **Probing residue**: a decoy matches a real application's behaviour step for step, but the real one also draws on per-mailbox daily sending caps. A patient attacker could still, after about an hour of probing a single address (and they get 3 submissions per address per day), see a difference. The cost is high and the information is low; it is not zero.
- **Key rotation is not automated.** Ciphertexts are versioned (`v1.`), leaving room for a second key, but there is no re-encryption tool. Losing `DATA_ENCRYPTION_KEY` makes stored data unreadable; losing `BLIND_INDEX_KEY` breaks duplicate detection for existing records. Back both up separately from the database.
- **No retention schedule is imposed** beyond pending-application expiry. Decide how long accepted/declined records are kept and run erasure accordingly; the data-protection law that applies to you decides, not this code.
- **Staff see all applicants.** There is no per-staff data scoping; access is controlled by role and audited, not restricted by record.
- **Phone verification proves control of a number, not identity.** VoIP numbers are flagged, not refused.
- **The name fuzzy match is a heuristic** (soundex per word). It misses spelling pairs with different first letters (Catherine/Katherine) and flags some unrelated names.
- **The website has no CAPTCHA widget yet.** It uses the form token, honeypot and code-entry step; add the widget before setting `CAPTCHA_PROVIDER`, or every submission will be refused.
- **This has not had an independent penetration test or code audit.** The tests show the controls work as designed; they cannot show the design has no gaps. Get a review before handling real personal data.
