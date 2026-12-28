import test from 'node:test';
import assert from 'node:assert/strict';
import * as native from '../../../public/app/games/uno/engine.js';
import * as nativeAi from '../../../public/app/games/uno/ai.js';
import * as nativeSort from '../../../public/app/games/uno/hand-sort.js';
import * as practice from '../../../web/app/(portal)/games/uno/_uno/engine.ts';

test('Next practice uses the native UNO rules, AI and hand sorting by identity', async () => {
  const practiceAi = await import('../../../web/app/(portal)/games/uno/_uno/ai.ts');
  const practiceSort = await import('../../../web/app/(portal)/games/uno/_uno/hand-sort.ts');
  for (const [source, forward] of [[native, practice], [nativeAi, practiceAi], [nativeSort, practiceSort]]) {
    assert.deepEqual(Object.keys(forward), Object.keys(source));
    for (const [name, value] of Object.entries(source)) assert.equal(forward[name], value, name);
  }
});

test('a red card drawn for missing UNO cannot change whether a +4 was legal', () => {
  // Both deals show red and draw red after the play. Only the second originally held red.
  for (const [seed, hadRed] of [[80, false], [362, true]]) {
    const game = practice.createGame({ seed, cardsPerPlayer: 2 });
    const hand = game.players[0].hand;
    assert.equal(game.currentColor, 'r');
    assert.equal(hand.some(card => card.color === 'r'), hadRed);
    const wild4 = hand.find(card => card.kind === 'wild4');
    const played = practice.chooseColor(practice.playCard(game, 0, wild4.id), 'g');
    assert.equal(played.players[0].hand.length, 3);
    assert.ok(played.players[0].hand.slice(1).some(card => card.color === 'r'));
    const result = practice.challengeCard(played, 1);
    assert.deepEqual(result.players.map(player => player.hand.length), hadRed ? [7, 2, 2, 2] : [3, 8, 2, 2]);
    assert.equal(result.turn, hadRed ? 1 : 2);
    assert.equal(result.currentColor, 'g');
    assert.equal(result.pendingChallenge, null);
    assert.match(result.log.at(-1), hadRed ? /出牌时有红色牌/ : /没有红色牌/);
  }
});

test('Next practice keeps the platform defaults and announces the actual next round', () => {
  const game = practice.createGame({ seed: 14 });
  assert.deepEqual(game, native.createGame({ seed: 14 }));
  const next = practice.nextRound(game, 234);
  assert.equal(next.round, 2);
  assert.match(next.log[0], /^第 2 局开始/);
  assert.equal(next.players[3].name, '格格');
  assert.equal(Object.hasOwn(next, 'profile'), false);
});
