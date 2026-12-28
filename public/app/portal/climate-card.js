/* ==========================================================================
   气候哨兵 · 韧性社区 入口卡片 —— 在「内建广场」固定展示。
   与 UNO 卡并列，由 warmth-birthday / warmth-legacy 各自构造。
   ========================================================================== */
import { h, icon } from '../core/dom.js';
import { button } from '../ui/primitives.js';
const LOGO = '/games/boai/assets/map.webp';

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('link[data-climate-entry-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/styles/climate-entry.css';
  link.dataset.climateEntryStyle = '1';
  document.head.append(link);
}

export function buildClimateCard() {
  ensureStyles();
  return h('article', { class: 'community-program community-program--climate', id: 'boai-entry' },
    h('div', { class: 'community-program__top' }, h('span', { text: '微缩金陵 · 合作行动' }), icon('sparkle', 'ico')),
    h('div', { class: 'community-art community-art--climate', attrs: { 'aria-hidden': 'true' } },
      h('img', { attrs: { src: LOGO, alt: '' } })),
    h('div', { class: 'community-program__copy' },
      h('h2', { text: '博爱之城 · 三献行动' }),
      h('p', { text: '在微缩金陵城里协作完成三献行动。\n3–7 人同屏轮流操作，或开联机房间一起行动。' }),
      h('p', { class: 'community-program__description', text: '原创城市地图与事件牌，非官方、非商业的内部娱乐功能；联机房间数据仅在内存，服务器重启即清空。' })),
    h('div', { class: 'community-program__participation' },
      h('span', { class: 'community-program__status', text: '无需登录即可试玩' }),
      h('div', { class: 'community-program__actions' },
        button({ label: '进入城市', href: '/games/boai', variant: 'primary', iconAfter: 'arrowRight' }))),
    h('details', { class: 'community-program__privacy' },
      h('summary', { text: '玩法说明' }),
      h('p', { text: '社区与灾谣两阵营，白天提名表决、夜晚秘密行动。韧性初始 3、上限 4，归零则灾谣获胜；首领离队且无人接任则社区获胜。' }),
      h('ul', null, ...['由协调员掌握真实身份并执行流程', '角色与科普内容须经相关工作者审核后正式宣传', '规则以完整规则书与策划案为准'].map((item) => h('li', { text: item })))));
}
