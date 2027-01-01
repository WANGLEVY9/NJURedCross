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

async function expectMenu(page, label) {
  const frame = page.frameLocator('.game-frame__stage');
  const play = frame.locator('#campusMenu button[data-action="playSolo"]');
  await expect(page.locator('.game-frame__stage:not([inert])')).toBeVisible({ timeout: 40000 });
  await expect(play).toContainText(label);
  // A pre-rendered table or a transparent cover must not intercept menu taps.
  await expect.poll(() => play.evaluate(button => {
    const rect = button.getBoundingClientRect();
    return button.contains(button.ownerDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })).toBe(true);
  return play;
}

test('校园 UNO 从菜单进入体验局，摸牌后刷新可继续原来的手牌', async ({ page }) => {
  test.setTimeout(60_000);
  const problems = watch(page);
  await page.goto('/games/uno-campus');
  const frame = page.frameLocator('.game-frame__stage');
  const play = await expectMenu(page, '开始体验');
  await play.click();
  await expect(frame.locator('#campusMenu')).toBeHidden();
  await expect(frame.getByText(/轮到你|无牌可出/).first()).toBeVisible({ timeout: 40000 });
  const hand = frame.locator('#hand button[data-card]');
  const before = await hand.count();
  expect(before).toBeGreaterThan(0);
  await frame.locator('#deck').click();
  await expect.poll(() => hand.count(), { timeout: 10000 }).toBeGreaterThan(before);
  const cards = () => hand.evaluateAll(nodes => nodes.map(node => node.dataset.card).sort());
  const saved = await cards();
  await page.reload();
  const resume = await expectMenu(page, '继续对局');
  await resume.click();
  await expect(frame.locator('#campusMenu')).toBeHidden();
  await expect.poll(cards).toEqual(saved);
  expect(problems).toEqual([]);
});

test('校园 UNO 各个二级面板均能返回主菜单', async ({ page }) => {
  test.setTimeout(60_000);
  const problems = watch(page);
  await page.goto('/games/uno-campus');
  const frame = page.frameLocator('.game-frame__stage');
  await expectMenu(page, '开始体验');
  for (const action of ['new', 'friends', 'practice', 'rules', 'settings']) {
    await frame.locator(`#campusMenu [data-action="${action}"]`).click();
    const sheet = frame.locator('#sheet[open]');
    await expect(sheet).toHaveAttribute('data-page', action);
    await sheet.locator('[data-action="close"]').first().click();
    await expect(sheet).toHaveCount(0);
    await expectMenu(page, '开始体验');
  }
  expect(problems).toEqual([]);
});

test('直接打开 UNO 独立页面仍可立即操作牌桌', async ({ page }) => {
  test.setTimeout(60_000);
  const problems = watch(page);
  await page.goto('/games/uno-campus/index.html');
  await expect(page.locator('#app:not([inert])')).toBeVisible({ timeout: 40000 });
  await expect(page.locator('#campusMenu')).toBeHidden();
  await page.locator('#deck').click({ trial: true });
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
  await expect(frame.locator('#campusMenu')).toBeHidden();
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
