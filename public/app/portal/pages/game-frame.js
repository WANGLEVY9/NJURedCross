/* 独立游戏外壳：站点导航 + 全屏同源 iframe，保证与主站 chrome 一致。 */
import { h } from '../../core/dom.js';
import { button } from '../../ui/primitives.js';
import { assetUrl } from '../../core/asset-url.js';

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('link[data-game-frame-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = assetUrl('/styles/game-frame.css');
  link.dataset.gameFrameStyle = '1';
  document.head.append(link);
}

export function gameFramePage({ title, tagline, src, watchStartup }) {
  ensureStyles();
  const frame = h('iframe', {
    class: 'game-frame__stage',
    attrs: { src, title, loading: 'eager', allow: 'autoplay; fullscreen; microphone' },
  });
  const loading = h('div', { class: 'game-frame__loading', attrs: { role: 'status', 'aria-label': title } },
    h('span', { class: 'game-frame__spinner', attrs: { 'aria-hidden': 'true' } }),
    h('span', { text: '正在加载牌桌…' }));
  const dispose = watchStartup?.(frame, loading);
  if (!watchStartup) frame.addEventListener('load', () => loading.remove(), { once: true });
  const node = h('section', { class: 'game-frame', attrs: { 'aria-label': title } },
    h('header', { class: 'game-frame__bar' },
      h('div', { class: 'game-frame__heading' },
        h('h1', { text: title }),
        tagline ? h('p', { text: tagline }) : null),
      h('div', { class: 'game-frame__actions' },
        button({ label: '返回内建广场', href: '/community#games', variant: 'secondary', iconName: 'chevronLeft',
          data: { native: 'true' } }))),
    h('div', { class: 'game-frame__body' }, loading, frame));
  return { node, dispose };
}

export default async function loadGameFrame(query) {
  return gameFramePage(query);
}
