# Wiring the website to this API

**Status:** the website in `frontend/` is connected (`src/lib/api/`, `src/pages/Apply.tsx`, `src/meet/lib/visit.ts`). The notes below explain the flow and how to connect another site:

1. Copy `client/ossa-api.ts` and `client/debounce.ts` into the site (they have no dependencies).
2. Add the site's origin to `CORS_ORIGINS` on the API (exact, e.g. `https://ossa.example`).
3. Change the form flow from "send → done" to **send → enter codes → done**.

## The form

```ts
import { OssaClient, OssaApiError } from './ossa-api';
import { singleFlight, cooldown } from './debounce';

const api = new OssaClient({ baseUrl: 'https://api.ossa.example' });

// When the form opens: get the one-use ticket early so it is old enough by the time they finish typing.
form.addEventListener('focusin', () => void api.prepare(), { once: true });

const submit = singleFlight(async () => {
  setBusy(true);
  try {
    const started = await api.submitApplication({
      intent, name, email, phone, tier, programmes, experience, message,
      consent: consentCheckbox.checked as true,
      website: honeypot.value,            // hidden input, must stay empty
      captchaToken,                       // from Turnstile / hCaptcha when enabled
    });
    showCodeStep(started);                // keep `started` in memory only
  } catch (e) {
    if (e instanceof OssaApiError && e.isValidation) showFieldErrors(e.fields);   // { email: '…', name: '…' }
    else if (e instanceof OssaApiError && e.isRateLimited) showWait(e.retryAfterSec);
    else showGenericError(e);
  } finally {
    setBusy(false);
  }
});
button.addEventListener('click', submit);   // a second click while sending reuses the first request
```

Use `singleFlight` (or disable the button) for submit; use `debounce` only for things like live validation. The SDK also sends an `Idempotency-Key`, so even a retry after a dropped connection cannot create two applications.

## The code step

```ts
// started.verify = { email: true, phone: true|false }
async function onCode(channel: 'email' | 'phone', code: string) {
  try {
    const r = await api.verify(started, channel, code);
    if (r.status === 'submitted') showThanks(r.reference);
    else showRemaining(r.remaining);        // e.g. ['phone']
  } catch (e) {
    if (e instanceof OssaApiError) {
      if (e.code === 'too_many_attempts') offerNewCode();   // the code is dead after 5 wrong tries
      else if (e.code === 'code_expired') offerNewCode();
      else showError(e.message);
    }
  }
}
cooldown(started.resendAfterSec, (left) => resendButton.disabled = left > 0);
resendButton.onclick = () => api.resend(started, 'email');
```

Show the **reference code** (`MEET-…`) on the thank-you screen; the emails quote the same code, which helps people tell our messages from imitations.

## Do not
- Do **not** show "this email is already registered". The API deliberately answers the same way; the person is told by email instead. A message like "If these details are new, we've sent a code to your email" is accurate in both cases.
- Do **not** put `verificationToken`, access tokens or recovery codes in `localStorage`, cookies you set, or the URL.
- Do **not** render any API text with `innerHTML`. Use `textContent` or your framework's normal text binding. Names, messages and staff notes are user-supplied.

## Honeypot
Add a text input named `website`, hidden with CSS (`position:absolute; left:-9999px`), `tabindex="-1"`, `autocomplete="off"`, `aria-hidden="true"`. People never fill it; many bots do.

## CAPTCHA (optional, recommended in production)
Set `CAPTCHA_PROVIDER=turnstile` (or `hcaptcha`) and `CAPTCHA_SECRET` on the API, render the provider's widget in the form, and pass its token as `captchaToken`.

## Staff screens
`OssaAdminClient` handles sign-in, second factor, silent refresh and the staff endpoints. The refresh cookie is `SameSite=Strict`, so either the API is on the **same site** as the admin page, or the page's own domain passes on `/api/v1/auth/session`, `/refresh` and `/logout` and the client gets `sessionUrl: ''`. The admin panel of the website (`frontend/src/admin`) does the second.
