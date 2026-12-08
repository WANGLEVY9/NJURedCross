import { h, icon } from '../core/dom.js';
import { button } from '../ui/primitives.js';
import { plazaHero } from './plaza-hero.js';
import { activityEmblem } from './activity-emblem.js';
import { ACTIVITY_CATEGORY_OPTIONS } from '../shared/activity-taxonomy.js';
import { EVENTS_SLIDES } from './plaza-slides.js';

export const EVENT_SLIDES = EVENTS_SLIDES;

export function eventsHero({ slides = EVENT_SLIDES, explore } = {}) {
  return plazaHero({
    label: '活动广场',
    ariaLabel: '活动广场精选',
    variant: 'editorial',
    slides,
    copy: { titleLines: ['把善意，', '化作行动'], description: '查找志愿服务、急救培训与校园公益活动。' },
    actions: [
      explore ? button({ label: '探索活动', variant: 'primary', iconAfter: 'arrowDown', onClick: explore }) : null,
      button({ label: '我的报名', href: '/me', iconName: 'user' }),
    ].filter(Boolean),
  });
}

export function eventsCategories(onSelect) {
  const node = h('nav', { class: 'events-categories', aria: { label: '活动类别快捷筛选' } },
    ...['', ...ACTIVITY_CATEGORY_OPTIONS].map(category => h('button', {
      class: 'events-category', type: 'button', aria: { pressed: 'false' }, data: { category },
      on: { click: () => onSelect(category) },
    }, category ? activityEmblem(category) : icon('dashboard', 'ico'), h('strong', { text: category || '全部活动' }))));
  const setValue = value => [...node.children].forEach(control => {
    control.setAttribute('aria-pressed', String(control.dataset.category === value));
  });
  return { node, setValue };
}

export function eventsGuide() {
  const steps = [
    ['search', '选择活动', '浏览活动详情和参与要求'],
    ['edit', '提交报名', '填写并提交报名信息'],
    ['clock', '等待确认', '在「我的报名」查看结果'],
    ['pin', '到场参与', '按通知的时间和地点参加'],
  ];
  return h('aside', { class: 'events-guide', aria: { labelledby: 'events-guide-title' } },
    h('h2', { id: 'events-guide-title', text: '参与流程' }),
    h('ol', {}, ...steps.map(([iconName, title, detail]) =>
      h('li', {}, icon(iconName, 'ico'), h('div', {}, h('strong', { text: title }), h('span', { text: detail }))))));
}
