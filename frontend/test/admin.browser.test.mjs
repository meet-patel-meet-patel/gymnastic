/**
 * The admin panel in a real Chrome. As on the live site, the pages and the API are on two
 * domains (localhost and 127.0.0.1), so the browser treats the session cookie as it does
 * there. The people in it are invented: see backend/scripts/demo.ts.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { afterEach, before, test } from 'node:test';
import { chrome, freePort, root, serve, until } from './site.mjs';

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const OWNER = 'meet@club.example';
const REVIEWER = 'reviewer@club.example';
const PASSWORD = 'Granite-Harbour-2291!';

let apiPort, siteUrl, browser, api, trouble;

before(async () => {
  apiPort = await freePort();
  siteUrl = await serve(`http://127.0.0.1:${apiPort}`, 'localhost');
  browser = await chrome();
});

/** A fresh server with the same invented people. */
async function start(env = {}) {
  trouble = [];
  api = spawn(process.execPath, ['--import', 'tsx', 'scripts/demo.ts'], {
    cwd: join(root, '../backend'),
    env: { PATH: process.env.PATH, PORT: String(apiPort), SITE: siteUrl, REQUIRE_ADMIN_MFA: 'false', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await once(api.stdout, 'data');
}
afterEach(async () => {
  for (const context of browser.contexts()) await context.close();
  api.kill();
  await once(api, 'exit');
  assert.deepEqual(trouble, [], 'no errors on the page, and nothing that our own rules forbid');
});

async function open(options = {}) {
  const context = await browser.newContext({ baseURL: siteUrl, locale: 'en-GB', timezoneId: 'Asia/Kolkata', viewport: { width: 1280, height: 900 }, ...options });
  await context.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort());
  const page = await context.newPage();
  page.on('pageerror', (e) => trouble.push(e.message));
  page.on('console', (m) => /Content Security Policy/.test(m.text()) && trouble.push(m.text()));
  await page.clock.install();
  const response = await page.goto('/admin/');
  assert.match(response.headers()['content-security-policy'], /default-src 'none'/);
  return page;
}
async function signIn(page, email = OWNER, password = PASSWORD) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await button(page, 'Sign in').click();
}
/** The panel, signed in. */
async function desk(options, email) {
  const page = await open(options);
  await signIn(page, email);
  await row(page, 'Aarav Mehta').waitFor();
  return page;
}

const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const row = (page, name) => page.getByRole('listitem').getByRole('link', { name });
/** Whoever does not use a mouse goes on from here. */
const focused = (page, target, what) => until(`${what} to have the focus`, () => target.evaluate((el) => el === document.activeElement), 3000);
const says = (page, text) => page.getByText(text).waitFor();
/** How many wait for an answer, by the number at the top. */
const waiting = (page, kind, n) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: `${kind} ${n} to answer` }).waitFor();
const hrefOf = async (page, name) => decodeURIComponent(await page.getByRole('link', { name }).getAttribute('href'));
const show = async (page, name) => {
  await row(page, name).click();
  await heading(page, name).waitFor();
};

/** What an authenticator app shows for this key. */
function codeFor(key, at = Date.now()) {
  const bits = [...key].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac('sha1', Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))).update(count).digest();
  return String((mac.readUInt32BE(mac.at(-1) & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

test('a setup code makes the first account, a phone protects it, and a reload keeps you signed in', async () => {
  await start({ REQUIRE_ADMIN_MFA: 'true' });
  const page = await open();
  const create = async (code, password) => {
    await page.getByLabel('Setup code').fill(code);
    await page.getByLabel('Email').fill('new@club.example');
    await page.getByLabel('New password', { exact: true }).fill(password);
    await button(page, 'Create the account').click();
  };
  await button(page, 'Use a setup code').click();
  await focused(page, heading(page, 'Create an account'), 'the new title');
  await create('some other setup code', 'a lamp behind the onyx wall');
  await page.getByRole('alert').waitFor();
  await create('invented setup code', 'short');
  await until('the password field to say what is wrong', () => page.getByLabel('New password', { exact: true }).evaluate((el) => el.getAttribute('aria-invalid') === 'true'));
  await create('invented setup code', 'a lamp behind the onyx wall');

  await focused(page, heading(page, 'Protect your account'), 'the new title');
  await page.getByRole('img', { name: 'Code to scan with your authenticator app' }).waitFor();
  await page.getByLabel('Six-digit code').fill('000000');
  await button(page, 'Go on').click();
  await until('the wrong code to be refused', () => page.getByLabel('Six-digit code').evaluate((el) => el.getAttribute('aria-invalid') === 'true'));
  const key = (await page.locator('.key code').textContent()).replace(/\s/g, '');
  await page.getByLabel('Six-digit code').fill(codeFor(key));
  await button(page, 'Go on').click();

  await heading(page, 'Save your spare codes').waitFor();
  const spare = await page.locator('.spare li').allTextContents();
  assert.ok(spare.length >= 8);
  await button(page, 'I have saved them').click();
  await heading(page, 'Enter your code').waitFor();
  await button(page, 'I do not have my phone').click();
  await page.getByLabel('Spare code').fill(spare[0]);
  await button(page, 'Sign in').click();
  await row(page, 'Aarav Mehta').waitFor();
  await focused(page, heading(page, 'Visits'), 'the title of the list');
  assert.equal(await page.title(), '(8) MEET admin');

  // the session lives in a cookie that no script can read, on the domain of the site
  const [cookie, ...others] = await page.context().cookies();
  assert.deepEqual([cookie.domain, cookie.httpOnly, cookie.sameSite, others.length], ['localhost', true, 'Strict', 0]);
  assert.equal(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])), '[{"meet:admin":"1"},{}]');
  await page.reload();
  await row(page, 'Aarav Mehta').waitFor();

  await show(page, 'Aarav Mehta');
  await button(page, 'Sign out').click();
  await says(page, 'You are signed out.');
  assert.equal(new URL(page.url()).hash, '', 'whoever signs in next starts at the list');
  assert.equal(await page.title(), 'MEET admin');
  await page.reload();
  await button(page, 'Sign in').waitFor();
  assert.deepEqual(await page.context().cookies(), []);

  // the code on the server has done its work
  await button(page, 'Use a setup code').click();
  await create('invented setup code', 'another lamp behind the wall');
  await page.getByRole('alert').waitFor();
});

test('a visit is confirmed, taken back, and answered with a text that fits', async () => {
  await start();
  const page = await desk();
  await waiting(page, 'Visits', 5);
  await waiting(page, 'Applications', 3);
  await show(page, 'Aarav Mehta');
  assert.equal(await hrefOf(page, 'Call +91 98765 43211'), 'tel:+919876543211');
  assert.match(await hrefOf(page, 'WhatsApp'), /^https:\/\/wa\.me\/919876543211\?text=Hello Aarav, this is MEET\. You asked to visit us on /);

  await button(page, 'Confirm the visit').click();
  await says(page, 'The visit is confirmed. Aarav does not know yet: write or call.');
  await waiting(page, 'Visits', 4);
  await focused(page, heading(page, 'Aarav Mehta'), 'the name, now that the button is gone');
  assert.match(await hrefOf(page, 'WhatsApp'), /Your visit on .+, in the morning, is confirmed\./);
  assert.match(await hrefOf(page, 'Email aarav.mehta@example.com'), /^mailto:aarav\.mehta@example\.com\?subject=Your visit to MEET, VISIT-.+is confirmed/);

  await button(page, 'Undo').click();
  await says(page, 'Waiting for an answer');
  await waiting(page, 'Visits', 5);
  await button(page, 'Confirm the visit').click();
  await waiting(page, 'Visits', 4);
  await page.reload();
  await button(page, 'They cancelled').waitFor();
  await page.getByRole('link', { name: 'Confirmed', exact: true }).click();
  await row(page, 'Aarav Mehta').waitFor();
});

test('an application is accepted, and what the panel says about it changes everywhere', async () => {
  await start();
  const page = await desk();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Applications/ }).click();
  await show(page, 'Ananya Pillai');
  await button(page, 'Mark as in review').click();
  await waiting(page, 'Applications', 3);
  await button(page, 'Accept').click();
  await waiting(page, 'Applications', 2);
  assert.match(await hrefOf(page, 'WhatsApp'), /We are happy to offer you the Private membership\./);
  assert.equal(await row(page, 'Ananya Pillai').count(), 0, 'it left the open ones');
  await page.getByRole('link', { name: 'Decided' }).click();
  await row(page, 'Ananya Pillai').waitFor();
  await page.getByRole('link', { name: 'Unfinished' }).click();
  await show(page, 'Neel Trivedi');
  assert.equal(await heading(page, 'Next step').count(), 0, 'nothing to decide before the email address is confirmed');
});

test('a note waits while you look at somebody else, and stays with the request', async () => {
  await start();
  const page = await desk();
  const note = page.getByLabel('New note');
  await show(page, 'Kabir Shah');
  await note.fill('His wife may use the pool.');
  await show(page, 'Isha Desai');
  assert.equal(await note.inputValue(), '');
  await show(page, 'Kabir Shah');
  assert.equal(await note.inputValue(), 'His wife may use the pool.');
  await button(page, 'Save the note').click();
  await until('the field to be empty again', async () => (await note.inputValue()) === '');
  await page.reload();
  await page.getByRole('listitem').filter({ hasText: 'His wife may use the pool.' }).waitFor();
});

test('deleting asks first, and only an admin may do it', async () => {
  await start();
  const page = await desk();
  await show(page, 'Kavya Reddy');
  const ask = page.getByRole('dialog', { name: 'Delete everything about Kavya Reddy?' });
  await button(page, 'Delete Kavya’s data').click();
  await focused(page, ask.getByRole('button', { name: 'Keep it' }), 'the harmless button');
  await page.keyboard.press('Escape');
  await ask.waitFor({ state: 'hidden' });
  await button(page, 'Delete Kavya’s data').click();
  const address = page.url();
  await ask.getByRole('button', { name: 'Delete for good' }).click();
  await waiting(page, 'Visits', 4);
  assert.equal(await row(page, 'Kavya Reddy').count(), 0);
  await focused(page, heading(page, 'Visits'), 'the title of the list');
  await page.goto(address);
  await page.reload();
  await says(page, 'These details have been deleted.');

  const reviewer = await desk({}, REVIEWER);
  await show(reviewer, 'Kabir Shah');
  assert.equal(await reviewer.getByRole('button', { name: /^Delete/ }).count(), 0);
});

test('the search finds a person by email or reference, and says why it finds nothing', async () => {
  await start();
  const page = await desk();
  const field = page.getByRole('searchbox', { name: 'Email or reference' });
  const search = (what) => field.fill(what).then(() => field.press('Enter'));
  await search('Kabir');
  await says(page, /^Enter a complete email address, or a reference such as VISIT-/);
  await search('nobody@example.com');
  await says(page, /^Nothing found for nobody@example\.com\./);
  await search('sana.khan@example.com');
  await says(page, 'Found for sana.khan@example.com.');
  await row(page, /Sana Khan.*Declined/).waitFor();
  await button(page, 'Show all again').click();
  await show(page, 'Kabir Shah');
  const reference = /VISIT-\w{4}-\w{4}/.exec(await page.getByRole('article').textContent())[0];
  await show(page, 'Isha Desai');
  await search(reference.toLowerCase().replaceAll('-', ' '));
  await heading(page, 'Kabir Shah').waitFor();
});

test('two people at work see what the other one did', async () => {
  await start();
  const one = await desk();
  const two = await desk({}, REVIEWER);
  await show(two, 'Isha Desai');
  await show(one, 'Isha Desai');
  await button(one, 'Confirm the visit').click();
  await says(one, /^The visit is confirmed\./);
  await button(two, 'Decline').click();
  await says(two, 'Somebody else changed this a moment ago. You now see the newest version.');
  await button(two, 'Back to the open requests').waitFor();

  await show(one, 'Kabir Shah');
  await button(one, 'Confirm the visit').click();
  await says(one, /^The visit is confirmed\./);
  await two.clock.fastForward(61_000);
  await waiting(two, 'Visits', 3);
});

test('without the server the list stays and says so, and a session that ended leads back to the start', async () => {
  await start();
  const page = await desk();
  const other = await desk();
  await page.context().setOffline(true);
  await page.clock.fastForward(61_000);
  await says(page, /^We cannot reach the server at the moment/);
  await row(page, 'Aarav Mehta').waitFor();
  await page.context().setOffline(false);
  await button(page, 'Try now').click();
  await page.getByText(/^We cannot reach the server/).waitFor({ state: 'hidden' });

  await page.getByRole('link', { name: OWNER }).click();
  await page.getByLabel('Current password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password', { exact: true }).fill('a lamp behind the onyx wall');
  await button(page, 'Change the password').click();
  await says(page, 'Your password is changed. Please sign in with the new one.');
  await signIn(page, OWNER, 'a lamp behind the onyx wall');
  await row(page, 'Aarav Mehta').waitFor();
  await other.getByRole('link', { name: 'Past' }).click();
  await says(other, 'You were signed out. Please sign in again.');
  await signIn(other, OWNER, 'a lamp behind the onyx wall');
  await row(other, 'Arjun Verma').waitFor();
});

test('on a phone the list and the request take turns, and the list stays where it was', async () => {
  await start();
  const page = await desk(PHONE);
  await row(page, 'Dev Malhotra').scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, 60));
  const at = await page.evaluate(() => Math.round(scrollY));
  assert.ok(at > 100);
  await show(page, 'Dev Malhotra');
  assert.ok(await heading(page, 'Visits').isHidden());
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.getByRole('link', { name: 'Back to the list' }).click();
  await focused(page, row(page, 'Dev Malhotra'), 'the request that was open');
  await until('the list to stand where it was', async () => Math.abs((await page.evaluate(() => scrollY)) - at) < 3, 3000);
});

test('every screen fits every size', async () => {
  await start();
  const page = await desk();
  await show(page, 'Dev Malhotra');
  const one = new URL(page.url()).hash;
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const hash of ['#/visits/open', one, '#/visits/past', '#/applications/open', '#/applications/unfinished', '#/account']) {
      await page.goto(`/admin/${hash}`);
      await page.getByRole('main').waitFor();
      await until(`${hash} to have loaded`, async () => !(await page.getByText('Loading…').count()));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${hash} at ${width}`);
    }
  }
});
