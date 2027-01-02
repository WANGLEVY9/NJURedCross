import { dataTable } from '../ui/table.js';
/* ==========================================================================
   console/lib.js — shared plumbing for console pages.
   Guarantees every data region implements loading / empty / error / retry
   without each page re-inventing it.
   ========================================================================== */

import { h, clear } from '../core/dom.js';
import { countOnVisible } from '../core/motion.js';
import { errorState, skeletonRows, skeletonMetrics, skeletonBlock, button, metric } from '../ui/primitives.js';

/**
 * A self-contained data region.
 * @param {object} config
 * @param {() => Promise<any>} config.load
 * @param {(data:any, ctx:{reload:Function, slot:HTMLElement}) => Node|Node[]} config.render
 * @param {() => void} [config.onAccessLost]
 * @param {Node} [config.skeleton]
 * @param {string} [config.errorTitle]
 */
export function asyncRegion({ load, render, onAccessLost, skeleton = null, errorTitle = '这个区域无法加载', lazy = false }) {
  const slot = h('div', { class: 'region' });
  let loaded = false, started = false, sequence = 0, latest;
  const redraw = () => {
    if (latest === undefined) return;
    const output = render(latest, { reload, redraw, slot });
    clear(slot);
    for (const child of (Array.isArray(output) ? output : [output]).flat()) if (child) slot.append(child);
    countOnVisible(slot);
  };
  const reload = async () => {
    const fresh = started;
    started = true;
    const current = ++sequence;
    slot.setAttribute('aria-busy', 'true');
    if (!loaded) {
      clear(slot);
      slot.append(skeleton ? skeleton.cloneNode(true) : skeletonRows(4));
    }
    try {
      const data = await load({ fresh });
      if (current !== sequence) return;
      latest = data;
      const output = render(data, { reload, redraw, slot });
      clear(slot);
      for (const child of (Array.isArray(output) ? output : [output]).flat()) if (child) slot.append(child);
      countOnVisible(slot);
      loaded = true;
    } catch (error) {
      if (current !== sequence) return;
      const denied = error.status === 401 || error.status === 403;
      if (denied) onAccessLost?.();
      if (!loaded || denied) { clear(slot); loaded = false; latest = undefined; }
      slot.querySelector('.region__refresh-error')?.remove();
      const message = h('div', { class: 'region__refresh-error' }, errorState({ title: errorTitle, error, onRetry: reload }));
      slot.append(message);
    } finally {
      if (current === sequence) slot.removeAttribute('aria-busy');
    }
  };
  slot.reload = reload;
  slot.redraw = redraw;
  slot.ensureLoaded = () => { if (!started) reload(); };
  if (!lazy) reload();
  return slot;
}

export const skeletons = { rows: skeletonRows, metrics: skeletonMetrics, block: skeletonBlock };

/** A titled workspace region with an optional action row — not a card. */
export function region({ label = '', title, description = '', actions = [], body, dense = false }) {
  return h(
    'section',
    { class: ['wsregion', dense ? 'wsregion--dense' : null].filter(Boolean) },
    h(
      'header',
      { class: 'wsregion__head' },
      h(
        'div',
        { class: 'section-head__text' },
        label ? h('p', { class: 't-label', text: label }) : null,
        h('h2', { class: 't-h3', text: title }),
        description ? h('p', { class: 't-caption', text: description }) : null,
      ),
      h('span', { class: 'spacer' }),
      ...actions,
    ),
    h('div', { class: 'wsregion__body' }, body),
  );
}

/** Two-column workspace split: primary work area plus a context column. */
export function columns(primary, secondary, { ratio = '1.6fr 1fr' } = {}) {
  const node = h('div', { class: 'wscols' }, h('div', { class: 'stack-8' }, primary), h('div', { class: 'stack-8' }, secondary));
  node.style.setProperty('--cols', ratio);
  return node;
}

/** Refresh affordance bound to a region's own reload function. */
export function reloadAction(slot, label = '刷新') {
  return button({
    label,
    variant: 'ghost',
    size: 'sm',
    iconName: 'refresh',
    iconMotion: 'spin',
    onClick: () => slot.reload?.(),
  });
}

/** Opt-in operational record lists: bounded DOM and readable phone summaries. */
export function recordTable(config) {
  return dataTable({ pageSize: 25, mobileCards: true, ...config });
}

/** Operational counts must be correct immediately after asynchronous reads. */
export const summaryMetric = config => metric({ ...config, animate: false });
