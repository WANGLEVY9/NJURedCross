/* global URL, console, performance, process, sessionStorage */
/* Run against the local standalone game with synthetic players and isolated storage. */
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createGame, applyAction } from '../public/app/games/boai/engine.js';
import { QUESTION_BY_ID } from '../public/app/games/boai/data.js';

const url = new URL('/games/boai', process.env.BOAI_BASE || 'http://127.0.0.1:4317');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
const output = 'test-results/boai';
await mkdir(output, { recursive: true });
const browser = await chromium.launch(process.env.BOAI_CHROMIUM
  ? { executablePath: process.env.BOAI_CHROMIUM } : { channel: 'chrome' });
const errors = [];
async function open(width, height, reducedMotion = 'no-preference') {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 900, reducedMotion });
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    const path = new URL(r.url()).pathname;
    if (r.status() >= 400 && path) errors.push([r.status(), path]);
  });
  return page;
}

// Play a reproducible round with four separate positions, without shipping test hooks.
function practice() {
  let s = createGame({ playerCount: 4, seed: 5, orderRoll: true });
  for (let i = 0; i < 63; i++) {
    const q = s.pending;
    let move = { type: 'roll' };
    if (q?.kind === 'info') move = { type: 'continue' };
    else if (q?.kind === 'target') move = { type: 'target', target: s.players.find(p => !p.retired && p.id !== q.actor).seat };
    else if (['choose', 'choice'].includes(q?.kind)) move = { type: 'choose', optionId: 'pay' };
    else if (q?.kind === 'promote') move = { type: 'promote', tile: q.candidates[0] };
    else if (q) move = { type: 'answer', optionId: q.questionKind === 'single'
      ? String(QUESTION_BY_ID[q.questionId].answer.trim().toUpperCase().charCodeAt(0) - 65) : 'correct' };
    const result = applyAction(s, move);
    assert.ifError(result.error);
    s = result.state;
  }
  assert.deepEqual(s.players.map(p => p.position), [2, 33, 25, 11]);
  return { s, ledger: [] };
}
async function screenshot(page, name) {
  await page.evaluate(async () => {
    await globalThis.document.fonts.ready;
    await Promise.all([...globalThis.document.querySelectorAll('.boai-page img')].map(image => image.decode()));
  });
  await page.screenshot({ path: output + '/' + name + '.jpg', quality: 93, animations: 'disabled' });
}
// Check the actual tile and detail artwork in both the single file and a live room.
async function checkBuildings(page) {
  const models = [
    [11, 'municipal', '南京市红十字会', '办公楼造型示意'],
    [23, 'duxia', '南京大学接受站', '南京大学杜厦图书馆'],
    [27, 'eyebank', '南京市红十字眼库', '眼库服务楼示意'],
  ];
  const board = page.locator('.play .boai-board');
  const modal = page.locator('.location-sheet');
  const offline = page.url().startsWith('file:');
  for (const [n, file, title, description] of models) {
    const tile = board.locator('[data-tile="' + n + '"]');
    const art = tile.locator('.tile-art > i');
    const readIcon = loc => loc.evaluate(async node => {
      const src = globalThis.getComputedStyle(node).backgroundImage.slice(5, -2);
      const image = new globalThis.Image();
      image.src = src;
      await image.decode();
      return { src, size: [image.naturalWidth, image.naturalHeight] };
    });
    const icon = await readIcon(art);
    assert.deepEqual(icon.size, [512, 512], title + ' 应使用独立模型');
    const path = '/assets/' + file + '.webp';
    const expected = await readFile(new URL('../public' + path, import.meta.url));
    if (offline) {
      assert.ok(icon.src === 'data:image/webp;base64,' + expected.toString('base64'), title + ' 未正确嵌入');
    } else {
      assert.equal(icon.src, url.origin + path);
      const result = await page.request.get(icon.src);
      assert.equal(result.headers()['content-type'], 'image/webp');
      assert.ok(expected.equals(await result.body()), title + ' 联机素材与源文件不一致');
    }
    await tile.click();
    assert.equal(await modal.locator('h2').innerText(), title);
    assert.ok((await modal.locator('.tile-description').innerText()).includes(description));
    assert.ok((await readIcon(modal.locator('.miniature > i'))).src === icon.src, title + ' 详情和棋盘应使用同款模型');
    await modal.locator('.x').click();
    await modal.waitFor({state: 'hidden'});
  }
  console.log((offline ? '离线' : '联机') + '棋盘 11、23、27 格的独立素材、详情、名称和说明均与正式版一致。');
}

async function checkLayout() {
  const page = await open(1440, 900);
  await page.goto(new URL('../play.html', import.meta.url).href);
  await page.locator('.boai-page #nickname').waitFor();
  await page.evaluate(data => sessionStorage.setItem('boai3.practice', JSON.stringify(data)), practice());
  await page.reload();
  await page.locator('button.roll').waitFor();
  assert.equal(await page.locator('.boai-tile').count(), 36);
  assert.equal(await page.locator('.boai-tile.occupied').count(), 4);
  assert.deepEqual(await page.locator('.garden img').first().evaluate(i => [i.naturalWidth, i.naturalHeight]), [3600, 3360]);
  for (const [width, height, name] of [[1440, 900, 'desktop'], [390, 844, 'mobile']]) {
    await page.setViewportSize({ width, height });
    await screenshot(page, name);
    const board = await page.locator('.boai-board').boundingBox();
    assert.ok(board.x >= -1 && board.y >= -1 && board.x + board.width <= width + 1 && board.y + board.height <= height + 1);
  }
  await checkBuildings(page);
  const settings = page.locator('.mast [title="设置"]');
  await settings.click();
  assert.ok(await page.getByRole('radio', { name: '慢速' }).isChecked());
  await page.getByRole('radio', { name: '快速' }).check();
  await page.reload();
  await settings.click();
  assert.ok(await page.getByRole('radio', { name: '快速' }).isChecked());
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '退出本局' }).click();
  await page.getByRole('button', { name: '确认退出' }).click();
  await page.locator('.boai-page #nickname').waitFor();
  await page.close();
}
// Read only the public projection. Keep seat credentials inside the test browser.
async function snapshot(page) {
  return page.evaluate(async () => {
    const { roomId, seat, token } = JSON.parse(sessionStorage.getItem('nhrc-boai-room'));
    const query = new globalThis.URLSearchParams({ seat, token });
    const response = await globalThis.fetch(`/api/games/boai/rooms/${roomId}/state?${query}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('房间状态读取失败 ' + response.status);
    const view = await response.json();
    return { state: view.state, seat: view.seat, myTurn: view.myTurn, online: view.seats.map(s => s.connected) };
  });
}

async function checkRefund(host, phone, fast) {
  const expected = applyAction(createGame({ playerCount: 3, seed: 4, orderRoll: true }), { type: 'roll' }).state;
  const { purpose, questionId } = expected.pending;
  assert.deepEqual(purpose, { type: 'facilityRefund', amount: 2, tile: 9 });
  const paid = await snapshot(fast);
  assert.equal(paid.seat, 2);
  assert.equal(paid.myTurn, true);
  assert.deepEqual(paid.state.lastRoll, expected.lastRoll);
  assert.equal(paid.state.players[2].love, 3);
  assert.deepEqual(paid.state.pending.purpose, purpose);
  assert.equal(paid.state.pending.questionId, undefined);
  await fast.reload();
  await fast.locator('.question .boai-option').first().waitFor();
  const resumed = await snapshot(fast);
  assert.equal(resumed.seat, paid.seat);
  assert.equal(resumed.myTurn, true);
  assert.deepEqual(resumed.state, paid.state);
  assert.equal(await fast.locator('.respondent .hearts').innerText(), '3');
  assert.match(await fast.locator('.respondent').innerText(), /已付\s*2/);
  await screenshot(fast, 'paid-reload');
  await fast.getByRole('button', { name: '查看行动记录', exact: true }).tap();
  const pendingBill = fast.locator('.bill');
  assert.equal(await pendingBill.locator('.bill-entry[data-type="charge"]').count(), 1);
  assert.equal(await pendingBill.locator('.bill-balance .hearts').innerText(), '3');
  assert.ok(!(await pendingBill.innerText()).includes(questionId));
  await fast.getByRole('button', { name: '关闭', exact: true }).tap();

  // Chromium keeps an existing SSE stream alive in offline mode. Stop it too, and
  // block SSE retries so that only the client's own polling can catch up.
  await phone.route('**/events?*', route => route.abort('internetdisconnected'));
  await phone.context().setOffline(true);
  await phone.waitForFunction(() => !globalThis.navigator.onLine);
  await phone.evaluate(() => globalThis.stop());
  assert.ok(await phone.evaluate(() => globalThis.fetch('/', { cache: 'no-store' }).then(() => false, () => true)));
  const index = QUESTION_BY_ID[questionId].answer.trim().toUpperCase().charCodeAt(0) - 65;
  await fast.locator('.boai-option').nth(index).dblclick();
  for (const page of [host, fast]) await page.locator('.feedback').waitFor();
  assert.equal(await phone.locator('.feedback').count(), 0);
  const answered = await snapshot(fast);
  assert.equal(answered.state.players[2].love, 5);
  assert.equal(answered.online[1], false);
  await Promise.all([
    phone.waitForResponse(r => r.ok() && new URL(r.url()).pathname.endsWith('/state')),
    phone.context().setOffline(false),
  ]);
  await phone.locator('.feedback').waitFor();
  assert.equal((await snapshot(host)).online[1], true, '恢复轮询后，其他玩家应看见该席位在线');
  assert.equal((await snapshot(phone)).seat, 1);
  await fast.locator('.feedback .primary').tap();
  for (const page of [host, phone, fast]) await page.locator('.feedback').waitFor({ state: 'hidden' });
  const settled = await snapshot(host);
  assert.equal(settled.state.players[2].love, 5);
  assert.equal(settled.state.players[2].position, 9);
  console.log('首访 9 格扣费后刷新回座，模拟断网期间答对，恢复网络后旁观端通过轮询同步，爱心值 5 → 3 → 5。');

  assert.equal(settled.state.actionSeq, 3);
  assert.equal(settled.state.bills.length, 1);
  const [receipt] = settled.state.bills;
  assert.equal(receipt.complete, true);
  const { events } = receipt;
  assert.deepEqual(events.map(e => e.type), ['roll', 'move', 'charge', 'question', 'reward']);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  assert.deepEqual([receipt.before, events[2].delta, events[3].questionId, events[4].delta, receipt.after],
    [5, -2, questionId, 2, 5]);
  for (const page of [host, phone, fast]) {
    const { state } = await snapshot(page);
    assert.deepEqual(state.bills, settled.state.bills);
    await page.getByRole('button', { name: '行动记录', exact: true }).click();
    const bill = page.locator('.bill');
    await bill.first().waitFor();
    assert.equal(await bill.count(), 1);
    const rows = await bill.locator('.bill-entry').evaluateAll(nodes => nodes.map(n => [n.dataset.type, n.dataset.eventId]));
    assert.deepEqual(rows, events.map(e => [e.type, e.id]));
    assert.ok((await bill.locator('.bill-entry[data-type="question"]').innerText()).includes(questionId));
    assert.equal(await bill.locator('.bill-balance .hearts').innerText(), '5');
  }
  await screenshot(phone, 'reconnected-bill');
}

async function checkRoom() {
  const host = await open(1440, 900);
  const phone = await open(390, 844, 'reduce');
  const fast = await open(844, 390);
  const pages = [host, phone, fast];
  // The UI takes its seed from the host clock. Only the test context uses a fixed value.
  await host.addInitScript(() => { Date.now = () => 4; });
  await host.goto(url.href);
  await host.getByText('房间联机', { exact: true }).click();
  await host.fill('#nickname', '金陵');
  await host.getByRole('button', { name: '3 人', exact: true }).click();
  await host.getByText('创建房间', { exact: true }).click();
  const code = await host.locator('.room-code strong').innerText();
  const link = url.href + '?room=' + code;
  const qr = await host.request.get(url.origin + '/invite.svg?room=' + code);
  assert.equal(qr.status(), 200);
  assert.match(await qr.text(), /<svg[^>]+>.*<path /);
  for (const [page, nick] of [[phone, '小宁'], [fast, '青禾']]) {
    await page.goto(link);
    assert.equal(await page.inputValue('#code'), code);
    await page.fill('#nickname', nick);
    await page.getByText('加入', { exact: true }).click();
    await page.locator('.room-code').waitFor();
  }
  await host.getByText('开始游戏', { exact: true }).click();
  await fast.locator('button.roll').waitFor();
  const originalBoard = await phone.locator('.play .boai-board').elementHandle();
  await phone.locator('.chat-tool').click();
  await phone.fill('#chatline', '尚未发送');
  const draft = await phone.locator('#chatline').elementHandle();
  await draft.evaluate(el => el.setSelectionRange(1, 3));
  await host.locator('.chat-tool').click();
  await host.fill('#chatline', '大家准备好了吗');
  await host.getByText('发送', { exact: true }).click();
  await phone.locator('.talk-feed').getByText('大家准备好了吗').waitFor();
  assert.deepEqual(await draft.evaluate(el => [el.isConnected, el.value, el.selectionStart, el.selectionEnd]),
    [true, '尚未发送', 1, 3]);
  await host.keyboard.press('Escape');
  await phone.keyboard.press('Escape');
  assert.ok(await originalBoard.evaluate(el => el.isConnected && !el.closest('[inert]')));
  await fast.getByRole('button', { name: '离开房间', exact: true }).click();
  assert.equal(await fast.locator('.confirmation p').first().innerText(),
    '本局会保留原座位。请在当前标签页点击「返回牌局」继续。');
  await screenshot(fast, 'leave-confirmation');
  await fast.getByText('确认离开', { exact: true }).click();
  await fast.getByText('返回牌局', { exact: true }).click();
  await fast.locator('button.roll:enabled').waitFor();
  await fast.locator('.mast [title="设置"]').click();
  await fast.getByRole('radio', { name: '快速' }).check();
  await fast.keyboard.press('Escape');
  for (const page of pages) {
    await page.locator('button.roll').waitFor();
    assert.equal(await page.locator('button.roll').isEnabled(), page === fast);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('boai3.stepRate')), page === fast ? '2' : null);
    await page.evaluate(() => {
      const trace = globalThis.trace = { steps: [], ghosts: false };
      const board = globalThis.document.querySelector('.boai-page');
      new globalThis.MutationObserver(() => {
        const tile = board.querySelector('.boai-tile.lit');
        const time = performance.now();
        if (tile && trace.steps.at(-1)?.tile !== tile.dataset.tile) trace.steps.push({ tile: tile.dataset.tile, time });
        if (board.querySelectorAll('.traveller').length > 1) trace.ghosts = true;
        if (board.querySelector('.arrive')) trace.landed ??= time;
        if (board.querySelector('.question')) trace.dialog ??= time;
      }).observe(board, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    });
  }
  await checkBuildings(host);
  const submitted = [];
  fast.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/action')) {
      const { type } = request.postDataJSON();
      if (['roll', 'answer', 'continue'].includes(type)) submitted.push(type);
    }
  });
  await fast.locator('button.roll').dblclick();
  for (const page of pages) {
    await page.locator('.question .boai-option').first().waitFor();
    const { steps, landed, dialog, ghosts } = await page.evaluate(() => globalThis.trace);
    assert.equal(ghosts, false);
    assert.equal(steps.at(-1).tile, '9');
    assert.ok(dialog - landed >= 1900 && dialog - landed < 3000);
    const timing = page === phone ? '减少动态效果' : page === host ? '慢速' : '快速';
    const period = steps.length > 1 ? Math.round((steps.at(-1).time - steps[0].time) / (steps.length - 1)) : 0;
    console.log(`${timing}，落点第 9 格，平均 ${period} 毫秒/格，落点停留 ${Math.round(dialog - landed)} 毫秒。`);
    if (page === phone) assert.equal(steps.length, 1);
    else {
      assert.deepEqual(steps.map(s => +s.tile), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
      assert.ok(Math.abs(period - (page === host ? 500 : 250)) < 90);
    }
    assert.ok(await page.locator('.boai-tile.occupied[data-tile="9"]').count());
  }
  await checkRefund(host, phone, fast);
  assert.deepEqual(submitted, ['roll', 'answer', 'continue']);
}
try {
  await checkLayout();
  await checkRoom();
  assert.deepEqual(errors, []);
  console.log('博爱之城桌面及手机布局、两档速度、落点高亮、三人联机、双击去重与三端账单验证通过。');
} finally {
  await browser.close();
}
