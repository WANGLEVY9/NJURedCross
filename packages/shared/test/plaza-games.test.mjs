import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as shared from '../src/plaza-games.js';
import * as native from '../../../public/app/portal/plaza-games.js';

test('the portal, command palette and native games share one set of real destinations and capabilities', () => {
  for (const key of ['PLAZA_GAMES', 'GAME_MODES', 'GAME_SCENES', 'gamesForMode']) {
    assert.equal(shared[key], native[key]);
  }
  assert.deepEqual(shared.PLAZA_GAMES.map(game => game.href),
    ['/games/uno-campus', '/games/boai', '/games/mahjong', '/games/avalon']);
  for (const [mode, games] of [
    ['all', ['uno','boai','mahjong','avalon']], ['solo', ['uno','mahjong','avalon']],
    ['table', ['boai','avalon']], ['online', ['uno','boai','mahjong']],
  ]) {
    assert.deepEqual(shared.gamesForMode(mode).map(game => game.id), games);
  }
  for (const game of shared.PLAZA_GAMES) {
    assert.equal(game.tips.length, 3);
    assert.equal(shared.GAME_SCENES[game.id].length, 2);
  }
});

test('all nine plaza illustrations are local WebP files under the joint 256 KiB budget', async () => {
  const names = new Set([...Object.values(native.GAME_SCENES).flat(), 'shield']);
  assert.equal(names.size, 9);
  let bytes = 0;
  for (const name of names) {
    assert.match(name, /^[a-z]+$/);
    const file = await readFile(new URL('../../../public/assets/plaza-games/' + name + '.webp', import.meta.url));
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    bytes += file.length;
  }
  assert.ok(bytes <= 256 * 1024, String(bytes));
});
