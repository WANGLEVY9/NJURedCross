/* ==========================================================================
   console/materials-archive.js — safe cleanup of old material flows (E9).
   Backup-first, double-confirmed, soft-archive (never deletes rows). Stock
   quantity and borrow settlement are unaffected; only the ledger list hides
   the archived rows until restored.
   ========================================================================== */

import { h } from '../core/dom.js';
import { openDrawer } from '../ui/overlay.js';
import { button, field, notice, runWithLoading } from '../ui/primitives.js';
import { consoleApi } from '../core/api.js';
import { notify } from '../core/toast.js';

const CONFIRM_PHRASE = 'ARCHIVE-MATERIAL-FLOWS';

export function openArchiveDrawer({ onDone } = {}) {
  const beforeField = field({ label: '归档早于', name: 'before', type: 'date', hint: '按北京时间筛选，每次最多 100 条。日期不明或等待同步的流水将保留。' });
  const confirmField = field({ label: '确认口令', name: 'confirm', placeholder: CONFIRM_PHRASE, hint: '输入确认口令以证明操作已二次确认。' });
  const resultSlot = h('div', { aria: { live: 'polite' } });
  const statusSlot = h('div', { aria: { live: 'polite' } });
  const previewButton = button({ label: '预览归档范围', variant: 'secondary', iconName: 'search', onClick: () => preview() });
  const archiveButton = button({ label: '确认归档', variant: 'danger', iconName: 'archive', onClick: () => apply() });
  archiveButton.disabled = true;

  let selection = null, pending, saving = false;
  const drawer = openDrawer({
    eyebrow: '安全清理',
    title: '归档旧流水',
    description: '核对预览范围后，再输入确认口令。',
    onClose: () => pending?.abort(),
    beforeClose: () => !saving,
    width: 540,
    body: [
      notice('归档只隐藏流水列表中的旧记录，库存数量与借用结清状态不受影响。整行快照会先写入「物资流水归档备份表」，任一条失败即中止。', { tone: 'warning', title: '软归档说明' }),
      beforeField,
      previewButton,
      resultSlot,
      confirmField,
      statusSlot,
    ],
    footer: [h('span', { class: 'spacer' }), button({ label: '关闭', variant: 'ghost', onClick: () => drawer.close() }), archiveButton],
  });

  function invalidate() {
    pending?.abort();
    selection = null;
    archiveButton.disabled = true;
    confirmField.control.value = '';
    confirmField.setError(null);
    resultSlot.replaceChildren();
    statusSlot.replaceChildren();
  }
  beforeField.control.addEventListener('input', invalidate);
  beforeField.control.addEventListener('change', invalidate);

  async function preview() {
    if (saving || previewButton.dataset.loading) return;
    invalidate();
    const before = beforeField.control.value.trim();
    beforeField.setError(null);
    if (!before) { beforeField.setError('请选择归档日期'); return; }
    const controller = new AbortController();
    pending = controller;
    resultSlot.replaceChildren(h('div', { class: 'sk sk--block' }));
    try {
      const payload = await runWithLoading(previewButton, () => consoleApi.materials.archivePreview(before, { signal: controller.signal }));
      if (controller.signal.aborted || before !== beforeField.control.value) return;
      if (payload.before !== before || !payload.previewToken) throw new Error('预览结果不完整，请重新预览。');
      const previewCount = payload.count;
      const samples = (payload.samples || []).map((row) => h('div', { class: 'row-3 row-wrap' },
        h('code', { class: 't-caption', text: row.operation }),
        h('span', { class: 't-secondary', text: row.material }),
        h('span', { class: 't-caption t-faint', text: row.date ? String(row.date).slice(0, 10) : '' })));
      resultSlot.replaceChildren(
        h('p', { class: 't-caption', text: previewCount ? `本次将归档 ${before} 之前的 ${previewCount} 条流水。` : '没有符合条件的流水。' }),
        ...(payload.remaining ? [h('p', { text: `另有 ${payload.remaining} 条待处理，下一批需要重新预览。` })] : []),
        ...(samples.length ? [h('div', { class: 'stack-2' }, h('p', { class: 't-caption t-faint', text: '前 5 条样例' }), ...samples)] : []),
      );
      if (previewCount) selection = { before, token: payload.previewToken };
      archiveButton.disabled = !previewCount;
    } catch (error) {
      if (controller.signal.aborted) return;
      resultSlot.replaceChildren(notice(error.message || '预览失败，请重试。', { tone: 'error' }));
    }
  }

  async function apply() {
    const before = beforeField.control.value.trim();
    const confirm = confirmField.control.value.trim();
    if (saving || !selection || selection.before !== before) return;
    confirmField.setError(null);
    if (confirm !== CONFIRM_PHRASE) { confirmField.setError('确认口令不正确，请核对后输入。'); return; }
    statusSlot.replaceChildren();
    saving = true;
    beforeField.control.disabled = previewButton.disabled = confirmField.control.disabled = true;
    try {
      const payload = await runWithLoading(archiveButton, () => consoleApi.materials.archive(before, confirm, selection.token));
      notify.success('归档完成', payload.message || `已归档 ${payload.archived} 条流水。`);
    } catch (error) {
      invalidate();
      statusSlot.replaceChildren(notice(error.message || '归档结果未确认，请刷新核对后重新预览。', { tone: 'error' }));
      return;
    } finally {
      saving = false;
      beforeField.control.disabled = previewButton.disabled = confirmField.control.disabled = false;
    }
    drawer.close();
    onDone?.();
  }
}
