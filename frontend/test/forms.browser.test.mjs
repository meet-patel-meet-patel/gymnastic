/**
 * Both forms, and every page of the site, in a real Chrome. The forms talk to the real
 * backend, which keeps everything in memory and prints its emails: no database and no
 * mailbox is used, and the browser cannot reach any other computer.
 *
 *   (cd ../backend && npm ci) && npm ci && npm run test:browser
 *
 * Set CHROME_PATH if Chrome is not installed in the usual place.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const CALM = { reducedMotion: 'reduce' };

const outDirs = [];
const sites = [];
let siteUrl, apiPort, api, browser, printed;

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

/** Build the site for this backend ('' for none) and serve it. */
async function serve(backend) {
  const outDir = await mkdtemp(join(tmpdir(), 'site-'));
  outDirs.push(outDir);
  process.env.VITE_API_URL = backend; // wins over .env.production
  await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true } });
  const site = await preview({ root, logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port: await freePort() } });
  sites.push(site);
  return `http://127.0.0.1:${site.httpServer.address().port}`;
}

before(async () => {
  apiPort = await freePort();
  siteUrl = await serve(`http://127.0.0.1:${apiPort}`);
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  for (const site of sites) await site.close();
  for (const dir of outDirs) await rm(dir, { recursive: true, force: true });
});

const running = () => api && api.exitCode === null && api.signalCode === null;

// A fresh backend for each test: nothing saved, no limits used up. These run for the
// parts of a test too, so a backend that is still up is used, not started twice.
beforeEach(async () => {
  printed = '';
  if (running()) return;
  api = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: join(root, '../backend'),
    env: { PATH: process.env.PATH, PORT: String(apiPort), HOST: '127.0.0.1', LOG_LEVEL: 'silent', DATA_STORE: 'memory', CORS_ORIGINS: siteUrl, EMAIL_DNS_CHECK: 'off' },
  });
  for (const stream of [api.stdout, api.stderr]) stream.on('data', (d) => (printed += d));
  await until('the backend', () => fetch(`http://127.0.0.1:${apiPort}/healthz`).then((r) => r.ok, () => false));
});

afterEach(async () => {
  for (const context of browser?.contexts() ?? []) await context.close();
  if (running()) {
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

async function open(path, options = {}, site = siteUrl) {
  const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 1280, height: 900 }, ...options });
  await context.route((url) => url.hostname !== '127.0.0.1', (route) => route.abort());
  const page = await context.newPage();
  if (path) await page.goto(site + path);
  return page;
}

const heading = (page, name) => page.getByRole('heading', { name });
const pathOf = (page) => {
  const { pathname, search, hash } = new URL(page.url());
  return pathname + search + hash;
};
const main = (page) => page.getByRole('main');

/* ---------------------------------------------------------------- filling in the forms */

async function fillApplication(page, email, phone = '') {
  await page.getByLabel('Full name').fill('Test Applicant');
  await page.getByLabel('Email').fill(email);
  if (phone) await page.getByLabel('Phone').fill(phone);
  await page.getByRole('checkbox', { name: /^I agree that/ }).check();
}
const applyButton = (page) => page.getByRole('button', { name: /^(Apply for|Sending)/ });
const sendApplication = (page) => applyButton(page).click();
const membership = (page, name) => page.getByRole('radiogroup', { name: 'Membership' }).getByRole('radio', { name });

async function enterCode(page, code) {
  await page.getByLabel('Six-digit code').fill(code);
  await page.getByRole('button', { name: 'Confirm' }).click();
}

const visitForm = (page) => page.getByRole('form', { name: 'Book a visit' });
const visitButton = (page) => visitForm(page).getByRole('button', { name: /^Send/ });
const openDays = (page) => visitForm(page).getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { disabled: false });
const partOfDay = (page, name) => visitForm(page).getByRole('radiogroup', { name: 'Time of day' }).getByRole('radio', { name });

async function fillVisit(page, email) {
  await openDays(page).first().check();
  await partOfDay(page, /Morning/).check();
  await visitForm(page).getByLabel('Name').fill('Test Visitor');
  await visitForm(page).getByLabel('Email').fill(email);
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

/* ---------------------------------------------------------------- looking at the page */

/** Fully inside the window, below the fixed bar, and holding the focus. */
async function assertShown(page, target, what) {
  await target.waitFor();
  await until(`${what} to be on screen`, () =>
    target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const bar = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      return r.top >= bar && r.bottom <= innerHeight;
    }), 4000);
  assert.ok(await target.evaluate((el) => el === document.activeElement), `${what} has the focus`);
}

/** Scrolled so that this element starts near the top of the window. */
const assertAtTop = (page, selector) =>
  until(`${selector} at the top of the window`, () =>
    page.evaluate((s) => Math.abs(document.querySelector(s)?.getBoundingClientRect().top ?? Infinity) < 120, selector), 6000);

const assertAddress = (page, address) => until(`the address ${address}, not ${pathOf(page)}`, () => pathOf(page) === address, 6000);

/** Would the browser ask before this page is closed or reloaded? */
const asks = (page) => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));

/* ================================================================ applying for membership */

test('sending the same answers again after "Change my details" starts afresh, with a code that works', async () => {
  const page = await open('/apply', CALM);
  await fillApplication(page, 'again@example.com', '+91 98765 43210');
  await page.getByRole('checkbox', { name: 'Strength' }).check();
  await sendApplication(page);
  await heading(page, 'Check your email.').waitFor();
  await enterCode(page, await codeSentTo('again@example.com'));
  await heading(page, 'Check your phone.').waitFor();

  await page.getByRole('button', { name: 'Change my details' }).click();
  await assertShown(page, heading(page, 'Apply for membership'), 'the start of the form');
  assert.equal(await page.getByLabel('Full name').inputValue(), 'Test Applicant');
  assert.ok(await page.getByRole('checkbox', { name: 'Strength' }).isChecked(), 'every answer is kept');
  await sendApplication(page);
  await heading(page, 'Check your email.').waitFor();
  await enterCode(page, await codeSentTo('again@example.com', 2));
  await heading(page, 'Check your phone.').waitFor();
});

test('on a phone, the code step and the thank-you are on screen and have the focus', async () => {
  const page = await open('/apply', PHONE);
  await fillApplication(page, 'phone@example.com');
  await sendApplication(page);
  await assertShown(page, heading(page, 'Check your email.'), 'the code step');
  await enterCode(page, await codeSentTo('phone@example.com'));
  await assertShown(page, heading(page, /^Thank you/), 'the thank-you');
  assert.match(await main(page).innerText(), /Your reference\s+MEET-/);
});

test('the code step names the address that was sent, not one typed while sending', async () => {
  const page = await open('/apply', CALM);
  await fillApplication(page, 'sent@example.com');
  const { sending, release } = await hold(page, '/api/v1/applications');
  await sendApplication(page);
  await sending;
  await page.getByLabel('Email').fill('typed-later@example.com');
  await membership(page, /Private/).check();
  release();
  await heading(page, 'Check your email.').waitFor();
  await page.getByText('sent@example.com', { exact: true }).waitFor({ timeout: 2000 });
  assert.equal(await page.getByText('typed-later@example.com').count(), 0);

  await enterCode(page, await codeSentTo('sent@example.com'));
  await heading(page, /^Thank you/).waitFor();
  assert.match(await page.getByRole('list', { name: 'Your application' }).textContent(), /Performance/, 'the membership that was sent');
});

test('a wrong code is explained at the field, and a new one can be asked for after the countdown', async () => {
  const page = await open('/apply', CALM);
  // A short countdown on the page. The server keeps to its own.
  await page.route('**/api/v1/applications', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), resendAfterSec: 4 } });
  });
  let asked = 0;
  page.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/resend') && asked++);
  await fillApplication(page, 'wrong@example.com');
  await sendApplication(page);
  const again = page.getByRole('button', { name: /^Send a new code/ });
  await again.waitFor();
  assert.match(await again.innerText(), /in \d s$/);
  await again.click({ force: true });
  assert.equal(asked, 0, 'not before the countdown is over');

  const field = page.getByLabel('Six-digit code');
  await enterCode(page, '12');
  await page.getByText('Enter the six-digit code.').waitFor();
  assert.equal(await field.getAttribute('aria-invalid'), 'true');
  const right = await codeSentTo('wrong@example.com');
  await field.fill(right === '000000' ? '111111' : '000000');
  assert.equal(await field.getAttribute('aria-invalid'), 'false', 'typing clears the message');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await page.getByText('That code is not right.').waitFor();
  await until('the focus on the field', () => field.evaluate((el) => el === document.activeElement));

  await page.getByRole('button', { name: 'Send a new code', exact: true }).click();
  // Too early for the server: it says how long to wait, and the countdown follows it.
  await until('the countdown to follow the server', async () => /in [2-6]\d s$/.test(await again.innerText()));
  assert.equal(asked, 1);

  // Pasted with spaces and words around it is fine.
  await enterCode(page, ` Your code: ${right.slice(0, 3)} ${right.slice(3)} `);
  await heading(page, /^Thank you/).waitFor();
});

test('"Book a visit" on the application page keeps the answers, and a finished application makes room for a new one', async () => {
  const page = await open('/apply', CALM);
  const apply = page.getByRole('contentinfo').getByRole('link', { name: 'Apply for membership' });
  await fillApplication(page, 'tour@example.com');
  await membership(page, /Private/).check();
  await main(page).getByRole('link', { name: 'Book a visit' }).click();
  await heading(page, 'Book a visit').first().waitFor();
  await assertAddress(page, '/visit');
  await apply.click();
  await heading(page, 'Apply for membership').waitFor();
  assert.equal(await page.getByLabel('Email').inputValue(), 'tour@example.com', 'answers are kept');
  assert.ok(await membership(page, /Private/).isChecked());

  // The code step is still there after a look at another page.
  await sendApplication(page);
  await heading(page, 'Check your email.').waitFor();
  await page.getByRole('contentinfo').getByRole('link', { name: 'Book a visit' }).click();
  await assertAddress(page, '/visit');
  await apply.click();
  await enterCode(page, await codeSentTo('tour@example.com'));
  await heading(page, /^Thank you/).waitFor();

  await main(page).getByRole('link', { name: 'Book a visit' }).click();
  await assertAddress(page, '/visit');
  await apply.click();
  await heading(page, 'Apply for membership').waitFor();
  assert.equal(await page.getByLabel('Email').inputValue(), '', 'a new application starts empty');
});

/* ================================================================ booking a visit */

test('the visit confirmation shows what was sent, not what was changed while sending', async () => {
  const page = await open('/visit', CALM);
  const days = openDays(page);
  await fillVisit(page, 'sent@example.com');
  await days.nth(2).check();
  const chosen = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${await days.nth(2).inputValue()}T00:00`));

  const { sending, release } = await hold(page, '/api/v1/visits');
  await visitButton(page).click();
  await sending;
  await visitForm(page).getByLabel('Email').fill('typed-later@example.com');
  await days.nth(5).check();
  await partOfDay(page, /Evening/).check();
  release();

  const confirmation = page.getByRole('region', { name: 'Request sent.' });
  await assertShown(page, confirmation.getByRole('heading', { name: 'Request sent.' }), 'the confirmation');
  const text = await confirmation.textContent();
  assert.match(text, /VISIT-/);
  assert.ok(text.includes('sent@example.com') && !text.includes('typed-later'), text);
  assert.ok(text.includes(chosen) && text.includes('in the morning'), text);
});

test('on a phone, the visit confirmation is on screen and has the focus', async () => {
  const page = await open('/visit', PHONE);
  await fillVisit(page, 'phone-visit@example.com');
  await visitButton(page).click();
  await assertShown(page, heading(page, 'Request sent.'), 'the confirmation');
});

test('sending a visit again after a failure does not save it twice', async () => {
  const page = await open('/visit', CALM);
  await fillVisit(page, 'retry@example.com');

  // The server saves the first request, but its answer never reaches the page.
  let saved;
  await page.route('**/api/v1/visits', async (route) => {
    if (route.request().method() !== 'POST' || saved) return route.continue();
    saved = await (await route.fetch()).json();
    await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': siteUrl, 'access-control-allow-credentials': 'true' }, json: { error: { code: 'lost', message: 'Lost.' } } });
  });
  await visitButton(page).click();
  const failed = page.getByText('Your request could not be sent.');
  await assertShown(page, failed, 'what went wrong');
  assert.match(await failed.innerText(), /Your answers are still here/);
  assert.equal(await visitForm(page).getByLabel('Email').inputValue(), 'retry@example.com');
  await visitButton(page).click();
  await heading(page, 'Request sent.').waitFor();
  assert.ok((await main(page).innerText()).includes(saved.reference), 'the same reference as the first time');
});

test('a request sent while the server sleeps waits for it, and goes through once it is up', async () => {
  const page = await open('', CALM);
  await page.clock.install(); // so a minute passes quickly
  // The host turns requests away until the server is up. The page only sees a failed fetch.
  let asleep = true;
  await page.route('**/api/v1/**', (route) => (asleep ? route.abort() : route.continue()));
  await page.goto(`${siteUrl}/visit`);
  await fillVisit(page, 'patient@example.com');
  await visitButton(page).click();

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

/* ================================================================ both forms */

const FORMS = [
  {
    path: '/apply',
    api: '/api/v1/applications',
    fill: fillApplication,
    button: applyButton,
    sent: 'Check your email.',
    problems: ['Enter your full name.', 'Enter an email address like name@example.com.', /^Tick this box/],
    firstField: (page) => page.getByLabel('Full name'),
  },
  {
    path: '/visit',
    api: '/api/v1/visits',
    fill: fillVisit,
    button: visitButton,
    sent: 'Request sent.',
    problems: ['Choose a day for your visit.', 'Choose a time of day.', 'Enter your name.', 'Enter your email address.'],
    firstField: (page) => openDays(page).first(),
  },
];

for (const form of FORMS) {
  test(`${form.path}: a mistake is named when the field is left, never while typing, and goes away once it is put right`, async () => {
    const page = await open(form.path, CALM);
    const email = main(page).getByLabel('Email');
    const message = main(page).getByText('Enter an email address like name@example.com.');
    await email.focus();
    await email.blur();
    assert.equal(await email.getAttribute('aria-invalid'), 'false', 'an empty field waits for sending');
    await email.pressSequentially('anna@');
    assert.equal(await message.count(), 0, 'nothing while typing');
    await email.blur();
    await message.waitFor();
    assert.equal(await email.getAttribute('aria-invalid'), 'true');
    assert.match(await email.evaluate((el) => el.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id).textContent).join(' ')), /like name@example/);
    await email.focus();
    await page.keyboard.press('End');
    await page.keyboard.type('example.com');
    assert.equal(await message.count(), 0, 'gone while typing');
  });

  for (const [device, options] of [['a computer', {}], ['a phone', PHONE]]) {
    test(`${form.path} on ${device}: the list of problems gets the focus, and its links lead to the fields`, async () => {
      const page = await open(form.path, options);
      await form.button(page).click();
      const list = main(page).getByRole('alert');
      await assertShown(page, list, 'the list of problems');
      const links = list.getByRole('link');
      assert.equal(await links.count(), form.problems.length);
      for (const [i, text] of form.problems.entries()) {
        const found = (await links.nth(i).innerText()).trim();
        assert.ok(typeof text === 'string' ? found === text : text.test(found), found);
      }
      await links.first().click();
      await assertShown(page, form.firstField(page), 'the first field');
    });
  }

  test(`${form.path}: what only the server can tell is shown at the field, and nothing is lost`, async () => {
    const page = await open(form.path, CALM);
    await form.fill(page, 'server@example.com');
    const phone = main(page).getByLabel('Phone');
    await phone.fill('+91 12345 67'); // enough digits, but no such number
    await phone.blur();
    assert.equal(await phone.getAttribute('aria-invalid'), 'false', 'fine as far as the page can tell');
    await form.button(page).click();
    await assertShown(page, main(page).getByRole('alert'), 'the list of problems');
    assert.equal(await phone.getAttribute('aria-invalid'), 'true');
    assert.equal(await main(page).getByLabel('Email').inputValue(), 'server@example.com');
    await phone.fill('');
    await form.button(page).click();
    await heading(page, form.sent).waitFor();
  });

  test(`${form.path}: the button is never disabled, a second press while sending is ignored, and only unsent answers are guarded`, async () => {
    const page = await open(form.path, CALM);
    assert.equal(await asks(page), false, 'nothing to lose yet');
    await form.fill(page, 'once@example.com');
    assert.equal(await asks(page), true, 'unsent answers');

    let posts = 0;
    page.on('request', (r) => r.method() === 'POST' && r.url().endsWith(form.api) && posts++);
    const { sending, release } = await hold(page, form.api);
    await form.button(page).click();
    await sending;
    assert.equal(await form.button(page).evaluate((b) => b.disabled), false);
    await form.button(page).click({ force: true });
    await main(page).getByLabel('Email').press('Enter');
    assert.equal(await asks(page), true, 'not sent yet');
    release();
    await heading(page, form.sent).waitFor();
    assert.equal(posts, 1);
    assert.equal(await asks(page), false, 'nothing left to lose');
  });
}

test('the text fields count their characters, and people never meet the field for bots', async () => {
  for (const [path, label, max] of [['/apply', /^How do you train today/, 1000], ['/visit', /^Anything we should know/, 500]]) {
    const page = await open(path, CALM);
    await main(page).getByLabel(label).fill('x'.repeat(max + 20));
    await main(page).getByText(`${max} of ${max} characters`).waitFor();
    assert.equal(await page.getByRole('textbox', { name: 'Website' }).count(), 0, 'not in the accessibility tree');
    assert.equal(await main(page).locator('input[tabindex="-1"]').count(), 1);
  }
});

test('without a backend, both forms say that nothing was sent', async () => {
  const site = await serve('');
  const visit = await open('/visit', CALM, site);
  await fillVisit(visit, 'demo@example.com');
  await visitButton(visit).click();
  await assertShown(visit, heading(visit, 'Request not sent.'), 'the preview message');
  assert.match(await main(visit).innerText(), /preview/);

  const apply = await open('/apply?tier=club', CALM, site);
  await fillApplication(apply, 'demo@example.com');
  await sendApplication(apply);
  await assertShown(apply, heading(apply, 'Your application is ready to send.'), 'the preview message');
  const text = await main(apply).innerText();
  assert.match(text, /nothing has been sent yet/);
  assert.match(text, /Membership: Club/);
  assert.match(await apply.getByRole('link', { name: 'Open in email app' }).getAttribute('href'), /^mailto:/);
  assert.equal(await asks(apply), false);
});

/* ================================================================ addresses */

test('links to sections of the old one-page site lead to the pages that took over', async () => {
  const moved = { '/#visit': '/visit', '/#contact': '/contact', '/#membership': '/membership', '/#training': '/training', '/#about': '/club', '/#method': '/coaching' };
  for (const options of [{}, CALM, PHONE]) {
    const page = await open('', options);
    for (const [old, now] of Object.entries(moved)) {
      await page.goto('about:blank'); // otherwise only the part after # changes, and nothing is loaded
      await page.goto(siteUrl + old);
      await assertAddress(page, now);
      assert.equal(await page.evaluate(() => scrollY), 0);
    }
  }
  const page = await open('/#join');
  await assertAddress(page, '/membership#join');
  await assertAtTop(page, '#join');
});

test('requests to see the club have moved from /apply to /visit', async () => {
  const page = await open('/apply?intent=viewing');
  await assertAddress(page, '/visit');
  await visitForm(page).waitFor();
  assert.equal(await page.title(), 'Book a visit | MEET');
  await page.goto(`${siteUrl}/apply?intent=viewing&tier=residence`);
  await assertAddress(page, '/visit?membership=performance');
  await until('the membership of the old link to be chosen', () => visitForm(page).getByRole('radio', { name: 'Performance' }).isChecked(), 4000);
});

test('a link can choose the membership, on both forms', async () => {
  const page = await open('/visit?membership=performance', CALM);
  await until('the membership to be chosen', () => visitForm(page).getByRole('radio', { name: 'Performance' }).isChecked(), 4000);
  assert.equal(await asks(page), false, 'a choice made by a link is not an answer to lose');
  const choices = { performance: /Performance/, club: /Club/, private: /Private/, entree: /Club/, residence: /Performance/, patron: /Private/, gold: /Performance/ };
  for (const [tier, name] of Object.entries(choices)) {
    await page.goto(`${siteUrl}/apply?tier=${tier}`);
    await until(`${tier} to choose ${name}`, () => membership(page, name).isChecked(), 4000);
    await page.getByRole('button', { name }).and(page.getByRole('button', { name: /^Apply for/ })).waitFor();
  }
});

test('a link to another page leads to the top of that page, through the page transition and without it', async () => {
  for (const options of [{}, CALM]) {
    const page = await open('/apply', options);
    await page.getByRole('contentinfo').getByRole('link', { name: 'Book a visit' }).click();
    await assertAddress(page, '/visit');
    await visitForm(page).waitFor();
    await until('the top of the page', () => page.evaluate(() => scrollY === 0), 6000);
    assert.equal(await page.title(), 'Book a visit | MEET');
  }
});

/* ================================================================ every page */

test('every page opens with one h1, no errors and no sideways scrolling', async (t) => {
  const source = await readFile(join(root, 'src/routes.tsx'), 'utf8');
  const paths = [...source.matchAll(/page\('([^']+)', '/g)].map(([, path]) => (path === '*' ? '/no-such-page' : path));
  assert.ok(paths.length >= 12, `found ${paths.length} pages in src/routes.tsx`);
  for (const path of paths) {
    await t.test(path, async () => {
      const problems = [];
      for (const [width, options] of [[1280, {}], [390, { ...PHONE, viewport: { width: 390, height: 660 } }]]) {
        const page = await open('', options);
        const note = (text) => problems.push(`${width} px: ${text}`);
        page.on('pageerror', (e) => note(e.message));
        page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && note(m.text()));
        page.on('response', (r) => r.status() >= 400 && note(`${r.status()} ${new URL(r.url()).pathname}`));
        await page.goto(siteUrl + path, { waitUntil: 'load' });
        await page.locator('h1').first().waitFor({ timeout: 6000 }).catch(() => undefined);
        // down the whole page, so that everything that loads late is loaded
        await page.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) {
            window.scrollTo({ top: y, behavior: 'instant' });
            await new Promise((r) => setTimeout(r, 60));
          }
        });
        await page.waitForLoadState('networkidle').catch(() => undefined);
        const { h1, wide, text } = await page.evaluate(() => ({ h1: document.querySelectorAll('h1').length, wide: document.documentElement.scrollWidth - innerWidth, text: document.body.innerText }));
        if (h1 !== 1) note(`${h1} h1`);
        if (wide > 0) note(`${wide} px too wide`);
        if (/ossa/i.test(text)) note('mentions the old name');
        await page.context().close();
      }
      assert.deepEqual([...new Set(problems)], []);
    });
  }
});

test('text that waits for its turn is dimmed, but stays readable', async () => {
  const dark = [];
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const page = await open('', { viewport });
    for (const path of ['/club', '/training/strength', '/training/conditioning', '/training/recovery', '/coaching']) {
      await page.goto(siteUrl + path);
      await page.locator('.rules-text, .session-when, .method-when').first().waitFor({ state: 'attached' });
      await page.waitForTimeout(900); // the fade of the first step
      dark.push(...await page.evaluate(([where, night]) => {
        const light = (rgb) => { const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        return [...document.querySelectorAll('.rules-list p, .session-phases li > *, .method-list li > *')].flatMap((el) => {
          let seen = 1;
          for (let e = el; e; e = e.parentElement) seen *= Number(getComputedStyle(e).opacity);
          if (seen < 0.05) return []; // on a phone the other steps are not shown at all
          const { color, fontSize } = getComputedStyle(el);
          const rgb = color.match(/[\d.]+/g).slice(0, 3).map((v, i) => night[i] + (Number(v) - night[i]) * seen);
          const contrast = (light(rgb) + 0.05) / (light(night) + 0.05);
          return contrast < (parseFloat(fontSize) >= 24 ? 3 : 4.5) ? [`${where} .${el.className.split(' ').pop()} "${el.textContent.slice(0, 24)}": ${contrast.toFixed(2)}`] : [];
        });
      }, [`${path} at ${viewport.width}`, [7, 5, 5]]));
    }
    await page.context().close();
  }
  assert.deepEqual(dark, []);
});

/* without the 3D stage (reduced motion, no graphics chip) every page shows a photograph with the same big letters */

const SCREENS = [[320, 568], [360, 800], [412, 1004], [540, 720], [768, 1024], [820, 1180], [1024, 768], [1040, 992], [1280, 720], [1280, 1024], [1440, 900], [2560, 1300], [844, 390]];

test('without the 3D stage, the big word of a page fits every screen', async () => {
  const page = await open('', CALM);
  const cut = [];
  for (const path of ['/club', '/training/strength', '/training/conditioning', '/training/recovery', '/coaching', '/membership', '/contact', '/visit', '/apply?tier=performance', '/no-such-page']) {
    await page.goto(siteUrl + path);
    await page.locator('.room-letters, .formstage-letters').waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      const over = await page.evaluate(async ([w, h]) => {
        while (innerWidth !== w || innerHeight !== h) await new Promise(requestAnimationFrame);
        // a fresh copy: the browser gives the old one its new size a few frames later
        const letters = document.querySelector('.room-letters, .formstage-letters');
        const copy = letters.parentElement.appendChild(letters.cloneNode(true));
        const range = document.createRange();
        range.selectNodeContents(copy);
        const word = range.getBoundingClientRect();
        const frame = letters.parentElement.getBoundingClientRect();
        copy.remove();
        return Math.round(Math.max(frame.left - word.left, word.right - frame.right));
      }, [width, height]);
      if (over > 0) cut.push(`${path} at ${width} x ${height}: ${over} px over the edge`);
    }
  }
  assert.deepEqual(cut, []);
});

test('without the 3D stage, the letters in the first picture of the home page fit every screen', async () => {
  const cut = [];
  for (const [width, height] of SCREENS) {
    const page = await open('/', { ...CALM, viewport: { width, height } });
    const picture = page.locator('.still img').first();
    await picture.waitFor();
    // the letters run almost from edge to edge of the picture: it may lose a strip above or below, not at the sides
    const lost = await picture.evaluate(async (img) => {
      await img.decode();
      const { width: w, height: h } = img.getBoundingClientRect();
      return Math.max(0, 1 - w / h / (img.naturalWidth / img.naturalHeight));
    });
    if (lost > 0.035) cut.push(`${width} x ${height}: ${Math.round(lost * 100)} % of the width is lost`);
    await page.context().close();
  }
  assert.deepEqual(cut, []);
});

test('the 3D stage starts, and the doors on it lead into the next room', async () => {
  // no graphics chip here: let Chrome calculate the picture, which the site itself would refuse because it is slow
  const slow = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await slow.newPage({ viewport: { width: 900, height: 640 } });
    const said = [];
    page.on('console', (m) => said.push(m.text()));
    page.on('pageerror', (e) => said.push(e.message));
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        return get.call(this, type, { ...options, failIfMajorPerformanceCaveat: false });
      };
    });
    await page.goto(siteUrl, { waitUntil: 'load' });
    await page.locator('.stage[data-on="true"]').waitFor({ timeout: 45_000 }).catch(() => assert.fail(`the stage did not start: ${said.join(' | ')}`));
    assert.equal(await page.locator('.walk').getAttribute('data-stage'), 'on');

    // halfway through the strength hall its doors can be pressed: they open, and you walk on
    await page.evaluate(() => {
      const r = document.getElementById('strength').getBoundingClientRect();
      window.scrollTo({ top: r.top + scrollY + r.height * 0.42, behavior: 'instant' });
    });
    await page.locator('#strength .gate[data-on="true"]').click({ timeout: 20_000 });
    await page.waitForFunction(() => Math.abs(document.getElementById('conditioning').getBoundingClientRect().top) < 3, null, { timeout: 30_000 }).catch(() => assert.fail('the walk through the doors did not end in the next room'));
  } finally {
    await slow.close();
  }
});
