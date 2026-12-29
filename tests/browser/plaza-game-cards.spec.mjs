import { test, expect } from '@playwright/test';

const CARDS = [
  ['#uno-entry', '/games/uno-campus'],
  ['#boai-entry', '/games/boai'],
  ['#avalon-entry', '/games/avalon'],
  ['#mahjong-entry', '/games/mahjong'],
  ['#climate-entry', '/games/climate'],
];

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

test('all five game covers decode with correct targets and no horizontal overflow', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/community');
  for (const [id, href] of CARDS) {
    await expect(page.locator(id)).toBeVisible({ timeout: 5000 });
    await expect(page.locator(`${id} a[href="${href}"]`)).toBeVisible();
    const card = page.locator(id);
    await card.scrollIntoViewIfNeeded();
    const pictures = card.locator('.game-print img');
    await expect(pictures).toHaveCount(id === '#avalon-entry' ? 3 : 2);
    await expect.poll(() => pictures.evaluateAll(images => images.every(img =>
      img.complete && img.naturalWidth > 0 && !img.hidden && img.getBoundingClientRect().width > 0))).toBe(true);
  }
  const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(problems).toEqual([]);
});

test('each game card round-trips: enter, boot, back, card stable', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/community');
  for (const [id, href] of CARDS) {
    await page.locator(`${id} a[href="${href}"]`).click();
    await expect(page).toHaveURL(new RegExp(href.replace(/\//g, '\\/')));
    if (href === '/games/climate') {
      await expect(page.locator('.cs-landing')).toBeVisible({ timeout: 20000 });
    } else if (href === '/games/mahjong') {
      await expect(page.locator('.mj-entry')).toBeVisible({ timeout: 20000 });
    } else {
      await expect(page.locator('.game-frame__stage')).toBeAttached({ timeout: 20000 });
      await expect(page.locator('.game-frame__loading')).toHaveCount(0, { timeout: 20000 });
    }
    await page.goBack();
    await expect(page.locator(id)).toBeVisible({ timeout: 5000 });
    await expect(page.locator(`${id} a[href="${href}"]`)).toBeVisible();
  }
  expect(problems).toEqual([]);
});
