import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { summarizeNeeds } from '../scripts/ci-quality-report.mjs';

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const needs = workflow.match(/^ {2}quality:\r?\n(?: {4}.*\r?\n)*? {4}needs: \[([^\]]+)\]/m);
assert.ok(needs, 'expected a quality.needs list in ci.yml');
const required = needs[1].split(',').map(name => name.trim());
const green = Object.fromEntries(required.map(name => [name, { result: 'success' }]));
const script = fileURLToPath(new URL('../scripts/ci-quality-report.mjs', import.meta.url));
const gate = results => spawnSync(process.execPath, [script, 'quality', JSON.stringify(results)], {
  encoding: 'utf8', windowsHide: true, env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
});

test('every job listed in quality.needs must explicitly succeed', () => {
  assert.deepEqual(summarizeNeeds({}).cancelled.sort(), [...required].sort());
  for (const name of required) {
    const missing = { ...green };
    delete missing[name];
    assert.deepEqual(summarizeNeeds(missing), { failed: [], cancelled: [name] });
    for (const result of ['skipped', 'cancelled', 'pending', 'neutral', null, undefined]) {
      assert.deepEqual(summarizeNeeds({ ...green, [name]: { result } }), { failed: [], cancelled: [name] });
    }
    assert.deepEqual(summarizeNeeds({ ...green, [name]: { result: 'failure' } }), { failed: [name], cancelled: [] });
  }
});

test('quality CLI accepts all required successes regardless of optional jobs', () => {
  const result = gate({ ...green, visual: { result: 'failure' }, 'production-smoke': { result: 'cancelled' } });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /全部质量阶段通过/);
});

test('quality CLI blocks incomplete evidence and explains why without exposing job outputs', () => {
  for (const [job, reason] of [
    [undefined, '缺失'], [{ result: 'skipped' }, '跳过'], [{ result: 'cancelled' }, '取消'],
    [{ result: 'invalid', outputs: { diagnostic: 'private-value' } }, '无效'],
  ]) {
    const result = gate({ ...green, browser: job });
    assert.equal(result.status, 1);
    assert.match(result.stdout, new RegExp('browser.*' + reason));
    assert.doesNotMatch(result.stdout, /全部质量阶段通过|private-value/);
  }
});
