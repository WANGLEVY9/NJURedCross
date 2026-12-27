import { test, expect } from '@playwright/test';

function watch(page) {
  const problems = [];
  page.on('pageerror', error => problems.push('pageerror: ' + String(error).slice(0, 160)));
  page.on('console', message => {
    const text = message.text();
    if (message.type() === 'error' && /Content-Security-Policy|Uncaught|Failed to load resource/.test(text)) problems.push(text.slice(0, 160));
  });
  page.on('response', response => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}

test('uno-campus experience table deals and a human draw changes the hand', async ({ page }) => {
  test.setTimeout(60_000);
  const problems = watch(page);
  await page.goto('/games/uno-campus');
  await page.locator('.game-frame__stage').waitFor({ state: 'attached', timeout: 20000 });
  const frame = page.frameLocator('.game-frame__stage');
  await expect(frame.getByText(/轮到你|无牌可出/).first()).toBeVisible({ timeout: 40000 });
  const hand = frame.locator('#hand button');
  const before = await hand.count();
  expect(before).toBeGreaterThan(0);
  await frame.locator('#deck').click();
  await expect.poll(async () => (await hand.count()) > before, { timeout: 10000 }).toBe(true);
  expect(problems).toEqual([]);
});

test('uno-campus reload re-deals a clean experience table', async ({ page }) => {
  test.setTimeout(60_000);
  const problems = watch(page);
  await page.goto('/games/uno-campus');
  await page.locator('.game-frame__stage').waitFor({ state: 'attached', timeout: 20000 });
  await expect(page.frameLocator('.game-frame__stage').getByText(/轮到你|无牌可出/).first()).toBeVisible({ timeout: 30000 });
  await page.goto('/games/uno-campus');
  await page.locator('.game-frame__stage').waitFor({ state: 'attached', timeout: 20000 });
  await expect(page.frameLocator('.game-frame__stage').getByText(/轮到你|无牌可出/).first()).toBeVisible({ timeout: 30000 });
  expect(problems).toEqual([]);
});

test('手机横屏从邀请链接进入时可点到牌桌底部，房间码自动填好', async ({ page, isMobile }) => {
  test.skip(!isMobile, '仅检查触屏布局');
  test.setTimeout(60_000);
  const problems = watch(page);
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/games/uno-campus?room=g4qx');
  const stage = page.locator('.game-frame__stage');
  const frame = page.frameLocator('.game-frame__stage');
  await expect(frame.locator('#code')).toHaveValue('G4QX', { timeout: 30000 });
  await stage.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await expect.poll(() => stage.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const y = Math.min(rect.bottom, innerHeight) - 24;
    return document.elementFromPoint(rect.left + rect.width / 2, y) === el;
  })).toBe(true);
  await frame.locator('#code').tap();
  await expect(frame.locator('#code')).toBeFocused();
  expect(problems).toEqual([]);
});
