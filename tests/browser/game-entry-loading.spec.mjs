import { expect, test } from '@playwright/test';

function watchPaint(page, path) {
  const timings = [];
  page.on('request', req => {
    if (!req.url().endsWith('/api/telemetry/client')) return;
    const record = req.postDataJSON();
    if (record.phase === 'paint' && record.route === path) timings.push(record);
  });
  return timings;
}

test('博爱之城等待异步大厅，超时后可以继续启动，观测不含邀请参数', async ({ page }) => {
  const timings = watchPaint(page, '/games/boai');
  await page.clock.install();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/games/boai/app/portal/pages/boai.js', async route => {
    await gate;
    await route.continue();
  });
  const cover = page.locator('.game-frame__loading');
  try {
    await page.goto('/games/boai?room=ABCD', { waitUntil: 'domcontentloaded' });
    const frame = page.frameLocator('.game-frame__stage');
    await expect.poll(() => frame.locator('body').evaluate(body => body.ownerDocument.readyState)).toBe('complete');
    await expect(cover.getByRole('heading')).toHaveText('博爱之城');
    await expect(frame.locator('.boai-page')).toHaveCount(0);
    await cover.getByRole('link', { name: '返回校园桌游' }).click({ trial: true });
    await page.clock.fastForward(16000);
    await expect(cover.getByRole('button', { name: '重新加载' })).toBeVisible();
    await expect.poll(() => timings.some(record => record.outcome === 'timeout')).toBe(true);
  } finally { release(); }
  await expect(cover).toHaveCount(0);
  await expect(page.frameLocator('.game-frame__stage').locator('.boai-page')).toBeVisible();
  await expect.poll(() => timings.some(record => record.outcome === 'success' && record.durationMs >= 15000)).toBe(true);
  expect(JSON.stringify(timings)).not.toMatch(/ABCD|room=/);
});

test('校园 UNO 加载失败可重试，无需等待登录请求', async ({ page }) => {
  const timings = watchPaint(page, '/games/uno-campus');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/api/auth/session', async route => {
    await gate;
    await route.continue();
  });
  await page.route('**/games/uno-campus/index.html*', route =>
    route.fulfill({ status: 503, contentType: 'text/html', body: '<p>unavailable</p>' }), { times: 1 });
  try {
    await page.goto('/games/uno-campus/?room=WX23', { waitUntil: 'domcontentloaded' });
    const cover = page.locator('.game-frame__loading');
    await expect(cover.getByRole('heading')).toHaveText('南小红 UNO');
    await expect.poll(() => timings.some(record => record.outcome === 'incomplete')).toBe(true);
    expect(JSON.stringify(timings)).not.toMatch(/WX23|room=/);
    await cover.getByRole('button', { name: '重新加载' }).click();
    await expect(page.locator('.game-frame__stage:not([inert])')).toBeVisible();
    await expect(cover).toHaveCount(0);
  } finally { release(); }
});
