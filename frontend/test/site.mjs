/** What the browser tests share: the site as it is built for the live address, and a Chrome. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

export const root = fileURLToPath(new URL('..', import.meta.url));

const tidy = [];
after(async () => {
  for (const put of tidy.reverse()) await put();
});

export const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

export async function until(what, check, ms = 12_000) {
  const end = Date.now() + ms;
  for (;;) {
    const found = await check();
    if (found) return found;
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** Build the site for this backend ('' for none) and serve it, with the headers that vercel.json gives the live site. */
export async function serve(backend, host = '127.0.0.1') {
  const { headers: rules } = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'));
  const configurePreviewServer = ({ middlewares }) =>
    void middlewares.use((req, res, next) => {
      for (const { source, headers } of rules.filter((r) => new RegExp(`^${r.source}$`).test(req.url))) for (const { key, value } of headers) res.setHeader(key, value.replace(/https:\/\/[\w-]+\.onrender\.com/, backend));
      next();
    });
  const outDir = await mkdtemp(join(tmpdir(), 'site-'));
  tidy.push(() => rm(outDir, { recursive: true, force: true }));
  process.env.VITE_API_URL = backend; // wins over .env.production
  await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true } });
  const site = await preview({ root, logLevel: 'error', build: { outDir }, plugins: [{ name: 'live-headers', configurePreviewServer }], preview: { host, port: await freePort() } });
  tidy.push(() => site.close());
  return `http://${host}:${site.httpServer.address().port}`;
}

export async function chrome(args = []) {
  const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), args });
  tidy.push(() => browser.close());
  return browser;
}
