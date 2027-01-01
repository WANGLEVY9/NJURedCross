import { test, expect } from '@playwright/test';

export function checkGameStyles({ title, path, style, selector }) {
  const pattern = '**/styles/' + style + '.css*';
  test(title + '在样式到齐前不显示错位的牌桌', async ({ page, isMobile }) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(pattern, async route => { await gate; await route.continue(); });
    try {
      await page.goto(path, { waitUntil: 'commit' });
      await expect(page.locator('[data-game-loading] .game-loading__title')).toHaveText(title);
      await expect(page.locator('main.portal__outlet')).toBeAttached();
      await expect(page.locator('.game-loading__back')).toHaveAttribute('href', '/community#games');
      await expect(page.locator('.njurc-startup__services')).toHaveCount(0);
      await expect(page.locator('[data-game-loading]')).toBeVisible();
      const art = page.locator('[data-game-loading] .game-loading__cards img');
      await expect(art).toHaveCount(path.startsWith('/games/climate') ? 1 : 2);
      await art.evaluateAll(images => Promise.all(images.map(image => image.decode())));
      await expect(page.locator(selector)).toHaveCount(0);
    } finally { release(); }
    await expect(page.locator(selector)).toBeVisible();
    await expect(page.locator('[data-game-loading]')).toHaveCount(0);
    await expect(page.locator('link[rel="stylesheet"][href*="/styles/' + style + '.css"]')).toHaveCount(1);
    if (isMobile && selector === '.game-frame__stage') {
      for (const [width, height] of [[390, 844], [568, 320]]) {
        await page.setViewportSize({ width, height });
        await expect.poll(() => page.locator(selector).evaluate(frame => {
          const dock = frame.ownerDocument.querySelector('.mobile-dock')?.getBoundingClientRect();
          const board = frame.getBoundingClientRect();
          return board.width > 0 && board.height > 0 && (!dock?.height || dock.top >= board.bottom - 1);
        })).toBe(true);
      }
    }
  });
  test(title + '样式下载失败时可以重新加载', async ({ page }) => {
    await page.route(pattern, route => route.abort(), { times: 1 });
    await page.goto(path);
    await expect(page.locator(selector)).toHaveCount(0);
    await page.locator('.state--error').getByRole('button', { name: '重新加载', exact: true }).click();
    await expect(page.locator(selector)).toBeVisible();
  });
}
