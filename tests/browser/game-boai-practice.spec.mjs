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

test('boai same-screen practice starts and a dice turn advances', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/games/boai');
  await page.locator('.game-frame__stage').waitFor({ state: 'attached', timeout: 20000 });
  const frame = page.frameLocator('.game-frame__stage');
  await frame.getByRole('button', { name: '开始游戏' }).click({ timeout: 20000 });
  const roll = frame.getByRole('button', { name: /掷骰前进|再次掷骰/ }).first();
  await expect(roll).toBeVisible({ timeout: 20000 });
  const before = await frame.locator('body').innerText();
  await roll.click();
  await expect.poll(async () => (await frame.locator('body').innerText()) !== before, { timeout: 10000 }).toBe(true);
  expect(problems).toEqual([]);
});

test('boai reload resumes the same-screen game or returns to a clean lobby', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/games/boai');
  await page.locator('.game-frame__stage').waitFor({ state: 'attached', timeout: 20000 });
  const frame = page.frameLocator('.game-frame__stage');
  await frame.getByRole('button', { name: '开始游戏' }).click({ timeout: 20000 });
  await expect(frame.getByRole('button', { name: /掷骰前进|再次掷骰|等待掷骰/ }).first()).toBeVisible({ timeout: 20000 });
  await page.goto('/games/boai');
  await page.locator('.game-frame__stage').waitFor({ state: 'attached', timeout: 20000 });
  // 同屏记录会续局；大厅或棋盘都算干净恢复。
  await expect(page.frameLocator('.game-frame__stage').getByRole('button', { name: /开始游戏|掷骰前进|再次掷骰|等待掷骰/ }).first()).toBeVisible({ timeout: 20000 });
  expect(problems).toEqual([]);
});