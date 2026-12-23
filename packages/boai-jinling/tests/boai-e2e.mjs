/* global URL, console, performance, process, sessionStorage */
/* Run against the local standalone game with synthetic players and isolated storage. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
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
  await fast.locator('button.roll').click();
  for (const page of pages) {
    await page.locator('.question .boai-option').first().waitFor();
    const { steps, landed, dialog, ghosts } = await page.evaluate(() => globalThis.trace);
    assert.equal(ghosts, false);
    assert.equal(steps.at(-1).tile, '9');
    assert.ok(dialog - landed >= 1900 && dialog - landed < 3000);
    if (page === phone) assert.equal(steps.length, 1);
    else {
      assert.deepEqual(steps.map(s => +s.tile), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
      const interval = (steps.at(-1).time - steps[0].time) / 8;
      assert.ok(Math.abs(interval - (page === host ? 500 : 250)) < 90);
    }
    assert.ok(await page.locator('.boai-tile.occupied[data-tile="9"]').count());
  }
  await fast.reload();
  await fast.locator('.boai-option').first().click();
  for (const page of pages) await page.locator('.feedback').waitFor();
  await fast.locator('.feedback .primary').click();
  for (const page of pages) await page.locator('.feedback').waitFor({ state: 'hidden' });
}
try {
  await checkLayout();
  await checkRoom();
  assert.deepEqual(errors, []);
  console.log('博爱之城桌面及手机布局、两档速度、落点高亮与三人联机验证通过。');
} finally {
  await browser.close();
}
