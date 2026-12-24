import test from 'node:test';
import assert from 'node:assert/strict';
import { mountClimate } from '@njuredcross/shared/climate';
import { mountClimate as nativeMount } from '../../../public/app/games/climate/studio.js';

test('气候哨兵的网页入口直接复用原生主持流程', () => {
  assert.equal(mountClimate, nativeMount);
});
