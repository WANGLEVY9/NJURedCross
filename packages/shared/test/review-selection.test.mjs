import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewSelection } from '../src/warmth-console.js';
import * as native from '../../../public/app/shared/warmth-console.js';

test('only matching pending rows are eligible for both review consoles, across pages', () => {
  assert.equal(reviewSelection, native.reviewSelection);
  const rows = Array.from({ length: 31 }, (_, i) => ({ id: String(i), status: i ? '待审核' : '已通过' }));
  const checked = new Set(['other', '0', '1', '30']);
  const all = reviewSelection(rows, checked);
  assert.equal(all.eligible.length, 30);
  assert.deepEqual([...all.selected], ['1', '30']);
  assert.deepEqual([...reviewSelection(rows.slice(20), checked).selected], ['30']);
  assert.equal(reviewSelection([], checked).selected.size, 0);
  assert.equal(checked.size, 4);
});
