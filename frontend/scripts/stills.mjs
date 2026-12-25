/**
 * Photographs the first screen of the home page from the 3D stage, once for every shape of
 * screen: the pictures for visitors without the stage (src/stage/Still.tsx).
 *
 *   node scripts/stills.mjs <folder>     writes still-<shape>.png
 *
 * They belong in public/stage as AVIF (quality 58) and WebP (quality 80).
 */
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// width, height, sharpness
const SHAPES = { slim: [400, 1026, 2.6], tall: [780, 1258, 1.8], square: [1024, 1078, 1.6], broad: [1200, 984, 1.6], wide: [1600, 1000, 1.4] };

const folder = process.argv[2] ?? 'stills';
await mkdir(folder, { recursive: true });
const site = await (await createServer({ logLevel: 'error', server: { host: '127.0.0.1' } })).listen();
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
for (const [shape, [width, height, deviceScaleFactor]] of Object.entries(SHAPES)) {
  const touch = width < height * 0.7;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, isMobile: touch, hasTouch: touch });
  await page.addInitScript(() => {
    sessionStorage.setItem('meet:seen', '1'); // the short opening
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return get.call(this, type, { ...options, failIfMajorPerformanceCaveat: false });
    };
  });
  await page.goto(site.resolvedUrls.local[0]);
  await page.locator('.stage[data-on="true"]').waitFor({ timeout: 120_000 });
  await page.waitForTimeout(12_000); // until the letters are lit and the lifter stands
  await page.evaluate(() => {
    window.stage.watch = () => {}; // full sharpness, however slow
    window.stage.scale = devicePixelRatio;
    window.stage.resize();
  });
  await page.addStyleTag({ content: 'main, .nav, .up, .pointer, footer { visibility: hidden !important }' });
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `${folder}/still-${shape}.png`, timeout: 120_000 });
  await page.close();
  console.log(shape);
}
await browser.close();
await site.close();
