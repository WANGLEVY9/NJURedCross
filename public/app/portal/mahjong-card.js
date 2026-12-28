/* 麻将 · 双模式 入口卡片 —— 内建广场固定展示。 */
import { h, icon } from '../core/dom.js';
import { button } from '../ui/primitives.js';

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('link[data-mj-entry-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  const version = document.documentElement.dataset.assetVersion;
  link.href = '/styles/mahjong-entry.css' + (version ? '?v=' + encodeURIComponent(version) : '');
  link.dataset.mjEntryStyle = '1';
  document.head.append(link);
}

export function buildMahjongCard() {
  ensureStyles();
  const artwork = h('img', {
    class: 'mj-entry-art', attrs: { src: '/assets/mahjong/entry.webp', alt: '', loading: 'lazy', decoding: 'async' },
    on: { load: e => e.currentTarget.parentElement?.classList.add('has-porcelain') },
  });
  return h('article', { class: 'community-program community-program--mahjong', id: 'mahjong-entry' },
    h('div', { class: 'community-program__top' }, h('span', { text: '一桌两玩 · 在线联机' }), icon('heart', 'ico')),
    h('div', { class: 'community-art community-art--mahjong', attrs: { 'aria-hidden': 'true' } },
      artwork,
      h('div', { class: 'mj-entry-tiles' },
        h('span', { class: 'mj-entry-tile mj-entry-tile--red', text: '一萬' }),
        h('span', { class: 'mj-entry-tile mj-entry-tile--green', text: '發' }),
        h('span', { class: 'mj-entry-tile mj-entry-tile--blue', text: '九筒' }))),
    h('div', { class: 'community-program__copy' },
      h('h2', { text: '南小红麻将 · 双模式（胡言乱语）' }),
      h('p', { text: '推倒胡与四川血战到底，开局前自由选择。可单机练习，也可开四人房间。' }),
      h('p', { class: 'community-program__description', text: '南大红会 · 胡言乱语。手机和电脑都能直接试玩。' })),
    h('div', { class: 'community-program__participation' },
      h('span', { class: 'community-program__status', text: '无需登录即可试玩' }),
      h('div', { class: 'community-program__actions' },
        button({ label: '进入游戏', href: '/games/mahjong', variant: 'primary', iconAfter: 'arrowRight' }))),
    h('details', { class: 'community-program__privacy' },
      h('summary', { text: '两种玩法' }),
      h('ul', null,
        ...['推倒胡：136 张含字牌，可吃碰杠胡，牌型成型即可和，常见番种加分。',
          '血战到底：108 张无字牌，开局定缺、不能吃，缺门未净不能和；一家和牌后继续血战，杠牌即时结算。',
          '简化口径，非国标 81 番完整竞技规则；正式宣传前番种与文案需按红会口径复核。'].map((item) => h('li', { text: item })))));
}
