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

function audioTimings(page) {
  const records = [];
  page.on('request', request => {
    if (!request.url().endsWith('/api/telemetry/client')) return;
    const record = request.postDataJSON();
    if (record.phase === 'binary') records.push(record);
  });
  return records;
}

test('Avalon reports audio downloads and HTTP failures without leaking media details', async ({ page }) => {
  const records = audioTimings(page);
  const requestId = '11111111-2222-4333-8444-555555555555';
  await page.route('**/media/hall.mp3*', route => route.fulfill({
    status: 503, headers: { 'x-request-id': requestId }, json: { message: 'synthetic-error-detail' },
  }));
  await page.goto('/games/avalon');
  const frame = page.frameLocator('.game-frame__stage');
  await frame.locator('[data-do="start:solo"]').evaluate(() => {
    // Include fast successes in the telemetry sample for this frame only.
    Math.random = () => 0;
    globalThis.AVALON_SOUND.urls.hall += '?sample=synthetic-private-value';
  });
  const hall = page.waitForRequest('**/media/hall.mp3*');
  await frame.locator('[data-do="start:solo"]').click();
  await expect(frame.locator('[data-do="begin"]')).toBeVisible();
  await expect.poll(() => records.map(t => t.outcome).sort()).toEqual(['http', 'success']);
  const trace = (await hall).headers()['x-client-trace-id'];
  expect(trace).toBeTruthy();
  expect(records.find(t => t.outcome === 'http')).toMatchObject({ status: 503, requestId, clientTrace: trace });
  expect(records.find(t => t.outcome === 'success')).toMatchObject({ status: 200 });
  for (const record of records) {
    expect(record).toMatchObject({ route: '/games/avalon/media/:id', method: 'GET' });
    expect(JSON.stringify(record)).not.toMatch(/hall\.mp3|tabletop\.wav|sample=|synthetic-/);
  }
});

test('stalled Avalon audio times out once without blocking the game', async ({ page }) => {
  const records = audioTimings(page);
  await page.clock.install();
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/media/tabletop.wav', async route => {
    await pending;
    await route.abort();
  });
  try {
    await page.goto('/games/avalon');
    const frame = page.frameLocator('.game-frame__stage');
    const effects = page.waitForRequest('**/media/tabletop.wav');
    const hall = page.waitForResponse('**/media/hall.mp3');
    await frame.locator('[data-do="start:solo"]').click();
    await effects;
    await (await hall).finished();
    await page.clock.fastForward(31_000);
    await expect.poll(() => records.filter(t => t.outcome === 'timeout')).toHaveLength(1);
    expect(records.find(t => t.outcome === 'timeout')).toMatchObject({
      route: '/games/avalon/media/:id', method: 'GET', status: 0,
    });
    await frame.locator('[data-do="begin"]').click();
    await expect(frame.locator('[data-do="reveal"]')).toBeVisible();
  } finally {
    release();
  }
});
