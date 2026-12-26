import { gameFramePage } from './game-frame.js';
import { reportTiming } from '../../core/telemetry.js';
import { button } from '../../ui/primitives.js';

// iframe load fires even on failure, and can be delayed by nonessential artwork.
function watchStartup(frame, loading) {
  const start = performance.now();
  const report = outcome => reportTiming({
    route: '/games/avalon', phase: 'paint', durationMs: performance.now() - start, outcome,
  });
  loading.style.zIndex = '1';
  const timer = setTimeout(() => showRetry('timeout'), 15000);
  function dispose() {
    clearTimeout(timer);
    frame.removeEventListener('avalon-ready', check);
    frame.removeEventListener('load', check);
  }
  function showRetry(outcome) {
    clearTimeout(timer);
    if (loading.querySelector('button') || !loading.isConnected) return;
    report(outcome);
    loading.replaceChildren(
      outcome === 'timeout' ? '加载时间较长，可以继续等待或重试。' : '牌桌加载失败，请重试。',
      button({ label: '重新加载', onClick: () => window.location.reload() }),
    );
  }
  function check() {
    const doc = frame.contentDocument;
    if (!doc?.querySelector('.av-page') || !doc.querySelector('[data-avalon-style]')?.sheet) {
      showRetry('incomplete');
      return;
    }
    dispose();
    loading.remove();
    report('success');
  }
  frame.addEventListener('avalon-ready', check);
  frame.addEventListener('load', check);
  return dispose;
}

export default async function () {
  return gameFramePage({
    title: '艾瓦隆行动', tagline: '5–10 人身份推理 · 单人练习 / 围桌 / 投屏',
    src: '/games/avalon/index.html', watchStartup,
  });
}
