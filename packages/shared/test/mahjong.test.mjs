import test from 'node:test';
import assert from 'node:assert/strict';
import * as shared from '@njuredcross/shared/mahjong';
import * as engine from '../../../public/app/games/mahjong/engine.js';
import * as river from '../../../public/app/games/mahjong/river.js';
import * as data from '../../../public/app/games/mahjong/data.js';
import { practice } from '../../../web/app/(portal)/games/mahjong/_mahjong/practice.ts';

test('麻将共享入口原样转发引擎、牌面和牌河，网页与原生使用同一份规则', () => {
  const native = { ...engine, ...data, ...river };
  for (const [key, value] of Object.entries(shared)) assert.equal(value, native[key], key);
  for (const key of ['canSelfDraw', 'gangChoices', 'claimChoices', 'claimOptions', 'applyAction', 'aiAction']) {
    assert.equal(shared[key], engine[key]);
  }
});

for (const mode of ['tuodao', 'xuecan']) {
  test(mode + ' 的网页操作与原生规则结果相同，重放旧操作不重复结算', () => {
    const initial = { start: mode, seed: 73, name: '合成玩家' };
    let local = practice(null, initial);
    const native = shared.createGame({ mode, seed: initial.seed, names: [initial.name] });
    const tiles = shared.createRiver();
    for (let i = 0; i < 500 && native.phase === 'playing'; i++) {
      const player = native.players[0];
      const move = shared.aiAction(native) ?? (native.pending?.kind === 'missing'
        ? { type: 'missing', suit: 'p' }
        : native.pending ? { type: 'claim', choice: 'pass' }
        : shared.canSelfDraw(native, 0) ? { type: 'hu', seat: 0 }
        : { type: 'discard', seat: 0, tile: player.hand.find(t => shared.tileSuit(t) === player.missing) ?? player.hand[0] });
      const transition = { previous: local.state, move };
      const before = structuredClone(local);
      const next = practice(local, transition);
      assert.deepEqual(local, before);
      assert.equal(shared.applyAction(native, move).error, null);
      shared.recordRiver(tiles, move, native);
      assert.deepEqual(next.state, native);
      assert.deepEqual(next.river, tiles);
      assert.equal(practice(next, transition), next);
      local = next;
    }
    assert.equal(local.state.phase, 'over');
    assert.equal(local.state.players.reduce((sum, player) => sum + player.score, 0), 0);
    assert.equal(practice(local, { end: true }), null);
  });
}
