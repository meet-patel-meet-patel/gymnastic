# MEET API reference

Base path `/api/v1`. JSON in, JSON out. Every response carries `X-Request-Id`; every error has this shape:

```json
{ "error": { "code": "validation_failed", "message": "Please check the highlighted fields.", "details": { "fields": { "email": "Please enter a valid email address." } }, "requestId": "…" } }
```

Rate-limited responses (`429`) include `Retry-After` (seconds). Requests with a body must be `Content-Type: application/json` (otherwise `415`) and at most 16 KB (`413`).

Browsers must call from an origin listed in `CORS_ORIGINS`. Writes from any other `Origin` get `403`.

## Public (the website form)

### `GET /forms/token`
Returns `{ "token": "…", "minAgeMs": 2500 }`. Fetch when the form opens. The token is signed, single-use, must be older than `minAgeMs` and younger than 2 hours. A submission refused because its token is too new, too old or malformed does not count towards the hourly limit.

### `POST /applications`
Headers: `X-Form-Token` (required), `Idempotency-Key` (recommended: 16 to 128 chars of `A-Z a-z 0-9 _ -`; reuse it when retrying).

```json
{
  "intent": "apply",              // "apply" | "viewing"
  "name": "Amara Okafor",
  "email": "amara@example.com",
  "phone": "+44 7400 123456",     // optional for "viewing"; ignored there
  "tier": "residence",            // required for "apply": entree | residence | patron
  "programmes": ["robur"],        // robur | cursus | anima | quies
  "experience": "steady",         // new | steady | seasoned
  "message": "Free text, ≤ 1000 characters",
  "consent": true,                // must be true
  "website": "",                  // honeypot: leave empty (hidden input)
  "captchaToken": "…"             // when CAPTCHA is enabled
}
```
Unknown fields are rejected (`422`).

**`202`** (always the same shape, whether or not the details were new):
```json
{ "applicationId": "app_…", "reference": "MEET-7K4Q-X2MR", "verificationToken": "…",
  "verify": { "email": true, "phone": true }, "expiresInSec": 600, "resendAfterSec": 60 }
```
Codes are now on their way to the email (and phone if `verify.phone`). Keep `applicationId` and `verificationToken` in memory for the next steps.

Errors: `422 validation_failed` (per-field messages), `400 form_invalid | form_expired | form_used` (fetch a new token), `429 too_fast | rate_limited`, `400 captcha_failed`, `409 request_in_progress`, `422 idempotency_key_reuse`, `400 invalid_idempotency_key`, `413`, `415`.

### `POST /applications/:id/verify`
```json
{ "channel": "email", "code": "042917", "verificationToken": "…" }
```
`200`: `{ "status": "pending_verification" | "submitted", "verified": { "email": true, "phone": false }, "remaining": ["phone"], "reference": "MEET-…" }`. When `status` is `submitted`, the application has reached staff.

Errors: `400 invalid_code` (wrong code, wrong id/token, or not applicable: deliberately indistinguishable), `400 code_expired`, `429 too_many_attempts` (5 wrong guesses kill the code; ask for a new one), `429 rate_limited`, `422` (code is not six digits).

### `POST /applications/:id/resend`
```json
{ "channel": "email", "verificationToken": "…" }
```
`202 { "resendAfterSec": 60 }`. Errors: `429 resend_too_soon` (with `Retry-After`), `429 rate_limited` (3 per hour), `400 cannot_resend`.

### `POST /visits`
A request to visit the club. Headers as for `POST /applications`.
```json
{
  "name": "Amara Okafor",
  "email": "amara@example.com",
  "phone": "+44 7400 123456",     // optional
  "day": "2026-03-03",            // tomorrow onward, two weeks, not a Sunday
  "time": "morning",              // morning | midday | evening
  "interests": ["strength"],      // strength | conditioning | recovery
  "membership": "club",           // optional: club | performance | private
  "note": "Free text, ≤ 500 characters",
  "website": "",                  // honeypot
  "captchaToken": "…"             // when CAPTCHA is enabled
}
```
**`202`**: `{ "status": "received", "reference": "VISIT-7K4Q-X2MR" }`. The request is saved at once. The email address is **not** verified, so nothing is sent to it; staff reply themselves. Limits: 5 per hour per client, 3 per day per email address. Errors as for `POST /applications`.

## Staff authentication

Access tokens go in `Authorization: Bearer …` and live in memory only. The refresh token is an `HttpOnly` cookie (`__Host-ossa_rt` in production) that the browser manages. Cookie routes need the site's `Origin` **and** header `X-OSSA-CSRF: 1`, and `credentials: 'include'`.

| Route | Body | Result |
|---|---|---|
| `POST /auth/login` | `{ email, password }` | `{ status: "ok", accessToken, expiresIn, scope: "full", user }` + cookie; or `{ status: "mfa_required", mfaToken }`; or `{ status: "mfa_setup_required", accessToken, scope: "setup", user }` (no cookie) |
| `POST /auth/mfa/verify` | `{ mfaToken, code }` (6-digit code or a recovery code) | as `ok` above |
| `POST /auth/session` | none (bearer token, `full` scope) | `204` + cookie. For a website on another domain: sign in directly, then ask for the cookie through the website's own domain. Once per session and within 2 minutes after signing in, else `409 session_kept` |
| `POST /auth/refresh` | none (cookie) | new `accessToken` + rotated cookie. `401` clears the cookie |
| `POST /auth/logout` | none (cookie) | `204`, session ended everywhere |
| `GET /auth/me` | | `{ user, scope }` (works with `setup` scope) |
| `POST /auth/password` | `{ current, next }` | `204`; all sessions ended |
| `POST /auth/mfa/enroll` | `{ password }` (`setup` scope allowed) | `{ secret, otpauthUri }` for an authenticator app |
| `POST /auth/setup` | `{ code, email, password, role? }` | `204`. Makes an account, or opens an existing one again: new password, second step off, signed out everywhere, same role. `code` is `STAFF_SETUP_CODE`; each works once. `409 setup_closed` without one |
| `POST /auth/mfa/activate` | `{ code }` | `{ recoveryCodes: [8] }` (shown once); all sessions ended: sign in again |

Errors: `401 invalid_credentials` (same for unknown, wrong, disabled and locked), `429 rate_limited`, `401 invalid_code`, `401 unauthenticated`, `403 forbidden`, `422 weak_password | breached_password`, `409 mfa_already_enabled`.

## Staff (needs a `full` session; roles `admin` and `reviewer` unless noted)

### `GET /admin/applications`
Query (all optional, unknown parameters are rejected): `status`, `kind` (`application|viewing`), `email` (exact, normalised), `reference` (`MEET-XXXX-XXXX`; codes given out before the club was renamed start with `OSSA-`), `limit` (1 to 100, default 25), `cursor`.
`{ "items": [AdminApplication], "nextCursor": "…" }`, newest first.

### `GET /admin/applications/:id`
One `AdminApplication`:
```json
{ "id": "app_…", "reference": "MEET-…", "kind": "application", "status": "submitted",
  "name": "…", "email": "…", "phone": "+44…", "message": "links appear as evil[.]example", "notes": "…",
  "tier": "residence", "programmes": ["robur"], "experience": "steady",
  "flags": ["contains_link", "possible_duplicate_name"], "possibleDuplicates": ["app_…"],
  "emailVerifiedAt": "…", "phoneVerifiedAt": "…", "createdAt": "…", "submittedAt": "…", "reviewedAt": "…", "reviewedBy": "adm_…" }
```

### `PATCH /admin/applications/:id`
`{ "status": "in_review" | "submitted" | "accepted" | "waitlisted" | "declined" | "withdrawn", "note": "≤ 500 chars" }`: one of them, or both.
Allowed transitions: `submitted → in_review | accepted | waitlisted | declined`; `in_review → submitted | accepted | waitlisted | declined`; `waitlisted → submitted | in_review | accepted | declined`; `accepted → submitted | in_review | waitlisted | withdrawn`; `declined → submitted | in_review | waitlisted`; `withdrawn → accepted`. Anything else is `409 bad_transition`. `declined` and `withdrawn` release the email/phone; `409 applied_again` if the person has applied anew since. `409 changed_meanwhile` if someone else changed it first.

### `DELETE /admin/applications/:id` (admin only)
`204`. Erases personal data, keeps the row. Idempotent.

### Visits
| Route | Notes |
|---|---|
| `GET /admin/visits` | Query: `status`, `day`, `email`, `reference` (`VISIT-XXXX-XXXX`), `limit`, `cursor`. Newest first. |
| `GET /admin/visits/:id` | One visit, decrypted. |
| `PATCH /admin/visits/:id` | `{ "status"?, "note"? }`, at least one. `requested → confirmed \| declined \| cancelled`; `confirmed → requested \| completed \| cancelled`; `declined → requested`; `completed → confirmed`; `cancelled → requested \| confirmed`. |
| `DELETE /admin/visits/:id` | Admin only. Erases personal data, keeps the row. |

### `GET /admin/overview`
How many visits and applications have each status, and when one of them last changed: `{ "visits": { "requested": { "count": 3, "changedAt": "…" }, … }, "applications": { … } }`. No personal data, so it is not audited and can be asked often.

### `GET /admin/audit` (admin only)
Query: `limit` (≤ 200), `cursor`, `action` (e.g. `auth.login`). Events carry actor, action, outcome, target, hashed client, request id; never personal data.

Audited actions: `auth.login`, `auth.password_ok`, `auth.login_setup_scope`, `auth.account_locked`, `auth.mfa`, `auth.mfa_enabled`, `auth.mfa_enrol`, `auth.recovery_code_used`, `auth.refresh_reuse`, `auth.logout`, `auth.password_change`, `auth.setup`, `application.list`, `application.view`, `application.status`, `application.note`, `application.erase`, `visit.list`, `visit.view`, `visit.status`, `visit.note`, `visit.erase`.

## Operations
`GET /healthz` is liveness (never rate limited). `GET /readyz` checks the database (`200` / `503`).

## Error codes
`validation_failed` `invalid_json` `payload_too_large` `unsupported_media_type` `invalid_request` `invalid_idempotency_key` `idempotency_key_reuse` `request_in_progress` `form_invalid` `form_expired` `form_used` `too_fast` `captcha_failed` `invalid_code` `code_expired` `too_many_attempts` `resend_too_soon` `cannot_resend` `rate_limited` `invalid_credentials` `unauthenticated` `forbidden` `weak_password` `breached_password` `mfa_already_enabled` `no_enrolment` `setup_closed` `session_kept` `bad_transition` `applied_again` `changed_meanwhile` `bad_cursor` `not_found` `try_again` `internal`
