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

test('麻将大厅聚焦房间码后，导航不挡住输入框和加入按钮', async ({ page, isMobile }) => {
  for (const [width, height] of [[390, 844], [568, 320], [844, 390], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/games/mahjong');
    const code = page.locator('.mj-code input');
    const join = page.locator('.mj-code button');
    await expect(code).toBeVisible();
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (width > height) await expect(join).toBeInViewport({ ratio: 1 });
    await code.evaluate(input => input.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
    await code.fill('ABC');
    for (const control of [code, join]) {
      await expect.poll(() => control.evaluate(element => {
        const box = element.getBoundingClientRect();
        const x = box.left + box.width / 2;
        return [box.top + 3, box.bottom - 3].every(y =>
          element.contains(element.ownerDocument.elementFromPoint(x, y)));
      })).toBe(true);
    }
    if (isMobile) await join.tap();
    else await join.click();
    await expect(page.getByText('请填写四位房间码。', { exact: true })).toBeVisible();
  }
});

test('从横屏转回小屏竖屏时，工具栏和两端手牌都能点到', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/games/mahjong');
  await page.getByRole('button', { name: '单机练习' }).click();
  const tiles = page.locator('.mj-hand button[data-code]');
  await expect(tiles.first()).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  const back = page.getByRole('button', { name: '回大厅', exact: true });
  const rules = page.getByRole('button', { name: '玩法番种', exact: true });
  for (const control of [tiles.first(), tiles.last(), rules, back]) {
    await expect.poll(() => control.evaluate(element => {
      const rect = element.getBoundingClientRect();
      const target = element.ownerDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return element.contains(target);
    })).toBe(true);
  }
  if (isMobile) await back.tap();
  else await back.click();
  await page.getByRole('button', { name: '结束练习', exact: true }).click();
  await expect(page.locator('.mj-code input')).toBeVisible();
});
