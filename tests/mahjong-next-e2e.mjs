// 在本机启动 Next 前端与房间服务后运行 node tests/mahjong-next-e2e.mjs。
// 独立上下文模拟四名玩家，直接操作真实页面，不替换发牌、网络响应或浏览器存储。
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright';

const base = new URL(process.env.MJ_NEXT_BASE || 'http://127.0.0.1:3100');
const local = new Set(['localhost', '127.0.0.1', '[::1]']);
assert.ok(local.has(base.hostname) && ['http:', 'https:'].includes(base.protocol), '合成牌局仅限本机回环地址');
const game = '/games/mahjong';
const modes = ['推倒胡', '血战到底'];
const names = ['测试东', '测试南', '测试西', '测试北'];
const browser = await chromium.launch(process.env.MJ_CHROME
  ? { executablePath: process.env.MJ_CHROME } : { channel: 'chrome' });
const errors = [];

async function openPage(phone = false) {
  const page = await browser.newPage({
    baseURL: base.origin,
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1,
  });
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(60_000);
  page.on('pageerror', error => errors.push(error.name));
  page.on('console', message => {
    if (message.type() === 'error' && /hydration|did not match|server rendered HTML/i.test(message.text())) {
      errors.push('页面水合异常');
    }
  });
  await page.route('**/*', route => local.has(new URL(route.request().url()).hostname)
    ? route.continue() : route.abort());
  return page;
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const hand = page => page.locator('.mj-hand button[data-code]');
const pickable = page => page.locator('.mj-hand button.is-pickable:enabled').first();
const start = (page, enabled) => page.locator(enabled ? 'button:enabled' : 'button:disabled', { hasText: '开始牌局' });
const roomInput = page => page.getByRole('textbox', { name: '房间码', exact: true });
const nickname = page => page.getByRole('textbox', { name: '你的昵称', exact: true });

async function enter(page, from = game) {
  const response = await page.goto(from, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200);
  if (from !== game) {
    const link = page.locator('#mahjong-entry a[href="/games/mahjong"]');
    await link.scrollIntoViewIfNeeded();
    const cover = page.locator('#mahjong-entry .game-print__piece');
    await cover.evaluate(image => image.decode());
    await cover.waitFor({ state: 'visible' });
    await page.locator('#mahjong-entry .game-print__landscape').evaluate(image => image.decode());
    await link.click();
    await page.waitForURL(url => url.origin === base.origin && url.pathname === game);
  }
  await button(page, '单机练习').waitFor();
  assert.equal(await page.locator('.mj-mode').count(), 2);
}

async function chooseMode(page, mode) {
  await page.locator('.mj-mode', { hasText: mode }).click();
  await page.locator('.mj-mode[aria-pressed="true"]', { hasText: mode }).waitFor();
}

async function chooseMissing(page, phone) {
  const options = page.locator('.mj-choices .mj-option:enabled');
  await options.first().waitFor();
  assert.equal(await options.count(), 3);
  const choice = options.filter({ hasText: '缺万' });
  if (phone) await choice.tap();
  else await choice.click();
}

async function checkTable(page, mode, seat) {
  await page.locator('.mj-table').waitFor();
  if (mode === '血战到底') await page.locator('.mj-missing', { hasText: /缺\s*万/ }).waitFor();
  await page.locator('.mj-choices').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.mj-seat').count(), 4);
  assert.ok((await page.locator('.mj-table__mode').textContent()).includes(mode));
  assert.equal(await hand(page).count(), seat === 0 ? 14 : 13);
  const overflow = await page.locator('html').evaluate(el => el.scrollWidth - el.clientWidth);
  assert.ok(overflow <= 1, '页面横向溢出');
}

async function practice(phone, mode, from) {
  const page = await openPage(phone);
  try {
    await enter(page, from);
    await chooseMode(page, mode);
    if (phone) await button(page, '单机练习').tap();
    else await button(page, '单机练习').click();
    if (mode === '血战到底') await chooseMissing(page, phone);
    await checkTable(page, mode, 0);
    await pickable(page).waitFor();
    if (phone) await pickable(page).tap();
    else await pickable(page).click();
    // 第一张牌已从手牌扣除。其余三家随后可能响应或直接摸牌。
    await hand(page).nth(13).waitFor({ state: 'detached' });
    assert.equal(await hand(page).count(), 13);
    console.log('通过', from, phone ? '模拟手机触屏' : '桌面', mode, '开局与出牌');
  } finally {
    await page.close();
  }
}

async function join(page, name, code) {
  await nickname(page).fill(name);
  await roomInput(page).fill(code);
  await button(page, '加入房间').click();
  await page.locator('.mj-roombar').waitFor();
}

async function room(mode) {
  const players = await Promise.all(names.map((_, i) => openPage(i % 2 === 1)));
  const host = players[0], guest = players[3];
  try {
    await Promise.all(players.map(page => enter(page)));
    await chooseMode(host, mode);
    await nickname(host).fill(names[0]);
    await button(host, '创建联机房间').click();
    await host.locator('.mj-roombar').waitFor();
    const code = (await host.locator('.mj-roombar__code').textContent()).match(/[A-Z0-9]{4}/)?.[0];
    assert.ok(code, '房间码缺失');
    for (let i = 1; i < players.length; i++) await join(players[i], names[i], code);
    await start(host, true).waitFor();
    await button(guest, '离开').click();
    await start(host, false).waitFor();
    await join(guest, names[3], code);
    await start(host, true).click();
    if (mode === '血战到底') {
      for (const [i, page] of players.entries()) await chooseMissing(page, i % 2 === 1);
    }
    await Promise.all(players.map((page, seat) => checkTable(page, mode, seat)));
    const codes = () => hand(guest).evaluateAll(tiles => tiles.map(tile => tile.dataset.code));
    const before = await codes();

    // Chromium 离线时可能继续接收原事件流。离开文档确保连接断开，同一标签页保留座位。
    await guest.context().setOffline(true);
    await guest.goto('about:blank');
    const tile = await pickable(host).getAttribute('data-code');
    await pickable(host).click();
    const last = '.mj-table__last [data-tile]';
    for (const page of players.slice(0, 3)) {
      assert.equal(await page.locator(last).first().getAttribute('data-tile'), tile);
    }
    await guest.context().setOffline(false);
    await guest.goto(game, { waitUntil: 'domcontentloaded' });
    await guest.locator('.mj-table').waitFor();
    assert.ok((await guest.locator('.mj-roombar__code').textContent()).includes(code), '未回到原房间');
    assert.equal(await guest.locator('.mj-seat.is-me .mj-seat__name').textContent(), names[3]);
    assert.ok(isDeepStrictEqual(await codes(), before), '重连后原手牌发生变化');
    assert.equal(await guest.locator(last).first().getAttribute('data-tile'), tile);
    console.log('通过', mode, '四席联机、离席补位、断线回座及出牌同步');
  } finally {
    await Promise.all(players.map(page => page.close()));
  }
}

try {
  await practice(false, modes[0], '/community');
  await practice(true, modes[1], '/warmth');
  await practice(false, modes[1], game);
  await practice(true, modes[0], game);
  for (const mode of modes) await room(mode);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
