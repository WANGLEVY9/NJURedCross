// Synthetic players use separate browser contexts and the actual website middleware.
// No real accounts, external APIs or service credentials are used.
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createTablePreview } from '../../scripts/preview-game-rooms.mjs';

export async function startTableBrowser(game) {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined, headless: true });
  const port = Number(process.env.TABLE_SITE_PORT || 0);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid local port');
  const server = port ? null : createTablePreview();
  if (server) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (port || server.address().port);
  const root = base + '/games/' + game;
  const endpoint = base + '/api/games/' + game + '/room';
  const out = path.resolve(process.env.TABLE_PROOF || 'test-results/' + game + '-rooms');
  mkdirSync(out, { recursive: true });
  const players = [], errors = [];
  async function open(width, height, code = '') {
    const mobile = width < 920;
    const context = await browser.newContext({ locale: 'zh-CN', isMobile: mobile, hasTouch: mobile,
      viewport: { width, height }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const surface = game === 'avalon' ? page.frameLocator('.game-frame__stage') : page;
    const el = selector => surface.locator(selector);
    const btn = name => surface.getByRole('button', { name, exact: true });
    const hit = locator => mobile ? locator.tap() : locator.click();
    const tap = name => hit(btn(name));
    const snap = id => page.screenshot({ path: path.join(out, id + '.png') });
    const client = { page, context, surface, el, hit, tap, btn, snap, replies: [] };
    players.push(client);
    page.on('pageerror', error => errors.push(error.message.slice(0, 180)));
    page.on('response', async response => {
      if (!response.url().startsWith(endpoint)) return;
      if (response.url() !== endpoint) errors.push('unexpected query in room URL');
      if (response.status() >= 400) errors.push('room HTTP ' + response.status());
      const data = await response.json().catch(() => null);
      if (data?.table) client.replies.push(data.table);
    });
    await page.goto(root + (code ? '?room=' + code : ''));
    return client;
  }
  async function snapshotAll() {
    await Promise.allSettled(players.map((c, i) => c.snap('failure-' + i)));
    for (const [i, c] of players.entries()) {
      const message = await c.el('body').innerText({ timeout: 1200 }).catch(() => '');
      console.log(i, message.replace(/\s+/g, ' ').slice(-230));
    }
    console.log('errors', errors.slice(-10));
  }
  return { open, players, errors, snapshotAll, endpoint, root, async close() {
    await browser.close();
    if (!server) return;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  } };
}
