/**
 * Both forms in a real Chrome, talking to the real backend. The backend keeps
 * everything in memory and prints its emails, so no database or mailbox is used.
 *
 *   (cd ../backend && npm ci) && npm ci && npm run test:browser
 *
 * Set CHROME_PATH if Chrome is not installed in the usual place.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

let outDir, site, siteUrl, apiPort, api, browser, printed;

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

async function until(what, check, ms = 12_000) {
  const end = Date.now() + ms;
  for (;;) {
    const found = await check();
    if (found) return found;
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

before(async () => {
  apiPort = await freePort();
  outDir = await mkdtemp(join(tmpdir(), 'site-'));
  process.env.VITE_API_URL = `http://127.0.0.1:${apiPort}`; // wins over .env.production
  await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true } });
  site = await preview({ root, logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port: await freePort() } });
  siteUrl = `http://127.0.0.1:${site.httpServer.address().port}`;
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  await site?.close();
  if (outDir) await rm(outDir, { recursive: true, force: true });
});

// A fresh backend for each test: nothing saved, no limits used up.
beforeEach(async () => {
  printed = '';
  api = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: join(root, '../backend'),
    env: { PATH: process.env.PATH, PORT: String(apiPort), HOST: '127.0.0.1', LOG_LEVEL: 'silent', DATA_STORE: 'memory', CORS_ORIGINS: siteUrl, EMAIL_DNS_CHECK: 'off' },
  });
  for (const stream of [api.stdout, api.stderr]) stream.on('data', (d) => (printed += d));
  await until('the backend', () => fetch(`http://127.0.0.1:${apiPort}/healthz`).then((r) => r.ok, () => false));
});

afterEach(async () => {
  for (const context of browser?.contexts() ?? []) await context.close();
  if (api.exitCode === null) {
    const gone = new Promise((r) => api.once('exit', r));
    api.kill();
    await gone;
  }
});

/** The nth six-digit code sent to this address or number. */
const codeSentTo = (to, nth = 1) =>
  until(`code ${nth} for ${to}`, () => {
    const messages = printed.split(/\n\[(?:mail|sms) → /).filter((m) => m.startsWith(`${to}]`));
    return messages[nth - 1]?.match(/\b\d{6}\b/)?.[0];
  });

async function open(path, options = {}) {
  const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 1280, height: 900 }, ...options });
  await context.addInitScript(() => sessionStorage.setItem('ossa:intro', '1')); // skip the opening sequence
  const page = await context.newPage();
  if (path) await page.goto(siteUrl + path);
  return page;
}

const heading = (page, name) => page.getByRole('heading', { name });

async function fillApplication(page, email, phone = '') {
  await page.getByLabel('Full name').fill('Test Applicant');
  await page.getByLabel('Email', { exact: true }).fill(email);
  if (phone) await page.getByLabel('Phone').fill(phone);
  await page.getByText(/^I agree that/).click();
}
const sendApplication = (page) => page.locator('form button[type=submit]').click();

async function enterCode(page, code) {
  await page.getByLabel('Six-digit code').fill(code);
  await page.getByRole('button', { name: 'Confirm' }).click();
}

const visitForm = (page) => page.getByRole('form', { name: 'Book a visit' });

async function fillVisit(page, email) {
  const form = visitForm(page);
  await form.getByLabel('Name').fill('Test Visitor');
  await form.getByLabel('Email').fill(email);
  await form.locator('input[name=visit-day]:not(:disabled)').first().check({ force: true });
  await form.getByLabel(/Morning/).check({ force: true });
}

/** Hold a request back until the returned function is called, to look at the page while it is sending. */
async function hold(page, path) {
  let release;
  const gate = new Promise((r) => (release = r));
  let arrived;
  const sending = new Promise((r) => (arrived = r));
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() === 'POST') {
      arrived();
      await gate;
    }
    await route.continue();
  });
  return { sending, release };
}

/** Fully inside the window, below the fixed bar, and holding the focus. */
async function assertShown(page, name) {
  const target = heading(page, name);
  await target.waitFor();
  await until(`"${name}" to be on screen`, () =>
    target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const bar = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      return r.top >= bar && r.bottom <= innerHeight;
    }), 4000);
  assert.ok(await target.evaluate((el) => el === document.activeElement), `"${name}" has the focus`);
}

/** The home page is showing, scrolled to this section. */
const assertAtTop = (page, selector) =>
  until(`${selector} at the top of the window`, () =>
    page.evaluate((s) => Math.abs(document.querySelector(s)?.getBoundingClientRect().top ?? Infinity) < 120, selector), 6000);

test('sending the same answers again after "Change my details" starts afresh, with a code that works', async () => {
  const page = await open('/apply', { reducedMotion: 'reduce' });
  await fillApplication(page, 'again@example.com', '+91 98765 43210');
  await sendApplication(page);
  await heading(page, 'Check your email.').waitFor();
  await enterCode(page, await codeSentTo('again@example.com'));
  await heading(page, 'Check your phone.').waitFor();

  await page.getByRole('button', { name: 'Change my details' }).click();
  await sendApplication(page);
  await heading(page, 'Check your email.').waitFor();
  await enterCode(page, await codeSentTo('again@example.com', 2));
  await heading(page, 'Check your phone.').waitFor();
});

test('on a phone, the code step and the thank-you are on screen and have the focus', async () => {
  const page = await open('/apply', PHONE);
  await fillApplication(page, 'phone@example.com');
  await sendApplication(page);
  await assertShown(page, 'Check your email.');
  await enterCode(page, await codeSentTo('phone@example.com'));
  await assertShown(page, /^Thank you/);
});

test('the code step names the address that was sent, not one typed while sending', async () => {
  const page = await open('/apply', { reducedMotion: 'reduce' });
  await fillApplication(page, 'sent@example.com');
  const { sending, release } = await hold(page, '/api/v1/applications');
  await sendApplication(page);
  await sending;
  await page.getByLabel('Email', { exact: true }).fill('typed-later@example.com');
  release();
  await heading(page, 'Check your email.').waitFor();
  await page.getByText('sent@example.com', { exact: true }).waitFor({ timeout: 2000 });
  assert.equal(await page.getByText('typed-later@example.com').count(), 0);
});

test('the visit confirmation shows what was sent, not what was changed while sending', async () => {
  const page = await open('/', { reducedMotion: 'reduce' });
  const form = visitForm(page);
  const days = form.locator('input[name=visit-day]:not(:disabled)');
  await form.getByLabel('Name').fill('Test Visitor');
  await form.getByLabel('Email').fill('sent@example.com');
  await days.nth(2).check({ force: true });
  await form.getByLabel(/Morning/).check({ force: true });
  const chosen = await form.locator('.field__echo').innerText();

  const { sending, release } = await hold(page, '/api/v1/visits');
  await form.getByRole('button', { name: 'Send request' }).click();
  await sending;
  await form.getByLabel('Email').fill('typed-later@example.com');
  await days.nth(5).check({ force: true });
  await form.getByLabel(/Evening/).check({ force: true });
  release();

  await heading(page, 'Request sent.').waitFor();
  const text = await page.locator('.visit-done').innerText();
  assert.match(text, /VISIT-/);
  assert.ok(text.includes('sent@example.com') && !text.includes('typed-later'), text);
  assert.ok(text.includes(chosen) && text.includes('in the morning'), text);
});

test('"Book a tour" on the application page asks for a viewing, before and after an application', async () => {
  const page = await open('/apply', { reducedMotion: 'reduce' });
  const sent = [];
  page.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/applications') && sent.push(r.postDataJSON().intent));
  await fillApplication(page, 'tour@example.com');
  await page.getByRole('link', { name: 'Book a tour' }).click();
  await heading(page, 'Request a viewing.').waitFor();
  assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), 'tour@example.com', 'answers are kept');
  await sendApplication(page);
  await enterCode(page, await codeSentTo('tour@example.com'));
  await heading(page, /^Thank you/).waitFor();

  // The finished request does not stand in the way of an application.
  await page.getByRole('link', { name: 'Apply for membership' }).click();
  await heading(page, /^Apply to/).waitFor();
  await sendApplication(page);
  await heading(page, 'Check your email.').waitFor();
  assert.deepEqual(sent, ['viewing', 'apply']);
});

test('sending a visit again after a failure does not save it twice', async () => {
  const page = await open('/', { reducedMotion: 'reduce' });
  await fillVisit(page, 'retry@example.com');

  // The server saves the first request, but its answer never reaches the page.
  let saved;
  await page.route('**/api/v1/visits', async (route) => {
    if (route.request().method() !== 'POST' || saved) return route.continue();
    saved = await (await route.fetch()).json();
    await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': siteUrl, 'access-control-allow-credentials': 'true' }, json: { error: { code: 'lost', message: 'Lost.' } } });
  });
  const send = visitForm(page).getByRole('button', { name: 'Send request' });
  await send.click();
  await page.getByText('Your request could not be sent.').waitFor();
  await send.click();
  await heading(page, 'Request sent.').waitFor();
  assert.ok((await page.locator('.visit-done').innerText()).includes(saved.reference), 'the same reference as the first time');
});

test('a request sent while the server sleeps waits for it, and goes through once it is up', async () => {
  const page = await open('', { reducedMotion: 'reduce' });
  await page.clock.install(); // so a minute passes quickly
  // The host turns requests away until the server is up. The page only sees a failed fetch.
  let asleep = true;
  await page.route('**/api/v1/**', (route) => (asleep ? route.abort() : route.continue()));
  await page.goto(siteUrl);
  await fillVisit(page, 'patient@example.com');
  await visitForm(page).getByRole('button', { name: 'Send request' }).click();

  const seconds = async (n) => {
    for (let i = 0; i < n; i++) await page.clock.runFor(1000);
  };
  await seconds(50);
  assert.match(await visitForm(page).innerText(), /waking up/);
  const token = page.waitForResponse('**/api/v1/forms/token');
  asleep = false;
  await seconds(10);
  await token;
  await heading(page, 'Request sent.').waitFor();
});

test('the application page is MEET throughout, and each link to the home page lands on its section', async () => {
  const page = await open('/apply', { reducedMotion: 'reduce' });
  await heading(page, 'Apply to MEET.').waitFor({ timeout: 5000 });
  assert.doesNotMatch(await page.locator('body').innerText(), /ossa/i);
  const links = await page.locator('footer a[href*="#"]').evaluateAll((all) => all.map((a) => [a.innerText, a.hash]));
  assert.ok(links.length > 0);
  for (const [label, hash] of links) {
    await page.goto(siteUrl + '/apply');
    await page.locator('footer').getByRole('link', { name: label, exact: true }).click();
    await assertAtTop(page, hash);
  }
});

test('a link to the home page lands on its section through the page transition too', async () => {
  const page = await open('/apply');
  await page.locator('footer').getByRole('link', { name: 'Joining' }).click();
  await assertAtTop(page, '#join');
});

test('opening a link to a section, such as a shared /#visit, lands on it', async () => {
  for (const options of [{}, { reducedMotion: 'reduce' }, PHONE]) {
    const page = await open('/#visit', options);
    await assertAtTop(page, '#visit');
  }
});
