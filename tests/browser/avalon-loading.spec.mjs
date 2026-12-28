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
  await page.goto('/games/avalon');
  await expect(page.locator('.game-frame__loading')).toHaveCount(0, { timeout: 25_000 });
  const frame = page.frameLocator('.game-frame__stage');
  await expect(frame.getByText('单人练习').first()).toBeVisible({ timeout: 25_000 });
  expect(cspErrors).toEqual([]);
});