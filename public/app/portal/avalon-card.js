/* 艾瓦隆行动 入口卡片 —— 内建广场固定展示。 */
import { h, icon } from '../core/dom.js';
import { button } from '../ui/primitives.js';

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('link[data-avalon-entry-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/styles/avalon-entry.css';
  link.dataset.avalonEntryStyle = '1';
  document.head.append(link);
}

export function buildAvalonCard() {
  ensureStyles();
  return h('article', { class: 'community-program community-program--avalon', id: 'avalon-entry' },
    h('div', { class: 'community-program__top' }, h('span', { text: '5–10 人 · 身份推理' }), icon('sparkle', 'ico')),
    h('div', { class: 'community-art community-art--avalon', attrs: { 'aria-hidden': 'true' } },
      h('span', { class: 'community-art__paper' }), h('span', { class: 'community-art__seal' })),
    h('div', { class: 'community-program__copy' },
      h('h2', { text: '艾瓦隆行动' }),
      h('p', { text: '隐藏身份、组队表决、最终指认。\n支持单人练习、围桌轮流看牌与投屏公共局面。' }),
      h('p', { class: 'community-program__description', text: '离线可玩的身份推理桌游，非官方、非商业的内部娱乐功能；私密面板失焦或超时自动盖住。' })),
    h('div', { class: 'community-program__participation' },
      h('span', { class: 'community-program__status', text: '无需登录即可使用' }),
      h('div', { class: 'community-program__actions' },
        button({ label: '开始行动', href: '/games/avalon', variant: 'primary', iconAfter: 'arrowRight' }))),
    h('details', { class: 'community-program__privacy' },
      h('summary', { text: '玩法说明' }),
      h('p', { text: '善良与邪恶两阵营，组队执行任务并表决；刺客可在最后指认梅林翻盘。主持人再次发牌前需重新输入口令。' }),
      h('ul', null, ...['非官方、非商业的内部娱乐', '投屏窗口只呈现公共局面', '私密面板失焦或超时自动遮盖'].map((item) => h('li', { text: item })))));
}
