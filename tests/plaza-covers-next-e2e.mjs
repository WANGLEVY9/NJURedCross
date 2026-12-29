// Run against a local standalone build, with the site's separate image service unavailable.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PLAZA_GAMES } from '../public/app/portal/plaza-games.js';

const port = Number(process.env.SAMPLE_PORT || 3100);
assert(Number.isInteger(port) && port > 0 && port <= 65535);
const baseURL = 'http://127.0.0.1:' + port;
const browser = await chromium.launch({ executablePath: process.env.PORTAL_CHROME || undefined });

async function check(width) {
  const page = await browser.newPage({
    baseURL, locale: 'zh-CN', viewport: { width, height: 920 },
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.origin !== baseURL) return route.abort();
    if (path === '/api/auth/session') return route.fulfill({ json: { ok: true, authenticated: false } });
    if (path.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
    if (request.method() !== 'GET') return route.abort();
    if (path.startsWith('/assets/') || path.startsWith('/app/portal/game-covers/')) {
      return route.fulfill({ status: 403, body: '' });
    }
    return route.continue();
  });

  try {
    await page.goto('/community#games');
    const shelf = page.locator('#games');
    const cards = shelf.locator('.game-ticket');
    await shelf.waitFor();
    assert.equal(await cards.count(), 5);
    assert.deepEqual(await cards.locator('a').evaluateAll(all => all.map(a => a.getAttribute('href'))),
      PLAZA_GAMES.map(game => game.href));
    for (const card of await cards.all()) {
      await card.scrollIntoViewIfNeeded();
      await card.locator('.game-print img').evaluateAll(async images => {
        if (images.length < 2) throw new Error('Missing cover layers');
        for (const image of images) {
          await image.decode();
          if (image.hidden || image.naturalWidth === 0 || !image.getBoundingClientRect().width
            || !image.src.startsWith(globalThis.location.origin + '/_next/static/media/')) {
            throw new Error('Cover not rendered by the standalone build');
          }
        }
      });
    }
    assert.equal(await cards.locator('.game-print img').count(), 11);
    assert(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1));
    for (const [name, count] of [['单人练习', 3], ['同屏聚会', 3], ['好友联机', 5]]) {
      const filter = shelf.getByRole('button', { name, exact: true });
      await filter.click();
      await page.waitForFunction(label => globalThis.document.querySelector('#games button[aria-pressed="true"]')?.textContent === label, name);
      assert.equal(await cards.count(), count);
    }
    assert.deepEqual(errors, []);
    console.log('Game shelf images and filters passed at ' + width + 'px');
  } finally {
    await page.close();
  }
}

try {
  for (const width of [390, 1440]) await check(width);
} finally {
  await browser.close();
}
