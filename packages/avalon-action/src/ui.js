import { h } from '../../../public/app/core/dom.js';
import { deck } from '../art/deck.js';
export { h };
const icons = {
  knight: 'M4 21h16M6 18h12M7 17c.5-4 5-5 5-9L6 12 3 10l5-6V1l3 2c6 0 8 5 8 14ZM9 6h.1',
  shield: 'M12 2c2 2 5 3 9 3l-1 8c-.5 4-4 7-8 9-4-2-7.5-5-8-9L3 5c4 0 7-1 9-3ZM8 12l3 3 5-6',
  users:
    'M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-2a6.5 6.5 0 0 1 13 0v2M15 4a3.5 3.5 0 0 1 0 7m2 3q5 .3 5 7',
  solo: 'M12 4a3 3 0 1 0 .01 0M8 11h8M10 11c0 5-2 5-3 7h10c-1-2-3-2-3-7M6 21h12M3 3v4M1 5h4M20 9v4m-2-2h4',
  link: 'M10 13a5 5 0 0 0 7.4.6l3-3a5 5 0 0 0-7.1-7.1L11.5 5M14 11a5 5 0 0 0-7.4-.6l-3 3a5 5 0 0 0 7.1 7.1l1.8-1.7',
  signal: 'M2 8Q12-1 22 8M5 12q7-6 14 0M9 16q3-3 6 0M12 20h.1',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8M19 5q6 7 0 14',
  muted: 'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m-6 0 6-6',
  gear: 'm10 2 4 0 .8 2.6 1.8.9 2.6-.5 2 3.5-1.8 2v2.7l1.8 2-2 3.6-2.6-.6-1.8 1-.8 2.8h-4l-.9-2.8-1.7-1-2.6.6-2-3.6 1.8-2v-2.7l-1.8-2 2-3.5 2.6.5 1.7-.9ZM15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 0 0 7 0',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  shrink: 'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  down: 'M5 9l7 7 7-7',
  close: 'M5 5l14 14M19 5 5 19',
  check: 'M4 12l5 5L20 6',
  book: 'M12 6Q8 3 2 4v15q5-1 10 2 5-3 10-2V4q-6-1-10 2v15M6 8l2 .4m-2 3 2 .5',
  cards: 'M6 19l-4-1 3-14 5 1M10 4l.5-2 11 3-3 15-11-2ZM15 9l1 3-2 2-1-3Z',
  scroll:
    'M6 4a2 2 0 0 0-4 0v3h4m0-3v15a2 2 0 0 1-4 0h1m3 2h12q3 0 3-3v-2H10q.5 5-4 5M4 2h12a3 3 0 0 1 3 3v11M10 7h5m-5 4h3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7ZM15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
  hide: 'M2 3l20 18M9.8 5.3Q17 3 22 12l-2.6 3.4M5 8l-3 4q5 9 14.6 6',
  lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  crown: 'M4 17 2 6l6 5 4-8 4 8 6-5-2 11ZM5 21h14',
  plus: 'M4 12h16M12 4v16',
  moon: 'M20 15A9 9 0 0 1 9 3a9.3 9.3 0 1 0 11 12ZM17 2v6m-3-3h6',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M19 5l-1.5 1.5M5 19l1.5-1.5M19 19l-1.5-1.5M17 12a5 5 0 1 0-10 0 5 5 0 0 0 10 0',
  feather: 'M3 21 16 8M7 17l1-8 6-6q3-2 7 0 2 4-1 8l-2 2h-4l1 2-3 2Z',
  chat: 'M4 4h16q2 0 2 2v10q0 2-2 2H10l-5 4v-4H4q-2 0-2-2V6q0-2 2-2ZM7 11h.2m4.7 0h.2m4.7 0h.2',
  hour: 'M6 2h12v4q0 3-6 6 6 3 6 6v4H6v-4q0-3 6-6-6-3-6-6ZM9 18h6M9 6h6',
  play: 'M7 4v16l13-8Z',
  cast: 'M3 16v-3a8 8 0 0 1 8 8H8a5 5 0 0 0-5-5m0 4v1M3 9V4h18v16h-6M3 9q11 1 12 11',
  copy: 'M8 8h13v13H8ZM4 16H3V3h13v1',
  home: 'M2 11 12 2l10 9m-17 0v10h5v-7h4v7h5V11',
  cube: 'M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10',
  reset: 'M4 4v6h6M4 10A8 8 0 1 1 5 17',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v6m0-10v.1',
  target: 'M20 12a8 8 0 1 0-16 0 8 8 0 0 0 16 0ZM12 1v6m0 10v6M1 12h6m10 0h6M12 12h.1',
};
export function icon(name, cls = '') {
  return h(
    'svg',
    {
      class: 'ico ' + cls,
      viewBox: '0 0 24 24',
      width: 22,
      height: 22,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.65,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    },
    h('path', { d: icons[name] || icons.info })
  );
}
export const asset = (path) => deck[path] || globalThis.AVALON_ASSETS[path];
export const el = (cls, ...kids) => h('div', { class: cls }, kids);
export const span = (cls, ...kids) => h('span', { class: cls }, kids);
export const txt = (tag, ...kids) => h(tag, null, kids);
export const pic = (src, cls, alt = '') => h('img', { class: cls, src: asset(src), alt, draggable: 'false' });
export const control = (action, cls, attrs, ...kids) =>
  h('button', { type: 'button', class: cls, 'data-do': action, ...attrs }, kids);
export const btn = (action, label, ic, cls = 'av-solid', attrs = {}) =>
  control(action, 'av-btn ' + cls, attrs, ic && icon(ic), span('btn-copy', label));
export const glyph = (action, ic, label, sel = '') =>
  control(action, 'av-glyph ' + sel, { 'aria-label': label, title: label }, icon(ic));
export const rule = (label) => el('av-rule', span('wing'), span('engraving', label), span('wing'));
export const num = (v) => String(v).padStart(2, '0');
export const round = (i) => '一二三四五'[i];
export const taskLabel = (i) => '第' + round(i) + '轮';
export const seatLabel = (i) => i + 1 + ' 号';
export const group = (arr) => arr.map((i) => i + 1).join('、') + ' 号';
export const heroName = (name) => (name.length > 9 ? Array.from(name).slice(0, 8).join('') + '…' : name);
export const campText = (camp) => (camp === 'guard' ? '守护' : '威胁');
export const badge = (type, label) => span('av-badge ' + type, label);
export const marker = (type = 'blank', label) => span('seal ' + type, label && span('seal-n', label));
export const pill = (action, value, label, active, attr = {}) =>
  control(
    action + ':' + value,
    'av-pill' + (active ? ' selected' : ''),
    { 'aria-pressed': String(!!active), ...attr },
    label
  );
export const face = (role) => pic('roles/' + role.name + '.webp', 'paper-face', role.name + '实体牌');
export const field = (id, name, value, max, extra = {}) =>
  h(
    'label',
    { class: 'setting-field' },
    span('field-label', name),
    h('input', { value, 'data-field': id, maxlength: max, autocomplete: 'off', ...extra })
  );
export const lineItem = (a, b, ...c) => el('av-line', span('sub', a), span('value', b), ...c);
export const prettyRoom = (v) =>
  v.variant === 'hidden'
    ? '9 人 · 隐匿版'
    : v.variant === 'rumor'
      ? '9 人 · 谣言版'
      : v.playerCount + ' 人局';
export const titleOf = (mode) =>
  ({ shared: '围桌主持', solo: '单人演练', online: '联机对局', cast: '公共投屏' })[mode] || '';
export function panelTitle(label, sub, exit = 'close') {
  return h(
    'header',
    { class: 'sheet-head' },
    el('sheet-title', txt('h2', label), sub && txt('p', sub)),
    glyph(exit, 'close', '关闭')
  );
}
export function listPanel(label, nodes) {
  return h('section', { class: 'av-section' }, txt('h3', label), nodes);
}
export function chips(choices, active, action) {
  return el(
    'av-row',
    choices.map(([k, l]) => pill(action, k, l, k === active))
  );
}
export function closeControls(arr) {
  return h('footer', { class: 'actions' }, arr);
}
