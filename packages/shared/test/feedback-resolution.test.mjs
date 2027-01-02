import assert from 'node:assert/strict';
import test from 'node:test';
import * as native from '../../../public/app/console/feedback-resolution.js';
import { feedbackItems, feedbackMailLabel, resolutionOf } from '../src/feedback-resolution.js';

test('both consoles use only a successful delivery receipt as confirmation', () => {
  assert.equal(feedbackItems, native.feedbackItems);
  assert.equal(feedbackMailLabel, native.feedbackMailLabel);
  assert.equal(resolutionOf, native.resolutionOf);
  assert.match(feedbackMailLabel('已发送'), /已发送/);
  assert.match(feedbackMailLabel('发送失败'), /未送达/);
  assert.match(feedbackMailLabel('待发送'), /待发送/);
  for (const state of [undefined, '', '未知']) assert.match(feedbackMailLabel(state), /待核实/);
});

test('late list responses cannot reverse newer writes and a later read wins', () => {
  const row = { id: 'f1', resolved: true, status: '已解决', solution: '旧方案', version: 'old' };
  const patch = resolutionOf({ item: { resolved: false, status: '待解决', version: 'new' } });
  const edits = new Map([['f1', { revision: 1, patch }]]);
  const [shown] = feedbackItems({ items: [row], since: 0 }, edits);
  assert.equal(shown.resolved, false);
  assert.equal(shown.solution, '');
  assert.equal(shown.version, 'new');
  assert.equal(row.resolved, true);
  assert.deepEqual(feedbackItems({ items: [], since: 0 }, edits), []);
  assert.equal(feedbackItems({ items: [row], since: 1 }, edits)[0], row);
});
