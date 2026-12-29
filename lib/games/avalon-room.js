import { randomInt } from 'node:crypto';
import { createGame, applyAction, project, configFor } from '../../public/app/games/avalon/engine.js';
import { check, createRemoteTable } from './remote-table.js';

export const avalonTable = {
  configure({ count, variant }) {
    check(Number.isInteger(count) && count >= 5 && count <= 10, '请选择 5 至 10 位玩家。', 400);
    return { count, variant: configFor(count, variant).variant };
  },
  start(room) {
    room.game = createGame({
      playerCount: room.settings.count, variant: room.settings.variant,
      names: room.seats.map(member => member.name), randomInt,
    });
    room.seen = new Set();
  },
  view(room, seat) {
    const state = project(room.game, seat);
    if (state.phase === 'night') {
      state.acknowledged = room.seen.has(seat);
      state.readCount = room.seen.size;
    }
    return state;
  },
  act(room, seat, action) {
    if (action.type === 'acknowledge') {
      check(room.game.phase === 'night' && !room.seen.has(seat), '本座位已经确认过身份。');
      room.seen.add(seat);
      if (room.seen.size < room.game.playerCount) return false;
      // Each player has already received their own night clues in the private view.
      while (room.game.phase === 'night') room.game = applyAction(room.game, { type: 'advanceNight' }).state;
      return true;
    }
    const { type, team, approve, success, target } = action;
    check(['proposeTeam', 'teamVote', 'missionVote', 'assassinate'].includes(type), '不支持该操作。', 400);
    const before = room.game.phase;
    const result = applyAction(room.game, { type, seat, team, approve, success, target });
    check(!result.error, result.error);
    room.game = result.state;
    return before !== result.state.phase;
  },
};

export const handleAvalonTable = createRemoteTable(avalonTable);
