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

test('mahjong solo practice deals and a discard leaves the hand', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/games/mahjong');
  await page.getByRole('button', { name: '单机练习' }).click({ timeout: 20000 });
  const pickable = page.locator('.is-pickable');
  await expect(pickable.first()).toBeVisible({ timeout: 20000 });
  const before = await pickable.count();
  await pickable.first().click();
  await expect.poll(async () => (await pickable.count()) < before, { timeout: 10000 }).toBe(true);
  expect(problems).toEqual([]);
});

test('mahjong reload returns to the mode chooser', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/games/mahjong');
  await page.getByRole('button', { name: '单机练习' }).click({ timeout: 20000 });
  await expect(page.locator('.is-pickable').first()).toBeVisible({ timeout: 20000 });
  await page.goto('/games/mahjong');
  await expect(page.getByRole('button', { name: '单机练习' })).toBeVisible({ timeout: 20000 });
  expect(problems).toEqual([]);
});