import { assetUrl } from '../core/asset-url.js';
import { GAME_SCENES, PLAZA_GAMES } from './plaza-games.js';

// Only the shelf's fixed metadata goes into the HTML, never invitation URLs.
export function gameAt(path) {
  const route = path.replace(/\/+$/, '').toLowerCase();
  return PLAZA_GAMES.find(game => game.href === route);
}

export function gameLoadingContent(game, boot = false, asset = assetUrl) {
  const [scene, piece] = GAME_SCENES[game.id];
  const art = name => asset('/assets/page-art/game-' + name + '.webp');
  const face = game.id === 'climate'
    ? `<span class="game-loading__portrait"><img src="${asset('/assets/climate/portraits/observer.webp')}" width="416" height="640" alt=""></span>`
    : `<img src="${art(scene)}" width="120" height="164" alt="">
        <span class="game-loading__piece"><img src="${art(piece)}" alt=""></span>`;
  return `<a class="game-loading__back" data-native="true" href="/community#games">返回校园桌游</a>
    <div class="game-loading__center">
      <div class="game-loading__series">校园桌游</div>
      <div class="game-loading__cards" aria-hidden="true">
        ${face}
      </div>
      <h1 class="game-loading__title"${boot ? ' id="boot-title"' : ''}>${game.title}</h1>
      <div class="game-loading__status" role="status"${boot ? ' id="boot-status"' : ''}>正在准备游戏</div>
      ${boot ? '<div id="boot-note"></div><button id="boot-retry" type="button" hidden>重新加载</button>' : ''}
    </div>`;
}
