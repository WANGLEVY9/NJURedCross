import { randomInt } from 'node:crypto';
import { check, createRemoteTable } from './remote-table.js';
import { ROLES, SCRIPTS, NIGHT_ORDER } from '../../public/app/games/climate/data.js';
import { publicFrame } from '../../public/app/games/climate/session.js';
import {
  createGame, project, firstNightAction, endFirstNight, nightAction, nightActor, dawn, flipWeather,
  declareEvacuate, setPartner, claimPreach, claimSupport, nominate, ballotCandidates, ballotOpen,
  threshold, setVotes, resolveVote, startRunoff, finishDay, restoreSeat, eliminate,
} from '../../public/app/games/climate/engine.js';

const firstActions = ['friends', 'hoarder', 'disruptor', 'puppeteerFirst', 'evaluator'];
const seatId = (game, seat) => game.players[seat - 1]?.id;
const living = game => game.players.filter(player => !player.left);
const count = room => Object.keys(room.votes || {}).length;

// A direct message belongs only to the coordinator and its addressee. Neither
// its sender nor its text enters the public log, results or the shared chat.
function whisper(room, seat, { to, text }) {
  const player = seat === 0 ? to : seat;
  check(Number.isInteger(player) && player > 0 && room.seats[player] && (!seat || to === 0),
    '只能在协调员与本人之间传递口令。', 403);
  const message = typeof text === 'string' ? Array.from(text.replace(/[\u0000-\u001f<>]/gu, '').trim()).slice(0, 160).join('') : '';
  check(message, '请先输入口令。', 400);
  const inbox = room.privateNotes[player];
  inbox.push({ from: seat, to, text: message, id: ++room.noteId });
  if (inbox.length > 24) inbox.shift();
}

function firstStep(room, game, action) {
  const index = room.first;
  const expected = firstActions[index];
  check(game.phase === 'firstNight' && expected, '当前没有这项首夜口令。');
  if (expected === 'friends') {
    check(action.move === expected, '请先确认互认。');
    game.log.push({ day: 0, phase: 'firstNight', kind: 'info', firstAction: 'friends', text: '灾谣互认已完成。' });
  } else if (action.move === 'skip') {
    const name = ROLES[expected === 'puppeteerFirst' ? 'puppeteer' : expected].name;
    game.log.push({ day: 0, phase: 'firstNight', kind: 'skip', firstSkipped: index, text: '已跳过「' + name + '」。' });
  } else {
    check(action.move === expected, '首夜步骤已变化。');
    const prior = game.log.at(-1);
    const { targetId, targetId2 } = action;
    firstNightAction(game, { type: expected, targetId, targetId2 });
    const entry = game.log.at(-1);
    check(entry !== prior, '请核对首夜目标和角色状态。');
    entry.actorSeat = game.players.find(p => p.role === (expected === 'puppeteerFirst' ? 'puppeteer' : expected))?.seat;
    entry.targetSeats = [targetId, targetId2].map(id => game.players.find(p => p.id === id)?.seat).filter(Boolean);
  }
}

// Use the same rules as the physical table. The coordinator sends a command,
// never a replacement deck, vote list, result, random seed or serialized game.
function coordinate(room, action) {
  const state = structuredClone(room.game);
  const prior = state.log.at(-1);
  const { type, targetId, targetId2, choice, guess, swap } = action;
  check(!room.votes || type === 'resolve' || type === 'cancelVote', '请先结算或撤回本轮表决。');
  switch (type) {
    case 'first':
      firstStep(room, state, action);
      break;
    case 'endFirst':
      check(room.first === firstActions.length, '请先完成首夜流程。');
      endFirstNight(state);
      break;
    case 'night': {
      check(state.phase === 'night', '当前不是夜间。');
      const actorId = nightActor(state, NIGHT_ORDER[state.step]?.key)?.id;
      nightAction(state, { type: action.move, actorId, targetId, targetId2, choice, guess, swap: swap === true });
      break;
    }
    case 'early':
    case 'dawn':
      check(state.phase === 'night', '请先进入夜间。');
      if (type === 'early') {
        for (let i = state.step; i < NIGHT_ORDER.length - 1; i++) nightAction(state, { type: 'ack' });
      }
      check(state.step === NIGHT_ORDER.length - 1, '尚有夜间动作未处理。');
      dawn(state);
      break;
    case 'weather': flipWeather(state); break;
    case 'evacuate': declareEvacuate(state, targetId); break;
    case 'partner': setPartner(state, action.actorId, targetId); break;
    case 'preach': claimPreach(state); break;
    case 'support': claimSupport(state); break;
    case 'nominate':
      check(state.weather.current, '请先翻天气。');
      nominate(state, action.from, targetId);
      break;
    case 'openVote':
      check(ballotOpen(state) && state.weather.current && ballotCandidates(state).length, '当前没有可表决的候选人。');
      room.votes = {};
      return true;
    case 'cancelVote':
      check(room.votes, '当前没有进行中的表决。');
      room.votes = null;
      return true;
    case 'resolve':
      check(room.votes && count(room) > 0 && count(room) === action.received, '选票数量发生变化，请重新核对。');
      check(action.acceptMissing === true || count(room) === living(state).length, '仍有玩家未投票。');
      setVotes(state, Object.fromEntries(living(state).map(p => [p.id, room.votes[p.id] ?? 'abstain'])));
      resolveVote(state);
      // The final tally is public to the coordinator, individual choices are not.
      state.dayState.votes = {};
      break;
    case 'runoff': startRunoff(state); break;
    case 'finish':
      check(state.phase === 'day' && state.weather.current, '请先翻天气。');
      finishDay(state);
      break;
    case 'eliminate': eliminate(state, targetId); break;
    case 'restore': restoreSeat(state, targetId); break;
    default: check(false, '未知协调员操作。', 400);
  }
  check(state.log.at(-1) !== prior, '操作未生效，请核对阶段、目标和次数。');
  if (type === 'first') room.first++;
  if (type === 'resolve') room.votes = null;
  if (type === 'nominate') {
    if (room.lastNomination !== room.revision) room.beforeNominations = room.revision;
    room.lastNomination = room.revision + 1;
  }
  room.game = state;
  return true;
}

export const climateTable = {
  coordinator: true,
  configure({ count, scriptId, useHoarder }) {
    check(Number.isInteger(count) && count >= 5 && count <= 13, '请选择 5 至 13 位玩家，另需 1 位协调员。', 400);
    check(typeof scriptId === 'string' && Object.hasOwn(SCRIPTS, scriptId), '请选择有效的剧本。', 400);
    return { count, scriptId, useHoarder: useHoarder !== false };
  },
  start(room) {
    const { count, scriptId, useHoarder } = room.settings;
    room.game = createGame({ playerCount: count, scriptId, useHoarder,
      names: room.seats.slice(1).map(s => s.seat + ' 号 · ' + s.name), seed: randomInt(1, 4294967296) });
    room.votes = null;
    room.first = 0;
    room.seen = new Set();
    room.privateNotes = room.seats.map(() => []);
    room.noteId = 0;
    room.lastNomination = room.beforeNominations = null;
  },
  view(room, seat) {
    const game = room.game, day = game.phase === 'day';
    const ballot = room.votes ? { received: count(room), total: living(game).length, round: game.dayState.voteRound,
      candidates: ballotCandidates(game), need: threshold(game) } : null;
    if (!seat) return {
      game, first: room.first, seen: [...room.seen], ballot,
      notes: room.privateNotes.flat().sort((a, b) => a.id - b.id),
    };
    const mine = seatId(game, seat);
    const projected = project(game, mine);
    // The intern sees the mask selected by the engine. No host-only flags, deck,
    // random state, hidden eliminations or raw action results are sent to a player.
    const me = projected.players[seat - 1];
    const friends = me.team === 'evil' ? game.players.filter(p => p.team === 'evil').map(p => p.seat) : [];
    return {
      frame: publicFrame(game), phase: game.phase, day: game.day, role: me.role, friends,
      notes: room.privateNotes[seat], seen: room.seen.has(seat),
      evacuated: day ? game.dayState.evacuate ?? null : null,
      players: projected.players.map(({ id, seat, left }) => ({ id, seat, left })),
      nominations: day ? game.dayState.nominations.map(({ from, to }) => ({ from, to })) : [],
      canNominate: day && !!game.weather.current && !room.votes && !me.left && ballotOpen(game) &&
        game.dayState.voteRound === 1 && !game.dayState.nominations.some(n => n.from === mine),
      ballot: ballot && { ...ballot, submitted: Object.hasOwn(room.votes, mine), eligible: !me.left },
    };
  },
  // Two players can confirm independent nominations at the same time. Accept
  // only trailing nominations on this day. Opening or cancelling a vote, any
  // coordinator correction or a phase change invalidates the old confirmation.
  concurrent(room, seat, action, revision) {
    return seat > 0 && action.type === 'nominate' && Number.isInteger(revision) &&
      room.lastNomination === room.revision && revision >= room.beforeNominations && revision < room.revision;
  },
  act(room, seat, action) {
    if (action.type === 'whisper') { whisper(room, seat, action); return false; }
    if (seat === 0) return coordinate(room, action);
    const game = room.game;
    const me = game.players[seat - 1];
    switch (action.type) {
      case 'seen':
        check(!room.seen.has(seat), '已确认收到身份。');
        room.seen.add(seat);
        return false;
      case 'nominate':
        check(!room.votes && game.weather.current && !me.left && ballotOpen(game), '当前不能提名。');
        return coordinate(room, { type: 'nominate', from: me.id, targetId: action.targetId });
      case 'vote':
        check(room.votes && ballotOpen(game) && !me.left, '当前不可以投票。');
        check(!Object.hasOwn(room.votes, me.id), '本座位已经投票。');
        check(action.targetId === 'abstain' || ballotCandidates(game).includes(action.targetId), '请选择有效的候选人。');
        room.votes[me.id] = action.targetId;
        return false;
      default: check(false, '仅协调员可以执行这项操作。', 403);
    }
  },
};

export const handleClimateTable = createRemoteTable(climateTable);
