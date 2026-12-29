/* 麻将 · 双模式 浏览器 E2E（Playwright + 本机 Chrome）。 */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const BASE = process.env.MJ_BASE || 'http://127.0.0.1:4321';
const SHOTS = process.env.MJ_SCREENSHOTS || 'test-results/mahjong';
await fs.mkdir(SHOTS, { recursive: true });

const errors = [];
function watch(page, label) {
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|net::ERR_|503 \(Service Unavailable\)/i.test(m.text())) errors.push(`${label} console: ${m.text()}`);
  });
}

const browser = await chromium.launch({ ...(process.env.MJ_CHROME ? { executablePath: process.env.MJ_CHROME } : { channel: 'chrome' }), headless: true });
const checks = [];

async function shot(page, name) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: 'disabled' });
  checks.push(`截图 ${name}`);
}

async function switchToBloodBattle(page, touch = false) {
  const stable = await page.locator('.mj-still-life, .mj-entry, .mj-nick, .mj-code').elementHandles();
  assert.equal(stable.length, 4);
  await page.evaluate(async nodes => {
    await globalThis.document.fonts.ready;
    await Promise.all(nodes.flatMap(el => el.getAnimations().map(a => a.finished)));
  }, stable);
  const layout = () => page.evaluate(nodes => nodes.map(el => [
    el.isConnected, el.offsetTop, el.offsetHeight, globalThis.getComputedStyle(el).opacity,
    el.getAnimations().some(a => a.playState === 'running'),
  ]), stable);
  const before = await layout();
  const next = page.locator('.mj-mode', { hasText: '血战到底' });
  if (touch) await next.tap();
  else await next.click();
  assert.deepEqual(await layout(), before, '切换玩法应复用大厅，摆件和表单不得重播入场动画或跳位');
  assert.equal(await next.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.mj-mode[aria-pressed="true"]').count(), 1);
  const text = page.locator('.mj-intro > div:visible');
  assert.equal(await text.count(), 1);
  assert.match(await text.innerText(), /108/);
  checks.push(`${touch ? '触屏' : '鼠标'}切换玩法，摆件、面板及输入区稳定`);
}

async function checkHandHover(page, tile) {
  const piece = tile.locator('.mj-piece');
  const settled = async () => piece.evaluate(async el => {
    await Promise.all(el.getAnimations().map(animation => animation.finished));
    const rect = el.getBoundingClientRect();
    return { x:rect.x, y:rect.y, width:rect.width, height:rect.height };
  });
  const button = await tile.boundingBox();
  const resting = await settled();
  await tile.hover({ position:{ x:5, y:5 } });
  const raised = await settled();
  assert.ok(raised.y < resting.y, '移入手牌时牌身应轻抬');
  assert.deepEqual({ ...raised, y:resting.y }, resting, '牌身只能垂直平移');
  await tile.hover({ position:{ x:button.width-5, y:button.height-5 } });
  assert.deepEqual(await settled(), raised, '鼠标在同一张牌内移动时牌身应稳定');
  assert.deepEqual(await tile.boundingBox(), button, '抬牌不能改变点击热区');
  await page.mouse.move(0, 0);
  assert.deepEqual(await settled(), resting, '移出后应准确回位');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tile.hover();
  assert.deepEqual(await settled(), resting, '开启减少动态效果后悬停应保持原位');
  await page.mouse.move(0, 0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  checks.push('手牌悬停整块轻抬、牌内移动稳定、热区固定及移出归位');
}

// Use deterministic deals in an isolated browser response, never in the shipped game.
async function checkMeld(seed, discard, label, kind, viewport, reducedMotion = 'no-preference') {
  const page = await browser.newPage({ viewport, hasTouch: viewport.width < 900, reducedMotion });
  watch(page, kind);
  try {
    await page.route(/\/app\/games\/mahjong\/engine\.js(?:\?|$)/, async route => {
      const response = await route.fetch();
      const source = (await response.text()).replace('export function createGame(', 'function deal(');
      await route.fulfill({ response, body: source + '\nexport function createGame(options) { return deal({ ...options, seed: ' + seed + ' }); }\n' });
    });
    await page.goto(BASE + '/games/mahjong', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '单机练习' }).click();
    await page.locator('.mj-hand button[data-code="' + discard + '"]').first().click();
    const call = page.getByRole('button', { name: label, exact: true });
    await call.waitFor({ timeout: 15000 });
    await page.evaluate(() => {
      const proto = globalThis.Element.prototype;
      const animate = proto.animate;
      const record = globalThis.meldMotion = { slots: [], flights: [], moves: [] };
      proto.animate = function (frames, options) {
        if (this.matches('.is-me .mj-meld .mj-tile')) {
          if ('opacity' in frames[0]) record.slots.push(this.dataset.tile);
          if ('transform' in frames[0]) record.moves.push([options.delay, frames[1].transform]);
        }
        if (this.matches('.mj-claim-flight')) {
          record.flights.push([this.dataset.tile, globalThis.getComputedStyle(this).pointerEvents]);
        }
        return animate.call(this, frames, options);
      };
    });
    const multiple = label === '吃 345条';
    if (multiple) {
      assert.deepEqual(await page.locator('.mj-option[data-combo]').allTextContents(), ['吃 123条', '吃 234条', '吃 345条']);
      await call.tap();
    } else await call.click();
    const meld = page.locator('.is-me .mj-meld').first();
    await meld.waitFor();
    if (multiple) {
      assert.deepEqual(await meld.locator('.mj-tile').evaluateAll(tiles => tiles.map(t => t.dataset.tile).sort()), ['3s', '4s', '5s']);
    } else assert.match(await meld.innerText(), new RegExp(label));
    const count = kind === 'gang' ? 4 : 3;
    assert.equal(await meld.locator('.mj-tile').count(), count);
    await page.waitForFunction(() => !globalThis.document.querySelector('.mj-call, .mj-claim-flight, .mj-fx'));
    const { slots, flights, moves } = await page.evaluate(() => globalThis.meldMotion);
    if (reducedMotion === 'reduce') {
      assert.deepEqual([slots, flights, moves], [[], [], []]);
    } else {
      assert.equal(flights.length, 1);
      assert.deepEqual(flights[0], [slots[0], 'none']);
      assert.equal(slots.length, 1);
      assert.ok(slots[0]);
      assert.equal(moves.length, count);
      if (kind === 'chi') assert.ok(moves[0][0] < moves[1][0] && moves[1][0] < moves[2][0]);
      if (kind === 'peng') assert.notEqual(moves[0][1], moves[2][1]);
      if (kind === 'gang') assert.equal(new Set(moves.map(move => move[1])).size, 1);
    }
    assert.ok(await meld.locator('.mj-tile').evaluateAll(tiles => tiles.every(tile =>
      globalThis.getComputedStyle(tile).opacity === '1' && !tile.getAnimations().length)));
    assert.equal(await page.locator('.mj-hand button:enabled').count(), 11);
    checks.push(label + '牌归位、手牌可用及残影检查 ' + viewport.width + '×' + viewport.height + ' ' + reducedMotion);
  } finally {
    await page.close();
  }
}

try {
  await checkMeld(25, '6m', '吃', 'chi', { width: 390, height: 844 });
  await checkMeld(9321, '1m', '吃 345条', 'chi', { width: 320, height: 568 });
  await checkMeld(5, '4m', '碰', 'peng', { width: 1440, height: 960 });
  await checkMeld(3228, '8m', '杠', 'gang', { width: 844, height: 390 });
  await checkMeld(5, '4m', '碰', 'peng', { width: 390, height: 844 }, 'reduce');
  // ---------- 桌面：大厅 + 两种模式 ----------
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference' });
  const page = await desktop.newPage();
  watch(page, 'desktop');
  const resp = await page.goto(`${BASE}/games/mahjong`, { waitUntil: 'domcontentloaded' });
  assert.equal(resp.status(), 200);
  checks.push(`桌面页面 HTTP ${resp.status()}`);
  await page.waitForSelector('.mj-lobby', { timeout: 15000 });
  checks.push('大厅渲染');
  assert.equal(await page.locator('.mj-mode').count(), 2);
  assert.match(await page.locator('.mj-lobby__hero h1').textContent(), /南小红麻将.*双模式/);
  checks.push(`标题：${await page.locator('.mj-lobby__hero h1').innerText()}`);
  checks.push(`模式卡数量：${await page.locator('.mj-mode').count()}`);
  await shot(page, '01-lobby-desktop');

  // 切到血战到底
  await switchToBloodBattle(page);
  await shot(page, '02-mode-xuecan');

  // ---------- 桌面：推倒胡单机 ----------
  await page.locator('.mj-mode', { hasText: '推倒胡' }).click();
  await page.locator('.mj-input').first().fill('测试玩家');
  await page.getByRole('button', { name: '单机练习' }).click();
  await page.waitForSelector('.mj-table', { timeout: 10000 });
  checks.push('推倒胡牌桌渲染');
  assert.equal(await page.locator('.mj-myhand .mj-tile').count(), 14);
  assert.equal(await page.locator('.mj-seat').count(), 4);
  assert.equal(await page.locator('.mj-seat__hand .mj-tile--back').count(), 9);
  assert.match(await page.locator('.mj-table__wall').innerText(), /83/);
  checks.push(`手牌数：${await page.locator('.mj-myhand .mj-tile').count()}`);
  checks.push(`座位数量：${await page.locator('.mj-seat').count()}`);
  checks.push(`牌背数量：${await page.locator('.mj-seat__hand .mj-tile--back').count()}`);
  checks.push(`牌墙显示：${await page.locator('.mj-table__wall').innerText()}`);
  await shot(page, '03-tuodao-board');

  // 摸牌按钮（庄家已摸牌时应禁用，检查另一家回合模拟：这里直接尝试打一张牌）
  const pickable = page.locator('.mj-myhand .mj-tile.is-pickable');
  assert.equal(await pickable.count(), 14);
  checks.push(`可点击手牌数：${await pickable.count()}`);
  await checkHandHover(page, pickable.nth(5));
  if (await pickable.count()) {
    await pickable.first().click();
    await page.waitForTimeout(200);
    checks.push(`出牌后牌墙：${await page.locator('.mj-table__wall').innerText()}`);
    checks.push(`日志条数：${await page.locator('.mj-log p').count()}`);
    await shot(page, '04-after-discard');

    // 单机三家 AI 应自动摸打：要么一圈后回到自己出牌，要么本局被 AI 和牌/流局结束。
    let backToMe = false;
    let ended = false;
    for (let i = 0; i < 100; i += 1) {
      if (await page.locator('.mj-myhand .mj-tile.is-pickable').count()) { backToMe = true; break; }
      if (await page.locator('.mj-modal--result').count()) { ended = true; break; }
      const pass = page.locator('.mj-option--pass:enabled');
      if (await pass.count()) await pass.click();
      await page.waitForTimeout(150);
    }
    assert.ok(backToMe || ended, 'AI 未推进到自己的下一回合或结算');
    checks.push(`AI 自动推进：${backToMe ? '回圈到自己出牌' : ended ? '本局已结束（AI 和牌/流局）' : '超时'}`);
    if (backToMe) {
      checks.push(`回圈后日志条数：${await page.locator('.mj-log p').count()}`);
      checks.push(`回圈后手牌数：${await page.locator('.mj-myhand .mj-tile').count()}`);
    }
    await shot(page, '04b-ai-roundtrip');
  }

  // ---------- 手机：牌桌 + 弹窗 ----------
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const mp = await mobile.newPage();
  watch(mp, 'mobile');
  await mp.goto(`${BASE}/games/mahjong`, { waitUntil: 'domcontentloaded' });
  await mp.waitForSelector('.mj-lobby', { timeout: 15000 });
  await shot(mp, '05-lobby-mobile');
  await mp.getByRole('button', { name: '单机练习' }).click();
  await mp.waitForSelector('.mj-table', { timeout: 10000 });
  const mjBodyWidth = await mp.locator('html').evaluate((el) => el.scrollWidth);
  assert.ok(mjBodyWidth <= 390);
  assert.equal(await mp.locator('.mj-myhand .mj-tile').count(), 14);
  checks.push(`手机页面宽度 ${mjBodyWidth}px（视口 390px）`);
  checks.push(`手机手牌数：${await mp.locator('.mj-myhand .mj-tile').count()}`);
  await shot(mp, '06-board-mobile');

  // 血战定缺弹窗
  const mp2 = await mobile.newPage();
  await mp2.setViewportSize({ width: 320, height: 700 });
  watch(mp2, 'mobile-xuecan');
  await mp2.goto(`${BASE}/games/mahjong`, { waitUntil: 'domcontentloaded' });
  await mp2.waitForSelector('.mj-lobby', { timeout: 15000 });
  await switchToBloodBattle(mp2, true);
  await mp2.getByRole('button', { name: '单机练习' }).click();
  await mp2.waitForSelector('.mj-modal', { timeout: 10000 });
  checks.push(`定缺弹窗：${await mp2.locator('.mj-modal h2').innerText()}`);
  checks.push(`定缺选项：${await mp2.locator('.mj-option').count()}`);
  await shot(mp2, '07-missing-modal');
  assert.equal(await mp2.locator('.mj-option:enabled').count(), 3);
  await mp2.locator('.mj-option:enabled').first().tap();
  await mp2.waitForSelector('.mj-modal', { state: 'detached', timeout: 10000 });
  await mp2.waitForSelector('.mj-myhand .is-pickable', { timeout: 10000 });
  checks.push('定缺后弹窗关闭（其余三家由 AI 自动定缺）');
  await mp2.waitForSelector('.mj-table', { timeout: 10000 });
  checks.push('四人定缺后牌桌出现');
  await shot(mp2, '08-xuecan-board');

  // ---------- 联机房间（桌面两窗口） ----------
  const host = await browser.newPage();
  const guest = await browser.newPage();
  watch(host, 'host'); watch(guest, 'guest');
  await host.goto(`${BASE}/games/mahjong`, { waitUntil: 'domcontentloaded' });
  await host.waitForSelector('.mj-lobby', { timeout: 15000 });
  await host.locator('.mj-input').first().fill('房主');
  await host.getByRole('button', { name: '创建联机房间' }).click();
  await host.waitForSelector('.mj-roombar', { timeout: 10000 });
  const code = (await host.locator('.mj-roombar__code').innerText()).replace('房间 ', '').trim();
  assert.match(code, /^[A-Z0-9]{4}$/);
  checks.push(`房间码 ${code}`);
  await shot(host, '09-room-lobby');

  await guest.goto(`${BASE}/games/mahjong`, { waitUntil: 'domcontentloaded' });
  await guest.waitForSelector('.mj-lobby', { timeout: 15000 });
  await guest.locator('.mj-input').first().fill('客人');
  await guest.locator('input[placeholder="4 位房间码"]').fill(code);
  await guest.getByRole('button', { name: '加入房间' }).click();
  await guest.waitForSelector('.mj-roombar', { timeout: 10000 });
  await guest.locator('.mj-seatlist__row').nth(3).waitFor({ timeout: 15000 });
  await host.locator('.mj-seatlist__row', { hasText: '客人' }).waitFor({ timeout: 10000 });
  assert.equal(await guest.locator('.mj-seatlist__row').count(), 4);
  checks.push('客人加入成功');
  await shot(host, '10-room-two-seats');

  // ---------- MJ06 复测：开局在线校验 + 返回牌局入口 ----------
  const g2 = await browser.newPage();
  const g3 = await browser.newPage();
  watch(g2, 'guest2'); watch(g3, 'guest3');
  for (const [p, name] of [[g2, '甲'], [g3, '乙']]) {
    await p.goto(`${BASE}/games/mahjong`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.mj-lobby', { timeout: 15000 });
    await p.locator('.mj-input').first().fill(name);
    await p.locator('input[placeholder="4 位房间码"]').fill(code);
    await p.getByRole('button', { name: '加入房间' }).click();
    await p.waitForSelector('.mj-roombar', { timeout: 10000 });
  }
  checks.push('四人房间到齐');
  const startEnabled = () => host.locator('button:enabled', { hasText: '开始牌局' }).waitFor({ timeout: 10000 });
  const startDisabled = () => host.locator('button:disabled', { hasText: '开始牌局' }).waitFor({ timeout: 10000 });
  await startEnabled();
  checks.push('四人在线时开局按钮可用');

  await g3.getByRole('button', { name: '离开' }).click();
  await g3.waitForSelector('.mj-lobby', { timeout: 10000 });
  await startDisabled();
  checks.push('一人离线时开局按钮禁用');
  await g3.locator('input[placeholder="4 位房间码"]').fill(code);
  await g3.getByRole('button', { name: '加入房间' }).click();
  await g3.waitForSelector('.mj-roombar', { timeout: 10000 });
  await startEnabled();
  checks.push('空位被接管后开局按钮恢复');

  await host.getByRole('button', { name: '开始牌局' }).click();
  await guest.waitForSelector('.mj-table', { timeout: 15000 });
  checks.push('房主开局后客人进入牌桌');
  await guest.getByRole('button', { name: '离开' }).click();
  await guest.waitForSelector('.mj-lobby', { timeout: 10000 });
  checks.push('对局中离席回到大厅');
  const backBtn = guest.getByRole('button', { name: '返回牌局' });
  await backBtn.waitFor({ timeout: 10000 });
  checks.push('大厅出现「返回牌局」入口');
  await backBtn.click();
  await guest.waitForSelector('.mj-table', { timeout: 15000 });
  assert.equal((await guest.locator('.mj-roombar__code').innerText()).replace('房间 ', '').trim(), code);
  checks.push('点击返回牌局回到原桌');
} finally {
  await browser.close();
}

console.log('=== E2E 检查 ===');
checks.forEach((c) => console.log('  ✓', c));
console.log(`运行期错误：${errors.length}`);
errors.forEach((e) => console.log('  ✗', e));
if (errors.length) process.exitCode = 1;
