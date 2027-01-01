// Keep unfinished game markup out of the portal. With a cold stylesheet the
// browser otherwise paints full-width SVGs or a default-size iframe first.
import { h, icon } from '../core/dom.js';
import { getCurrent } from '../core/router.js';

const styles = new Map();
function load(name) {
  if (styles.has(name)) return styles.get(name);
  const marker = 'data-' + (name === 'mahjong' ? 'mj' : name) + '-style';
  let existing = document.querySelector('link[' + marker + ']');
  if (existing?.sheet) return Promise.resolve();
  // The parser-blocking cover stylesheet has already settled by module
  // execution. If it failed, retry instead of waiting for a past load event.
  if (existing?.hasAttribute('data-boot-style')) {
    existing.remove();
    existing = null;
  }
  const link = existing || document.createElement('link');
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(failed, 12000);
    function finish() {
      clearTimeout(timer);
      link.removeEventListener('load', loaded);
      link.removeEventListener('error', failed);
    }
    function loaded() {
      finish();
      resolve();
    }
    function failed() {
      finish();
      styles.delete(name);
      link.remove();
      reject(new Error('牌桌样式未能加载，请检查网络后重试。'));
    }
    link.addEventListener('load', loaded);
    link.addEventListener('error', failed);
    if (!existing) {
      const version = document.documentElement.dataset.assetVersion;
      link.rel = 'stylesheet';
      link.href = '/styles/' + name + '.css' + (version ? '?v=' + encodeURIComponent(version) : '');
      link.setAttribute(marker, '1');
      document.head.append(link);
    }
  });
  styles.set(name, ready);
  return ready;
}

// Use the portal's timed render and retry path. When another route won the
// race, do not install audio, resize observers or room listeners for this one.
export async function gameStyles(context, ...names) {
  const current = () => !context || !getCurrent() || getCurrent() === context;
  // Keep a warm navigation instant. A cold first visit gets a neutral status
  // in the empty outlet until the portal replaces it with the page or retry UI.
  let status;
  const timer = setTimeout(() => {
    const outlet = document.querySelector('main.portal__outlet');
    if (!current() || !outlet || outlet.firstElementChild || document.querySelector('#boot-screen[data-game-loading]')) return;
    status = h('div', { class: 'state', role: 'status', data: { gameLoading: '1' } },
      h('div', { class: 'state__art' }, icon('sparkle', 'ico')),
      h('div', { class: 'state__text', text: '正在准备牌桌…' }));
    outlet.append(status);
  }, 150);
  try {
    await Promise.all(names.map(load));
    return current();
  } finally {
    clearTimeout(timer);
    if (!current()) status?.remove();
  }
}
