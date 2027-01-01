// Run against the public origin so the check includes the proxy and real image URLs.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PLAZA_GAMES } from '../public/app/portal/plaza-games.js';

const baseURL = new URL(process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000').origin;
const browser = await chromium.launch({ executablePath: process.env.PORTAL_CHROME || undefined });

async function openPage(javaScriptEnabled) {
  const page = await browser.newPage({ baseURL, javaScriptEnabled, serviceWorkers: 'block' });
  await page.route('**/*', route => {
    const request = route.request();
    return request.method() === 'GET' && new URL(request.url()).origin === baseURL
      ? route.continue() : route.abort();
  });
  return page;
}

try {
  // Inspect the unhydrated document. Both the native shell and Next must show
  // the intended cover even on a cold visit where scripts are still pending.
  const cold = await openPage(false);
  const failures = [];
  cold.on('response', response => {
    if (response.request().resourceType() === 'image' && !response.ok()) {
      failures.push(response.status() + ' ' + new URL(response.url()).pathname);
    }
  });
  for (const { id, href, title } of PLAZA_GAMES) {
    const response = await cold.goto(href);
    assert.equal(response.status(), 200, href);
    const cover = cold.locator('.game-loading:visible');
    assert.equal(await cover.locator('h1').innerText(), title);
    assert.equal(await cover.locator('a').getAttribute('href'), '/community#games');
    assert.deepEqual(failures, [], href + ' failed to load images: ' + failures.join(', '));
    const layers = cover.locator('.game-loading__cards img');
    assert.equal(await layers.count(), id === 'climate' ? 1 : 2, href);
    for (const [width, height] of [[1366, 768], [390, 844], [568, 320]]) {
      await cold.setViewportSize({ width, height });
      assert.deepEqual(await cover.boundingBox(), { x: 0, y: 0, width, height }, href);
      assert.ok(await layers.evaluateAll(images => images.every(image =>
        image.complete && image.naturalWidth > 0 && image.getBoundingClientRect().width > 0
      )), href + ' has missing artwork at ' + width + 'px');
    }
    console.log('Cover OK', href);
  }
  await cold.close();

  // Blocking external scripts preserves the inline Next response and its real
  // layout. Disabling JavaScript entirely can leave a different fallback visible.
  const pending = await openPage(true);
  const climate = PLAZA_GAMES.find(game => game.id === 'climate');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await pending.route('**/*', async route => {
    if (route.request().resourceType() === 'script') await gate;
    await route.fallback();
  });
  try {
    await pending.goto(climate.href, { waitUntil: 'commit' });
    const loading = pending.locator('.game-loading:visible').first();
    await loading.locator('img').first().waitFor();
    await pending.evaluate(() => globalThis.document.fonts.ready);
    for (const [width, height] of [[1320, 800], [390, 844], [568, 320]]) {
      await pending.setViewportSize({ width, height });
      assert.deepEqual(await loading.boundingBox(), { x: 0, y: 0, width, height }, 'Pending climate scripts');
    }
    console.log('Climate viewport OK with scripts pending');
  } finally {
    release();
    await pending.close();
  }

  const page = await openPage(true);
  const uno = PLAZA_GAMES.find(game => game.id === 'uno');
  await page.goto(uno.href, { waitUntil: 'domcontentloaded' });
  const frame = page.frameLocator('iframe.game-frame__stage:not([inert])');
  await frame.locator('#campusMenu [data-action="playSolo"]').waitFor();
  await page.locator('.game-loading').waitFor({ state: 'detached' });
  console.log('UNO main menu OK');
} finally {
  await browser.close();
}
