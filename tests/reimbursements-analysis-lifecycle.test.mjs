import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import test from 'node:test';
import { processLocalAnalysis } from '../lib/reimbursements/analysis-processor.js';

function pending(t, send = () => {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const child = new EventEmitter();
  child.send = send;
  child.kill = t.mock.fn();
  const fork = t.mock.method(childProcess, 'fork', () => child);
  syncBuiltinESMExports();
  t.after(() => { fork.mock.restore(); syncBuiltinESMExports(); });
  const result = processLocalAnalysis({ pageNumber: 1 });
  return { child, result, kills: () => child.kill.mock.callCount() };
}

test('a completed page returns immediately and lets the child finish its own cleanup', async t => {
  const { child, result, kills } = pending(t);
  child.emit('message', { ok: true, result: { page: 1 } });
  assert.deepEqual(await result, { page: 1 });
  assert.equal(kills(), 0);
  t.mock.timers.tick(100);
  child.emit('exit', 0);
  t.mock.timers.tick(45000);
  assert.equal(kills(), 0);
});

test('a reported OCR error also allows a clean disconnect and cancels the watchdog on exit', async t => {
  const { child, result, kills } = pending(t);
  child.emit('message', { ok: false, message: 'local analysis failed' });
  await assert.rejects(result, { code: 'reimbursement_analysis_failed', statusCode: 503 });
  child.emit('exit', 0);
  t.mock.timers.tick(46000);
  assert.equal(kills(), 0);
});

test('a stuck child is stopped once, within both the cleanup grace and the original deadline', async t => {
  for (const delay of [0, 44900]) {
    await t.test(String(delay), async t => {
      const { child, result, kills } = pending(t);
      t.mock.timers.tick(delay);
      child.emit('message', { ok: true, result: 1 });
      assert.equal(await result, 1);
      assert.equal(kills(), 0);
      t.mock.timers.tick(Math.min(2000, 45000 - delay));
      assert.equal(kills(), 1);
      t.mock.timers.tick(45000);
      assert.equal(kills(), 1);
    });
  }
});

test('no reply still fails after 45 seconds and stops unfinished work', async t => {
  const { result, kills } = pending(t);
  t.mock.timers.tick(44999);
  assert.equal(kills(), 0);
  t.mock.timers.tick(1);
  await assert.rejects(result, { code: 'reimbursement_analysis_failed', statusCode: 503, message: /45/ });
  assert.equal(kills(), 1);
});

test('an early child exit rejects once without a later kill', async t => {
  const { child, result, kills } = pending(t);
  child.emit('exit', 1);
  await assert.rejects(result, { code: 'reimbursement_analysis_failed', statusCode: 503 });
  t.mock.timers.tick(45000);
  assert.equal(kills(), 0);
});

test('an IPC error stops the child and a late result cannot start another timer', async t => {
  const { child, result, kills } = pending(t);
  child.emit('error', new Error('private parser details'));
  await assert.rejects(result, { code: 'reimbursement_analysis_failed', statusCode: 503, message: /无法启动/ });
  child.emit('message', { ok: true, result: 1 });
  t.mock.timers.tick(46000);
  assert.equal(kills(), 1);
});

test('a synchronous send failure is sanitized and does not leak a waiting child', async t => {
  const { result, kills } = pending(t, () => { throw new Error('private source material'); });
  await assert.rejects(result, { code: 'reimbursement_analysis_failed', statusCode: 503, message: /无法启动/ });
  assert.equal(kills(), 1);
  t.mock.timers.tick(46000);
  assert.equal(kills(), 1);
});
