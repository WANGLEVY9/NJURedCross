import { test, expect } from '@playwright/test';

test('气候哨兵保留弹窗下的桌面，遮屏和恢复前移除私人内容', async ({ page, isMobile }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/games/climate');
  const root = page.locator('.cs-app');
  const action = name => root.getByRole('button', { name, exact: true });
  const hit = node => isMobile ? node.tap() : node.click();
  const tap = async (...names) => {
    for (const name of names) await hit(action(name));
  };
  const privateNodes = root.locator('.cs-page, .cs-dialog, .cs-person, .cs-private, .cs-roster, .cs-seatInfo');
  const rain = await root.locator('.cs-rain').elementHandle();
  await hit(root.locator('.cs-source'));
  await expect(root.locator('.cs-landing')).toHaveAttribute('inert', '');
  await tap('关闭');
  expect(await rain.evaluate(canvas => canvas.isConnected)).toBe(true);
  await tap('开始游戏', '开始发牌');
  const board = await root.locator('.cs-page').elementHandle();
  await expect(root.locator('.cs-person')).toHaveCount(8);
  await hit(root.locator('.cs-person').first());
  await tap('放大原卡', '收起原卡', '关闭');
  expect(await board.evaluate(node => node.isConnected && !node.inert)).toBe(true);
  if (!isMobile) await expect(root.locator('.cs-person').first()).toBeFocused();
  await tap('会话恢复与声音', '开启本标签页恢复', '开启保存', '逐人查看身份', '开始传递', '我是 1 号，查看身份');
  await expect(root.locator('.cs-private')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(root).toHaveAttribute('data-screen', 'handoff');
  await expect(privateNodes).toHaveCount(0);
  await page.reload();
  await expect(root).toHaveAttribute('data-screen', 'restore');
  await expect(privateNodes).toHaveCount(0);
  await tap('恢复上次对局', '确认恢复', '遮屏', '确认公开展示');
  await expect(root).toHaveAttribute('data-screen', 'public');
  await expect(privateNodes).toHaveCount(0);
  expect(errors).toEqual([]);
});
