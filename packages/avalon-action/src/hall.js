import { h, el, span, icon, control, asset } from './ui.js';
import { utilities } from './foyer.js';

// Use the complete university society seal. The filter inks the red and navy
// of the original file together, leaving all lettering and counters open.
function mark() {
  const svg = h('svg', {
    class: 'hall-mark',
    viewBox: '0 0 1280 1280',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const part = (tag, attrs = {}) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const ink = part('filter', {
    id: 'hall-society-ink',
    'color-interpolation-filters': 'sRGB',
    x: 0,
    y: 0,
    width: '100%',
    height: '100%',
  });
  ink.append(
    part('feColorMatrix', {
      type: 'matrix',
      values: '0 0 0 0 0.918  0 0 0 0 0.775  0 0 0 0 0.499  0 -1.28 0 1.18 0',
    })
  );
  const defs = part('defs');
  defs.append(ink);
  svg.append(defs);
  svg.append(
    part('image', {
      width: 1280,
      height: 1280,
      preserveAspectRatio: 'xMidYMid meet',
      href: asset('njurc.jpg'),
      filter: 'url(#hall-society-ink)',
    })
  );
  return svg;
}
// Single-colour page symbols, drawn for this menu at small sizes.
function symbol(name) {
  const paths = {
    shared:
      'M12 8.2a4 4 0 1 1 8 0 4 4 0 1 1-8 0zm-1 7.2h10m-7.4.4c-.2 4-1 6.3-3.7 8.7h12.2c-2.7-2.4-3.5-4.7-3.7-8.7M8 28h16M8.5 10.5a3.1 3.1 0 1 0-.1 5.4M6 17.9C6 20 5 22 3 23h3.4m17-12.5a3.1 3.1 0 1 1 .1 5.4M26 17.9c0 2.1 1 4.1 3 5.1h-3.4',
    solo: 'M8 27.5h16m-15-2.9c.1-4.1 4.7-6.6 4.7-12l-5.2 3.5-3-2 3-5.9 4.2-3.7 2.1-2.3.5 3.2C23.2 6.6 25.5 14 22 21.6l1.5 3Zm1.9-3.1H22M11 9h.45M17 8.8c1.5 1 3 3.1 3 6.3',
    online:
      'M28.3 16a12.3 12.3 0 1 1-24.6 0 12.3 12.3 0 0 1 24.6 0ZM16 3.7C8.2 9 8.2 23 16 28.3 23.8 23 23.8 9 16 3.7ZM4.5 12.3h23M4.5 19.7h23',
    book: 'M16 8.5C12 6 7.5 5.8 3.5 6.4v18.1c4.6-.6 8.6-.2 12.5 2.1 3.9-2.3 7.9-2.7 12.5-2.1V6.4C24.5 5.8 20 6 16 8.5Zm0 0v18M7 11c1.9 0 3.4.3 5.5 1m-5.5 3c1.9 0 3.4.3 5.5 1M23 6.42v8.1l-1.7-1.6-1.8 2.3V7.02',
    cards:
      'M7.4 23.3 3 21.6 9.7 3.4l7.5 2.7M10.9 8.7l15.2-1.6 2.1 20.2L13 28.9ZM19 13l3.8 4.7-2.7 5.1-3.9-4.4z',
    scan: 'M16 3.5 23 7v8.1l-7 3.5-7-3.5V7ZM9 7l7 3.7L23 7m-7 3.7v7.7M5.7 14.8C3.6 15.8 2 17.3 2 19.2 2 22.4 8.3 25 16 25s14-2.6 14-5.8c0-1.7-1.3-3.4-3.7-4.5M12.4 21.9l3.6 3.1-3.6 3.1',
    next: 'M3.5 16h24m-7.7-7.4 7.7 7.4-7.7 7.4',
    chevron: 'm12 8 8 8-8 8',
  };
  return h(
    'svg',
    {
      class: 'ink ink-' + name,
      viewBox: '0 0 32 32',
      fill: 'none',
      stroke: 'currentColor',
      'aria-hidden': 'true',
      focusable: 'false',
      'stroke-width': 1.68,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    h('path', { d: paths[name] })
  );
}
function item(mode, label) {
  const main = mode === 'shared';
  return control(
    'start:' + mode,
    'hall-key ' + (main ? 'major' : 'minor'),
    {},
    span('key-ink', symbol(mode), span('key-label', label)),
    symbol(main ? 'next' : 'chevron')
  );
}
export function hall(ui) {
  const host = el('hall-id', mark(), span('hall-host', '南京大学红十字会'));
  return el(
    'hall',
    h('header', { class: 'hall-head' }, host, utilities(ui)),
    el(
      'hall-rail',
      el(
        'hall-brand',
        el('hall-kicker', span('stroke'), '关艾守护', span('stroke')),
        h(
          'h1',
          { class: 'hall-title', 'aria-label': '艾瓦隆：行动' },
          span('hall-name', ...'艾瓦隆'.split('').map((x, i) => span('letter l' + i, x))),
          span('hall-deck', span('hall-action', '行动'))
        )
      ),
      h(
        'nav',
        { class: 'hall-menu', 'aria-label': '开始游戏' },
        item('shared', '围桌开局'),
        el('hall-duo', item('solo', '单人练习'), item('online', ui.net ? (ui.net.saved ? '重连房间' : '好友联机') : '联机预览'))
      ),
      el(
        'hall-more',
        control('guide', 'hall-link', {}, symbol('book'), '玩法手册'),
        span('break'),
        control('roles', 'hall-link', {}, symbol('cards'), '角色图鉴')
      )
    ),
    control(
      'exhibit',
      'hall-piece',
      { 'aria-label': '查看红格格骑士棋子，可旋转和缩放' },
      span('inspect-label', symbol('scan'), span('inspect-name', '查看红格格骑士'))
    ),
    !ui.standalone && h('a', { class: 'return-square', href: '/community' }, icon('back'), '返回广场')
  );
}
