import { h, icon } from '../core/dom.js';
import { assetUrl } from '../core/asset-url.js';
import { openModal } from '../ui/overlay.js';
import { GAME_MODES, GAME_SCENES, PLAZA_GAMES, gamesForMode } from './plaza-games.js';

function styles() {
  if (document.querySelector('link[data-plaza-games]')) return;
  const link = h('link', { rel: 'stylesheet', href: assetUrl('/styles/game-shelf.css'), data: { plazaGames: '1' } });
  document.head.append(link);
}

const UNO_MODULES = [
  '/app/portal/pages/game-uno-campus.js',
  '/app/portal/pages/game-frame.js',
  '/styles/game-frame.css',
];
let prefetched = false;


/** 进广场时预热牌桌模块，避免点击入口后才开始逐层解析 import。 */
function prefetchUno() {
  if (prefetched || typeof document === 'undefined') return;
  prefetched = true;
  for (const href of UNO_MODULES) {
    const link = document.createElement('link');
    link.rel = href.endsWith('.css') ? 'preload' : 'modulepreload';
    if (href.endsWith('.css')) link.as = 'style';
    link.href = assetUrl(href);
    document.head.append(link);
  }
}

function watchUnoIntent(card) {
  if (typeof window === 'undefined' || typeof card?.addEventListener !== 'function') return;
  for (const event of ['pointerenter', 'focusin', 'touchstart']) {
    card.addEventListener(event, prefetchUno, { once: true, passive: true });
  }
  const network = window.navigator?.connection;
  if (network?.saveData || network?.effectiveType?.endsWith('2g')) return;
  // Warm the game as soon as the plaza goes idle instead of waiting a fixed
  // three seconds: visitors who click immediately must not hit a cold import
  // graph. requestIdleCallback keeps the downloads off the first paint path.
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(prefetchUno, { timeout: 1200 });
  else window.setTimeout(prefetchUno, 0);
}

function image(name, layer) {
  return h('img', {
    class: layer, src: assetUrl('/app/portal/game-covers/' + name + '.webp'), alt: '',
    loading: 'lazy', decoding: 'async', draggable: 'false',
    on: { error: event => { event.currentTarget.hidden = true; } },
  });
}

function cover(game) {
  const [background, foreground] = GAME_SCENES[game.id];
  return h('div', { class: 'game-print', data: { game: game.id }, 'aria-hidden': 'true' },
    image(background, 'game-print__landscape'),
    h('div', { class: 'game-print__scene' },
      game.id === 'uno' && h('div', { class: 'game-print__fan' }, ...['5', '8', '+2'].map(text => h('i', { text }))),
      game.id === 'avalon' && image('shield', 'game-print__back'),
      h('div', { class: 'game-print__focus' }, image(foreground, 'game-print__piece'))));
}

function label(first, last) {
  return h('span', null, first, h('span', { class: 'game-ticket__long', text: last }));
}

function playLink(game, dialog = false) {
  return h('a', {
    class: dialog ? 'game-print__play btn btn--primary' : 'game-print__play',
    href: game.href, 'aria-label': '进入游戏，' + game.title,
    data: { slot: 'button' },
  }, label('进入', '游戏'), icon('arrowRight', 'ico'));
}

function rules(game, solo) {
  const play = playLink(game, true);
  const modal = openModal({
    title: game.title + ' · ' + (solo ? '单人练习' : game.seats), width: 500,
    body: h('div', { class: 'game-guide' }, cover(game),
      h('ol', { class: 'game-guide__steps' }, ...game.tips.map(text => h('li', { text }))),
      h('p', { class: 'game-guide__note', text: game.note })),
    footer: [play],
  });
  play.addEventListener('click', () => modal.close());
}

function ticket(game, isSolo) {
  const heading = game.id + '-name';
  return h('article', {
    class: 'game-ticket', id: game.id + '-entry', data: { game: game.id }, 'aria-labelledby': heading,
  }, cover(game),
  h('div', { class: 'game-ticket__body' },
    h('div', { class: 'game-ticket__meta' }, h('span', { text: game.kind }), h('span', null, icon('users', 'ico ico--sm'), h('span', { class: 'game-ticket__seats', text: game.seats }))),
    h('h3', { id: heading, text: game.title }),
    h('p', { text: game.summary }),
    h('div', { class: 'game-ticket__actions' },
      h('button', {
        class: 'game-ticket__rules', type: 'button', 'aria-haspopup': 'dialog',
        'aria-label': game.title + '玩法说明', on: { click: () => rules(game, isSolo()) },
      }, icon('info', 'ico ico--sm'), label('玩法', '说明')),
      playLink(game))));
}

/** Keep the actual shelf and filter selection alive across capability hydration. */
export function buildGameShelf() {
  styles();
  let solo = false;
  const hint = h('span', { text: '无需登录，选一款就能玩' });
  const cards = new Map(PLAZA_GAMES.map(game => [game, ticket(game, () => solo)]));
  const grid = h('div', { class: 'game-shelf__grid', id: 'campus-games' }, ...cards.values());
  const count = h('span', { class: 'sr-only', role: 'status', text: '共 ' + cards.size + ' 款游戏' });
  const filters = GAME_MODES.map(([mode, name]) => h('button', {
    type: 'button', text: name, 'aria-pressed': String(mode === 'all'), 'aria-controls': grid.id,
    on: { click: () => select(mode) },
  }));
  function select(mode) {
    const games = gamesForMode(mode);
    solo = mode === 'solo';
    hint.textContent = solo ? '一个人也能和电脑玩' : '无需登录，选一款就能玩';
    for (const game of games) cards.get(game).querySelector('.game-ticket__seats').textContent = solo ? '1 人' : game.seats;
    filters.forEach((button, index) => button.setAttribute('aria-pressed', String(GAME_MODES[index][0] === mode)));
    grid.replaceChildren(...games.map(game => cards.get(game)));
    count.textContent = '共 ' + games.length + ' 款游戏';
  }
  watchUnoIntent(cards.get(PLAZA_GAMES.find(game => game.id === 'uno')));
  return h('section', { class: 'game-shelf game-shelf--native', id: 'games', 'aria-labelledby': 'game-heading' },
    h('div', { class: 'folio-heading game-shelf__heading' },
      h('div', { class: 'game-shelf__title' }, h('h2', { id: 'game-heading', text: '校园桌游' }),
        hint),
      h('div', { class: 'game-shelf__filters', role: 'group', 'aria-label': '按游玩方式筛选' }, ...filters)),
    count, grid);
}
