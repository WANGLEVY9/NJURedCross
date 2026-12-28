import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, applyAction, canWin, tingTiles, project, actorSeat,
  MODES, TILES_ALL, TILES_NUMBER,
} from '../public/app/games/mahjong/engine.js';

function run(state, action) {
  const result = applyAction(state, action);
  assert.equal(result.error, null, `动作失败: ${result.error}`);
  return result.state;
}

test('牌张全集：推倒胡 136 张、血战 108 张', () => {
  assert.equal(TILES_ALL.length, 136);
  assert.equal(TILES_NUMBER.length, 108);
  assert.equal(TILES_ALL.filter((t) => /^[ESWZNBF]$/.test(t)).length, 28);
  assert.equal(TILES_NUMBER.some((t) => !/^[1-9][mps]$/.test(t)), false);
});

test('推倒胡开局：庄家 14 张、其余 13 张、牌墙 83 张', () => {
  const s = createGame({ mode: 'tuodao', playerCount: 4, seed: 11 });
  assert.equal(s.mode, 'tuodao');
  assert.equal(s.players[0].hand.length, 14);
  assert.equal(s.players[1].hand.length, 13);
  assert.equal(s.wall.length, 136 - 13 * 4 - 1);
  assert.equal(s.pending, null);
  assert.equal(s.drew, true);
});

test('血战开局：先定缺，定缺完成后庄家摸牌', () => {
  let s = createGame({ mode: 'xuecan', playerCount: 4, seed: 12 });
  assert.equal(s.pending.kind, 'missing');
  assert.equal(s.players[0].hand.length, 13);
  assert.equal(s.wall.length, 108 - 13 * 4);
  const suits = ['m', 'm', 'p', 's'];
  for (const suit of suits) s = run(s, { type: 'missing', suit });
  assert.equal(s.pending, null);
  assert.deepEqual(s.players.map((p) => p.missing), suits);
  assert.equal(s.players[0].hand.length, 14);
});

test('血战定缺未净不能和牌', () => {
  let s = createGame({ mode: 'xuecan', playerCount: 4, seed: 13 });
  const suits = ['m', 'p', 's', 'm'];
  for (const suit of suits) s = run(s, { type: 'missing', suit });
  s.players[0].missing = 'm';
  s.players[0].hand = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '2p', '3p', '4p', '5p'];
  assert.equal(canWin(s, 0), false, '手里还有万牌（缺门未净）不能和');
  s.players[0].hand = ['1p', '1p', '2p', '2p', '3p', '3p', '4p', '4p', '5p', '5p', '6p', '6p', '7p', '7p'];
  assert.equal(canWin(s, 0), true, '七对且缺门已净可以和');
});

test('标准胡牌判定：4 面子 + 1 将', () => {
  const s = createGame({ mode: 'tuodao', playerCount: 4, seed: 14 });
  s.players[0].hand = ['1m', '2m', '3m', '4m', '5m', '6m', '7p', '8p', '9p', '1s', '2s', '3s', 'E', 'E'];
  assert.equal(canWin(s, 0), true);
  s.players[0].hand = ['1m', '2m', '3m', '4m', '5m', '6m', '7p', '8p', '9p', '1s', '2s', '4s', 'E', 'E'];
  assert.equal(canWin(s, 0), false);
});

test('七小对判定', () => {
  const s = createGame({ mode: 'tuodao', playerCount: 4, seed: 15 });
  s.players[0].hand = ['1m', '1m', '2p', '2p', '3s', '3s', 'E', 'E', 'S', 'S', 'Z', 'Z', 'F', 'F'];
  assert.equal(canWin(s, 0), true);
});

test('碰碰胡判定（四个刻子 + 将）', () => {
  const s = createGame({ mode: 'tuodao', playerCount: 4, seed: 16 });
  s.players[0].hand = ['1m', '1m', '1m', '5p', '5p', '5p', '9s', '9s', '9s', 'E', 'E', 'E', 'Z', 'Z'];
  assert.equal(canWin(s, 0), true);
});

test('推倒胡可以吃牌，血战不能吃', () => {
  assert.equal(MODES.tuodao.canChi, true);
  assert.equal(MODES.xuecan.canChi, false);
  let t = createGame({ mode: 'tuodao', seed: 17 });
  t.pending = { kind: 'claim', actor: 1, tile: '3m', by: 0, order: [1], index: 0 };
  t.players[1].hand = ['1m', '2m', '4s', '5s', '6s', '7p', '8p', '9p', '1s', '2s', '3s', 'E', 'S', 'W'];
  t.turn = 1; t.drew = false;
  const r = run(t, { type: 'claim', choice: 'chi' });
  assert.equal(r.players[1].melds.length, 1);
  assert.equal(r.players[1].melds[0].type, 'chi');

  let x = createGame({ mode: 'xuecan', seed: 18 });
  x.pending = { kind: 'claim', actor: 1, tile: '3m', by: 0, order: [1], index: 0 };
  const bad = applyAction(x, { type: 'claim', choice: 'chi' });
  assert.match(bad.error, /不能吃/);
});

test('响应优先级：胡 > 碰/杠 > 吃，且先问胡', () => {
  let s = createGame({ mode: 'tuodao', seed: 19 });
  // 手动构造：下家(1)能碰 3m，对家(2)听 3m 可胡。
  // 出牌者(0)手里放一张 3m 用于打出。
  s.players[0].hand = ['3m', '4m', '5m', '6p', '7p', '8p', '1s', '2s', '3s', 'E', 'S', 'W', 'N', 'Z'];
  s.players[1].hand = ['3m', '3m', '5s', '6s', '7s', '1p', '2p', '4p', 'E', 'S', 'W', 'N', 'Z', 'F'];
  s.players[2].hand = ['1m', '2m', '4m', '5m', '6m', '7p', '8p', '9p', '1s', '2s', '3s', 'E', 'E'];
  s.turn = 0; s.drew = true;
  s = run(s, { type: 'discard', tile: '3m' });
  assert.equal(s.pending.kind, 'claim');
  assert.equal(s.pending.actor, 2, '能胡的对家优先于能碰的下家');
});

test('点炮和牌结算：推倒胡一炮结束', () => {
  let s = createGame({ mode: 'tuodao', seed: 20 });
  s.players[0].hand = ['3m', '4m', '5m', '6p', '7p', '8p', '1s', '2s', '3s', 'E', 'S', 'W', 'N', 'Z'];
  s.players[2].hand = ['1m', '2m', '4m', '5m', '6m', '7p', '8p', '9p', '1s', '2s', '3s', 'E', 'E'];
  s.turn = 0; s.drew = true;
  s = run(s, { type: 'discard', tile: '3m' });
  s = run(s, { type: 'claim', choice: 'hu' });
  assert.equal(s.phase, 'over');
  assert.equal(s.result.type, 'win');
  assert.equal(s.result.seat, 2);
  assert.equal(s.result.selfDraw, false);
  assert.equal(s.players[2].won, true);
  assert.ok(s.result.fan >= 1);
});

test('血战到底：一家和牌后牌局继续，直到只剩一家', () => {
  let s = createGame({ mode: 'xuecan', seed: 21 });
  const suits = ['m', 'p', 's', 'm'];
  for (const suit of suits) s = run(s, { type: 'missing', suit });
  // 玩家0 缺 m，手里有 m 牌必须先打缺门；打出 2m。
  // 对家(2)缺 s、手牌无 s，听 2m：123m + 456m + 789p + 123p + EE 将。
  s.players[2].missing = 's';
  s.players[2].hand = ['1m', '3m', '4m', '5m', '6m', '7p', '8p', '9p', '1p', '2p', '3p', 'E', 'E'];
  // 下家(1)手里不放 2m，也不会碰/胡 2m，确保胡家(2)排最前。
  s.players[1].hand = ['1p', '3p', '5p', '7p', '9p', '1s', '3s', '5s', '7s', '9s', 'E', 'S', 'W'];
  s.turn = 0; s.drew = true;
  s.players[0].hand = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '2s', '3s', '4s', '5s', '5s'];
  s = run(s, { type: 'discard', tile: '2m' });
  s = run(s, { type: 'claim', choice: 'hu' });
  assert.equal(s.players[2].won, true);
  assert.equal(s.phase, 'playing', '血战到底不应立即结束');
  assert.equal(s.result.type, 'win');
});

test('刮风下雨：血战明杠点杠者付 1 番', () => {
  let s = createGame({ mode: 'xuecan', seed: 22 });
  const suits = ['m', 'p', 's', 'm'];
  for (const suit of suits) s = run(s, { type: 'missing', suit });
  s.pending = { kind: 'claim', actor: 1, tile: '5s', by: 0, order: [1], index: 0 };
  s.players[1].hand = ['5s', '5s', '5s', '1p', '2p', '3p', '4p', '6p', '7p', '8p', '9p', '1s', '2s', '3s'];
  const before = s.players.map((p) => p.score);
  s = run(s, { type: 'claim', choice: 'gang' });
  assert.equal(s.players[1].melds[0].type, 'gang');
  assert.equal(s.players[0].score, before[0] - 1);
  assert.equal(s.players[1].score, before[1] + 1);
});

test('project 隐藏他人手牌、牌墙和最后摸牌', () => {
  const s = createGame({ mode: 'tuodao', seed: 23 });
  const view = project(s, 0);
  assert.equal(view.wall.length, 0);
  assert.equal(view.wallCount, s.wall.length);
  assert.equal(view.players[0].hand.length, s.players[0].hand.length);
  assert.equal(view.players[1].hand.length, 0);
  assert.equal(view.players[1].handCount, s.players[1].hand.length);
  assert.equal(view.players[1].missing, null);
});

test('摸牌守卫：已摸牌时不能重复摸', () => {
  const s = createGame({ mode: 'tuodao', seed: 24 });
  assert.equal(s.drew, true);
  const bad = applyAction(s, { type: 'draw', seat: 0 });
  assert.match(bad.error, /摸过牌/);
});

test('听牌提示', () => {
  const s = createGame({ mode: 'tuodao', seed: 25 });
  s.players[0].hand = ['1m', '2m', '3m', '4m', '5m', '6m', '7p', '8p', '9p', '1s', '2s', '3s', 'E', 'E'];
  s.players[0].hand = ['1m', '2m', '3m', '4m', '5m', '6m', '7p', '8p', '9p', '1s', '2s', 'E', 'E', 'E'];
  const ting = tingTiles(s, 0);
  assert.ok(Array.isArray(ting));
});

test('actorSeat 在定缺阶段指向当前定缺者', () => {
  const s = createGame({ mode: 'xuecan', seed: 26 });
  assert.equal(actorSeat(s), 0);
  const s2 = run(s, { type: 'missing', suit: 'm' });
  assert.equal(actorSeat(s2), 1);
});
