/* ==========================================================================
   console/materials-labels.js — batch label printing for inventory assets (D1).
   The QR endpoint encodes the canonical NJU-RC-<id> asset code.
   Keep print rules in material-services.css to respect the site's CSP.
   ========================================================================== */

import { h } from '../core/dom.js';
import { openModal } from '../ui/overlay.js';
import { button, notice } from '../ui/primitives.js';
import { notify } from '../core/toast.js';
import { consoleApi } from '../core/api.js';

const LABEL_COLUMNS = 3;
const QR_CONCURRENCY = 4;

function labelNode(item) {
  return h('div', { class: 'asset-label' },
    h('img', { class: 'asset-label__qr', data: { src: consoleApi.materials.qrUrl(item.id) }, alt: `${item.code} 二维码` }),
    h('div', { class: 'asset-label__meta' },
      h('b', { class: 'asset-label__name', text: item.name }),
      h('code', { class: 'asset-label__code', text: item.code }),
      h('span', { class: 'asset-label__where', text: item.center || '未分类' })));
}

function printGrid(grid, preview) {
  // Move the decoded images. Cloning triggers another request for every no-store QR.
  const container = h('div', { class: 'print-labels' });
  document.body.append(container);
  try {
    if (getComputedStyle(container).display !== 'none') {
      notify.error('打印样式未加载', '请刷新页面后重试。');
      return;
    }
    document.body.classList.add('printing-asset-labels');
    container.append(grid);
    window.print();
  } catch {
    notify.error('无法打开打印窗口', '请检查浏览器的打印权限。');
  } finally {
    document.body.classList.remove('printing-asset-labels');
    if (grid.parentNode === container) preview.append(grid);
    container.remove();
  }
}

export function openPrintLabels(items) {
  if (!items.length) {
    notify.info('请先勾选物资', '在库存台账中勾选要打印标签的物资。');
    return;
  }
  if (items.some(item => !item.id || item.code !== `NJU-RC-${item.id}`) || new Set(items.map(item => item.code)).size !== items.length) {
    notify.error('资产编码重复或不一致', '请刷新库存台账后重新选择。');
    return;
  }
  const grid = h('div', { class: 'asset-label-grid' }, ...items.map(labelNode));
  const preview = h('div', { class: 'asset-label-preview' }, grid);
  const status = h('p', { class: 't-caption', aria: { live: 'polite' } });
  const print = button({ label: '打印', variant: 'primary', iconName: 'file', onClick: () => printGrid(grid, preview) });
  const retry = button({ label: '重试加载', variant: 'secondary', onClick: () => load() });
  const images = [...grid.querySelectorAll('img')];
  let closed = false;

  async function load() {
    retry.hidden = true;
    print.disabled = true;
    status.textContent = '正在加载二维码…';
    const pending = images.filter(img => !img.naturalWidth);
    let failed = 0;
    async function worker() {
      while (!closed && pending.length) {
        const img = pending.pop();
        img.src = img.dataset.src;
        try { await img.decode(); }
        catch { img.removeAttribute('src'); failed++; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(pending.length, QR_CONCURRENCY) }, worker));
    if (closed) return;
    status.textContent = failed ? `有 ${failed} 张二维码加载失败，请重试。` : '二维码已就绪。';
    retry.hidden = !failed;
    print.disabled = Boolean(failed);
  }

  const modal = openModal({
    title: '打印物资标签',
    width: 760,
    body: [
      notice(`已选择 ${items.length} 件物资，每页按 ${LABEL_COLUMNS} 列排版。打印时请选择 A4 纸张和实际大小。`, { tone: 'info' }),
      status, preview,
    ],
    footer: [
      h('span', { class: 'spacer' }),
      button({ label: '取消', variant: 'ghost', onClick: () => modal.close() }),
      retry, print,
    ],
    onClose: () => { closed = true; },
  });
  load();
}
