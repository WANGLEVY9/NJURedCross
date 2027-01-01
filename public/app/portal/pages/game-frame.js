/* 独立游戏外壳：站点导航 + 全屏同源 iframe，保证与主站 chrome 一致。 */
import { h } from '../../core/dom.js';
import { button } from '../../ui/primitives.js';
import { reportTiming } from '../../core/telemetry.js';
import { gameAt, gameLoadingContent } from '../game-loading.js';

// A successful document load can precede Boai's dynamic import or UNO's
// first hand. Keep the cover until the game itself is ready to interact.
function watchStartup(frame, loading, game) {
  const start = performance.now();
  const report = outcome => reportTiming({
    route: game.href, phase: 'paint', durationMs: performance.now() - start, outcome,
  });
  const timer = setTimeout(() => showRetry('timeout'), 15000);
  const observer = new MutationObserver(check);
  function dispose() {
    clearTimeout(timer);
    observer.disconnect();
    frame.removeEventListener('avalon-ready', check);
    frame.removeEventListener('load', check);
  }
  function showRetry(outcome) {
    clearTimeout(timer);
    if (loading.querySelector('button') || !loading.isConnected) return;
    report(outcome);
    const status = loading.querySelector('[role="status"]');
    status.textContent = outcome === 'timeout' ? '加载时间较长，可以继续等待或重试。' : '游戏加载失败，请重试。';
    status.after(button({ label: '重新加载', onClick: () => window.location.reload() }));
  }
  function check() {
    const doc = frame.contentDocument;
    if (!doc?.body) return showRetry('incomplete');
    if (game.id === 'avalon') {
      if (!doc.querySelector('.av-page') || !doc.querySelector('[data-avalon-style]')?.sheet) return showRetry('incomplete');
    } else if (game.id === 'boai') {
      if (!doc.querySelector('[data-boai-style]')?.sheet) return showRetry('incomplete');
      if (!doc.querySelector('.boai-page')) {
        observer.observe(doc.body, { childList: true });
        return;
      }
    } else {
      const launch = doc.getElementById('startup');
      if (!launch || launch.dataset.error) return showRetry('incomplete');
      if (!launch.hidden) {
        observer.observe(launch, { attributes: true, attributeFilter: ['hidden', 'data-error'] });
        return;
      }
    }
    dispose();
    frame.inert = false;
    loading.remove();
    report('success');
  }
  frame.addEventListener('avalon-ready', check);
  frame.addEventListener('load', check);
  return dispose;
}

export function gameFramePage({ title, tagline, path, invite }) {
  const game = gameAt(path);
  const frame = h('iframe', {
    class: 'game-frame__stage',
    attrs: { src: game.href + '/index.html' + invite, title, inert: true, loading: 'eager', allow: 'autoplay; fullscreen; microphone' },
  });
  const loading = h('div', {
    class: 'game-frame__loading game-loading', data: { game: game.id }, html: gameLoadingContent(game),
  });
  const dispose = watchStartup(frame, loading, game);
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
