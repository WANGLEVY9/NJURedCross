import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../public/app/games/mahjong/engine.js';

function play(state, action) {
  assert.equal(game.applyAction(state, action).error, null);
}

function rejectUnchanged(state, action) {
  const before = structuredClone(state);
  assert.ok(game.applyAction(state, action).error);
  assert.deepEqual(state, before);
}

// 从同一副牌分配指定手牌和补牌，余牌保留洗牌次序。避免其他座位响应一万。
function position(mode, dealer, next = [], supplement = []) {
  const s = game.createGame({ mode, seed: 39 });
  if (mode === 'xuecan') {
    for (const seat of [0, 1, 2, 3]) play(s, { type: 'missing', seat, suit: 'm' });
  }
  const pool = [...s.wall, ...s.players.flatMap(p => p.hand)];
  function take(tile) {
    const i = pool.indexOf(tile);
    assert.ok(i >= 0, '每种牌至多四张');
    return pool.splice(i, 1)[0];
  }
  const hands = [dealer.map(take), next.map(take), [], []];
  const front = supplement.map(take);
  for (const [seat, hand] of hands.entries()) {
    while (hand.length < (seat === 0 ? 14 : 13)) hand.push(take(pool.find(t => t !== '1m')));
    s.players[seat].hand = hand;
    s.players[seat].handCount = hand.length;
  }
  s.wall = [...front, ...pool];
  s.lastDrawn = { seat: 0, tile: dealer[0] };
  return s;
}

const complete = '1p 2p 3p 4p 5p 6p 7s 8s 9s 2s 2s'.split(' ');
for (const [choice, label, tiles] of [['peng', '碰', ['1m', '1m']], ['chi', '吃', ['2m', '3m']]]) {
  test(`放弃和牌选择${label}后可出牌，不能把别人的出牌记作自摸`, () => {
    const s = position('tuodao', ['1m'], [...tiles, ...complete]);
    play(s, { type: 'discard', seat: 0, tile: '1m' });
    assert.deepEqual(game.claimChoices(s, 1), ['hu', choice]);
    const direct = structuredClone(s);
    play(direct, { type: 'claim', choice: 'hu' });
    assert.equal(direct.result.selfDraw, false);
    assert.deepEqual(direct.players.map(p => p.score), [-direct.result.fan, direct.result.fan, 0, 0]);

    play(s, { type: 'claim', choice });
    assert.ok(game.canWin(s, 1), '牌型仍然完整');
    assert.equal(s.lastDrawn, null);
    rejectUnchanged(s, { type: 'hu', seat: 1 });
    assert.equal(game.canSelfDraw(game.project(s, 1), 1), false);
    const move = game.aiAction(s);
    assert.equal(move.type, 'discard');
    play(s, move);
  });
}

test('明杠补摸可自摸，需是本席本次摸到的牌，保留杠上开花', () => {
  const s = position('tuodao', ['1m'], ['1m', '1m', '1m', ...complete.slice(0, -1)], ['2s']);
  play(s, { type: 'discard', seat: 0, tile: '1m' });
  play(s, { type: 'claim', choice: 'gang' });
  assert.deepEqual(s.lastDrawn, { seat: 1, tile: '2s' });
  assert.equal(game.canSelfDraw(game.project(s, 1), 1), true);
  assert.equal(game.canSelfDraw(game.project(s, 2), 1), false);
  const wrongSeat = structuredClone(s);
  wrongSeat.lastDrawn.seat = 2;
  rejectUnchanged(wrongSeat, { type: 'hu', seat: 1 });
  const move = game.aiAction(s);
  assert.equal(move.type, 'hu');
  play(s, move);
  assert.equal(s.result.winTile, '2s');
  assert.equal(s.result.selfDraw, true);
  assert.ok(s.result.fans.some(f => f.id === 'gangshang'));
});

for (const [choice, label, count] of [['peng', '碰', 2], ['gang', '明杠', 3]]) {
  test(`定缺万后，一万不触发${label}响应，旧提示也不可执行`, () => {
    const s = position('xuecan', ['1m'], Array(count).fill('1m'));
    const legal = structuredClone(s);
    legal.players[1].missing = 's';
    play(s, { type: 'discard', seat: 0, tile: '1m' });
    assert.equal(s.pending, null);
    assert.equal(s.lastDrawn.seat, 1);

    play(legal, { type: 'discard', seat: 0, tile: '1m' });
    assert.ok(game.claimChoices(legal, 1).includes(choice));
    const stale = structuredClone(legal);
    stale.players[1].missing = 'm';
    assert.deepEqual(game.claimChoices(game.project(stale, 1), 1), []);
    rejectUnchanged(stale, { type: 'claim', choice });
    play(legal, { type: 'claim', choice });
    assert.equal(legal.players[1].melds[0].type, choice);
  });
}

test('开杠候选跳过缺门暗杠和旧副露补杠，仍能开其他花色的杠', () => {
  const s = position('xuecan', [...Array(4).fill('1m'), ...Array(4).fill('2p')]);
  rejectUnchanged(s, { type: 'gang', seat: 0, tile: '1m' });
  assert.deepEqual(game.gangChoices(game.project(s, 0), 0), ['2p']);
  const player = s.players[0];
  player.melds.push({ type: 'peng', tiles: player.hand.splice(0, 3), from: 1 });
  player.handCount = player.hand.length;
  rejectUnchanged(s, { type: 'gang', seat: 0, tile: '1m' });
  assert.deepEqual(game.gangChoices(s, 0), ['2p']);
  const legal = structuredClone(s);
  legal.players[0].missing = 's';
  assert.deepEqual(game.gangChoices(legal, 0), ['2p', '1m']);
  play(legal, { type: 'gang', seat: 0, tile: '1m' });
  assert.equal(legal.players[0].melds[0].type, 'bugang');
  play(s, { type: 'gang', seat: 0, tile: '2p' });
  assert.equal(player.melds[1].type, 'angang');
});

test('同一张牌有三种吃法时，保留玩家指定的顺子，非法组合不能替用户选第一组', () => {
  const s = position('tuodao', ['4m'], '2m 3m 5m 6m 1p 3p 5p 7p 9p 1s 3s 5s 7s'.split(' '));
  play(s, { type:'discard', tile:'4m', seat:0 });
  while (s.pending && s.pending.actor !== 1) play(s, { type:'claim', choice:'pass' });
  const options = game.claimOptions(game.project(s, 1), 1);
  assert.deepEqual(options.map(item => item.sequence), ['234万', '345万', '456万']);
  assert.deepEqual(game.claimOptions(game.project(s, 2), 2), []);
  rejectUnchanged(s, { type:'claim', choice:'chi', combo:'1m,2m' });
  for (const option of options) {
    const copy = structuredClone(s);
    play(copy, { type:'claim', choice:option.choice, combo:option.combo });
    assert.deepEqual(copy.players[1].melds.at(-1).tiles, [...option.combo.split(','), '4m'].sort());
    assert.equal(copy.players[1].handCount, 11);
    assert.equal(copy.turn, 1);
  }
});

test('和牌优先阶段也不能暂存一组手上没有的顺子', () => {
  const s = position('tuodao', ['1m'], ['2m', '3m', ...complete]);
  play(s, { type:'discard', seat:0, tile:'1m' });
  assert.equal(s.pending.stage, 'hu');
  rejectUnchanged(s, { type:'claim', choice:'chi', combo:'3m,4m' });
  play(s, { type:'claim', choice:'chi', combo:'2m,3m' });
  assert.deepEqual(s.players[1].melds[0].tiles, ['1m','2m','3m']);
});

test('同一手有两种暗杠时，指定的牌开杠，另一组仍在手里', () => {
  const s = position('tuodao', '1m 1m 1m 1m 7s 7s 7s 7s'.split(' '));
  assert.deepEqual(game.gangChoices(game.project(s, 0), 0), ['1m', '7s']);
  play(s, { type:'gang', seat:0, tile:'7s' });
  assert.deepEqual(s.players[0].melds[0].tiles, Array(4).fill('7s'));
  assert.equal(s.players[0].hand.filter(t => t === '1m').length, 4);
});
