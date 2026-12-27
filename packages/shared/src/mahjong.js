// Forward the native engine by identity. No browser globals or transport in this entry.
export {
  MODES, FAN_TUODAO, FAN_XUECAN, PLAYER_COUNT, createGame, project, actorSeat,
  applyAction, aiAction, canSelfDraw, gangChoices, claimChoices, claimOptions, tingTiles,
} from '../../../public/app/games/mahjong/engine.js';
export { tileLabel, tileSuit } from '../../../public/app/games/mahjong/data.js';
export { createRiver, recordRiver } from '../../../public/app/games/mahjong/river.js';
