import { test, expect } from '@playwright/test';

// Regression for the production blank screen: the site header CSP intersected
// the package meta CSP and blocked its inline script/style, and the 14.5MB
// single file was recompressed per request. The mount now externalizes the
// bundle and ships pre-compressed sidecars; the hall must actually paint.
test('avalon cabinet paints the game hall instead of a blank frame', async ({ page }) => {
  const cspErrors = [];
  page.on('console', message => {
    if (message.type() === 'error' && /Content-Security-Policy/.test(message.text())) cspErrors.push(message.text());
  });
  await page.goto('/community');
  await page.locator('#avalon-entry a[href="/games/avalon"]').click();
  const frame = page.frameLocator('.game-frame__stage');
  await expect(frame.getByText('单人练习').first()).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.game-frame__loading')).toHaveCount(0);
  await frame.locator('[data-do="start:solo"]').click();
  await frame.locator('[data-do="begin"]').click();
  await expect(frame.locator('[data-do="reveal"]')).toBeVisible();
  await expect(frame.locator('.place')).toHaveCount(8);
  expect(cspErrors).toEqual([]);
});

test('hall works before the background finishes and defers table media', async ({ page }) => {
  const requests = [];
  page.on('request', req => requests.push(new URL(req.url()).pathname));
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/media/window-watercolor.png', async route => {
    await pending;
    await route.continue();
  });
  try {
    await page.goto('/games/avalon', { waitUntil: 'domcontentloaded' });
    const frame = page.frameLocator('.game-frame__stage');
    await expect(frame.locator('[data-do="start:shared"]')).toBeVisible();
    await expect(page.locator('.game-frame__loading')).toHaveCount(0);
    expect(requests.some(path => path.endsWith('/window-watercolor.png'))).toBe(true);
    expect(requests.filter(path => /\.(mp3|wav)$|\/(wide|tall|folio)\.webp$|\/display-.*\.js$/.test(path))).toEqual([]);
    const bytes = await frame.locator('body').evaluate(() => performance.getEntriesByType('resource')
      .filter(entry => /\/app\.(css|js)(\?|$)/.test(entry.name))
      .reduce((sum, entry) => sum + entry.decodedBodySize, 0));
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(1_000_000);
    await frame.locator('[data-do="start:shared"]').click();
    await expect(frame.locator('[data-do="begin"]')).toBeVisible();
  } finally {
    release();
  }
});

test('failed Avalon script offers a working retry', async ({ page }) => {
  await page.route('**/games/avalon/app.js', route => route.abort(), { times: 1 });
  await page.goto('/games/avalon');
  await page.getByRole('button', { name: '重新加载', exact: true }).click();
  await expect(page.frameLocator('.game-frame__stage').locator('[data-do="start:solo"]')).toBeVisible();
  await expect(page.locator('.game-frame__loading')).toHaveCount(0);
});

test('slow startup can finish after the retry prompt without reloading', async ({ page }) => {
  const timings = [];
  page.on('request', req => {
    if (req.url().endsWith('/api/telemetry/client')) timings.push(req.postDataJSON());
  });
  await page.clock.install();
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/games/avalon/app.js', async route => {
    await pending;
    await route.continue();
  });
  const script = page.waitForRequest('**/games/avalon/app.js');
  await page.goto('/games/avalon', { waitUntil: 'domcontentloaded' });
  await script;
  try {
    await page.clock.fastForward(16000);
    await expect(page.getByText(/加载时间较长/)).toBeVisible();
    await expect.poll(() => timings.some(t =>
      t.route === '/games/avalon' && t.phase === 'paint' && t.outcome === 'timeout')).toBe(true);
  } finally {
    release();
  }
  await expect(page.frameLocator('.game-frame__stage').locator('[data-do="start:solo"]')).toBeVisible();
  await expect(page.locator('.game-frame__loading')).toHaveCount(0);
});
