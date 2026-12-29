import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import QRCode from 'qrcode';
import { materialProductionServer } from '../helpers/material-production-server.js';
import { createPreviewServer } from '../../scripts/preview-materials.mjs';

test('only selected labels print, a failed QR blocks printing and only that image is retried', async ({ page }) => {
  const f = await materialProductionServer();
  f.state.role = 'manager';
  const ids = ['synthetic-kit', 'synthetic-pressure'], requests = [];
  try {
    // The isolated management fixture serves the ledger but does not mount the SVG route.
    await page.route('**/api/materials/inventory/*/qr', async route => {
      const id = new URL(route.request().url()).pathname.split('/').at(-2);
      requests.push(id);
      if (id === ids[0] && requests.filter(value => value === id).length === 1) {
        return route.fulfill({ status: 503, json: { ok: false } });
      }
      return route.fulfill({ contentType: 'image/svg+xml', headers: { 'Cache-Control': 'no-store' },
        body: await QRCode.toString(`NJU-RC-${id}`, { type: 'svg' }) });
    });
    await page.goto(f.origin + '/console/materials?tab=inventory');
    for (const id of ids) {
      await page.locator(`tr[data-row-key="NJU-RC-${id}"]`).getByRole('checkbox', { name: '选择该行' }).check();
    }
    await page.getByRole('button', { name: '打印标签' }).click();
    const dialog = page.getByRole('dialog', { name: '打印物资标签' });
    const print = dialog.getByRole('button', { name: '打印', exact: true });
    await expect(dialog.getByText(/二维码加载失败/)).toBeVisible();
    await expect(print).toBeDisabled();
    await dialog.getByRole('button', { name: '重试加载' }).click();
    await expect(print).toBeEnabled();
    await page.emulateMedia({ media: 'print' });
    const result = await print.evaluate(button => {
      let capture;
      window.print = () => {
        const sheet = document.querySelector('body > .print-labels');
        capture = {
          sheetVisible: getComputedStyle(sheet).display !== 'none',
          otherContentHidden: ['root', 'overlay-root'].every(id => getComputedStyle(document.getElementById(id)).display === 'none'),
          codes: [...sheet.querySelectorAll('code')].map(node => node.textContent).sort(),
          ready: [...sheet.querySelectorAll('img')].filter(img => img.complete && img.naturalWidth > 0).length,
        };
      };
      button.click();
      return capture;
    });
    expect(result).toEqual({ sheetVisible: true, otherContentHidden: true, codes: ids.map(id => `NJU-RC-${id}`), ready: 2 });
    await page.emulateMedia({ media: 'screen' });
    await expect(dialog.locator('.asset-label__qr')).toHaveCount(2);
    await page.evaluate(() => { window.print = () => { throw Error('synthetic printer unavailable'); }; });
    await print.click();
    await expect(page.locator('body.printing-asset-labels, .print-labels')).toHaveCount(0);
    await expect(dialog.locator('.asset-label__qr')).toHaveCount(2);
    expect(requests.sort()).toEqual([ids[0], ...ids]);
    expect(f.writes).toHaveLength(0);
  } finally { await f.close(); }
});

test('manager navigation and legacy scan use the formal ledger without preloading venue or archive records', async ({ page }) => {
  const f = await materialProductionServer();
  f.state.role = 'manager';
  f.data['工位物资表'].find(row => row._id === 'synthetic-kit')['资产编码'] = 'Legacy-Kit-042';
  try {
    await page.goto(f.origin + '/materials');
    await expect(page.locator('.square-grid [href="/materials/rooms"]')).toBeVisible();
    await page.goto(f.origin + '/console/materials?tab=flows');
    await expect(page.getByRole('link', { name: '容量报表' })).toBeVisible();
    await expect(page.locator('.material-services [href="/console/materials/rooms"]')).toBeVisible();
    await expect(page.getByRole('button', { name: '归档清理' })).toBeVisible();
    await page.getByRole('button', { name: '扫码定位' }).click();
    const dialog = page.getByRole('dialog', { name: '按资产编码定位库存' });
    const code = dialog.locator('[name="code"]');
    await code.fill('Legacy-Kit-042');
    await code.press('Enter');
    await expect(dialog.getByText('NJU-RC-synthetic-kit', { exact: true })).toBeVisible();
    await code.fill('Legacy-Kit');
    await expect(dialog.getByRole('button', { name: '出库', exact: true })).toHaveCount(0);
    await code.press('Enter');
    await expect(dialog.getByText('查询失败')).toBeVisible();
    expect(f.requests.filter(r => /^\/api\/(?:venues|materials\/(?:capacity|archive))/.test(r.path))).toEqual([]);
    expect(f.writes).toHaveLength(0);
  } finally { await f.close(); }
});

test('local preview keeps production-only material actions out of the synthetic ledger', async ({ page }) => {
  const server = await createPreviewServer({ seedSyncFailure: false });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    await page.goto(origin + '/materials');
    await expect(page.locator('.square-grid').getByText('场地借用', { exact: true })).toBeVisible();
    await expect(page.locator('.square-grid [href="/materials/rooms"]')).toHaveCount(0);
    await page.goto(origin + '/console/materials?tab=inventory');
    await expect(page.getByRole('button', { name: '新增物资（本地演示）' })).toBeVisible();
    await expect(page.getByRole('button', { name: '打印标签' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: '容量报表' })).toHaveCount(0);
    await page.goto(origin + '/console/materials?tab=flows');
    await expect(page.getByRole('button', { name: '查询流水' })).toBeVisible();
    await expect(page.getByRole('button', { name: '归档清理' })).toHaveCount(0);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
