import assert from 'node:assert/strict';
import test from 'node:test';
import * as shared from '../../shared/src/uno.js';
import * as native from '../../../public/app/games/uno/engine.js';
import * as ai from '../../../public/app/games/uno/ai.js';
import * as sort from '../../../public/app/games/uno/hand-sort.js';
import { startSolo } from '../public/app/games/uno/practice.js';

test('校园牌桌和平台共用同一组函数，不复制引擎、电脑决策与排序', () => {
  for (const module of [native, ai, sort]) {
    for (const [name, value] of Object.entries(module)) assert.equal(shared[name], value, name);
  }
  const practice = startSolo('special').state;
  assert.deepEqual(practice, native.createGame({ seed: 14, profile: 'legacy' }));
});

test('无房规的存档沿用平台默认，校园房规仅在显式选择时延续', () => {
  const original = native.createGame({ seed: 14 });
  assert.equal(original.players[3].name, '格格');
  assert.ok(!Object.hasOwn(original, 'profile'));
  assert.equal(shared.challengeCost({ ...original, pendingDraw: 8 }), 6);
  assert.deepEqual(native.createGame({ seed: 14, profile: 'unrecognized' }), original);
  for (const profile of ['legacy', 'duel']) {
    const game = shared.createGame({ seed: 14, profile });
    const next = native.nextRound(game);
    assert.equal(next.profile, profile);
    assert.equal(next.players[3].name, '红格格');
    assert.equal(shared.challengeCost({ ...next, pendingDraw: 8 }), profile === 'duel' ? 10 : 6);
    assert.deepEqual(game.drawPile, original.drawPile);
    assert.deepEqual(game.discardPile, original.discardPile);
  }
});
