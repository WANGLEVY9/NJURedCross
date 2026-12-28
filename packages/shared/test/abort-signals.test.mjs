/**
 * The read deadline composes a caller's cancellation with its own budget, and
 * telemetry tells `timeout` from `aborted` by reading the combined signal's
 * reason. A forward that dropped the reason would silently mislabel every
 * timed-out read, so the reason is asserted on both the native-API path and the
 * listener fallback.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as nativeSignals from '../../../public/app/core/abort-signals.js';
import * as signals from '../src/abort-signals.js';

test('abort-signals forwards every native export', () => {
  const expected = Object.keys(nativeSignals).sort();
  assert.deepEqual(Object.keys(signals).sort(), expected);
  for (const name of expected) assert.equal(signals[name], nativeSignals[name], `not the same binding: ${name}`);
});

test('an empty list still yields a usable, unabortable-by-others signal', () => {
  const signal = signals.combineSignals([]);
  assert.equal(signal.aborted, false);
  assert.equal(signals.combineSignals([null, undefined]).aborted, false);
});

test('a single input is passed through by identity', () => {
  const controller = new AbortController();
  assert.equal(signals.combineSignals([controller.signal]), controller.signal);
});

test('the first abort wins and its reason survives', () => {
  const caller = new AbortController();
  const budget = new AbortController();
  const combined = signals.combineSignals([caller.signal, budget.signal]);
  const reason = new DOMException('Read deadline exceeded', 'TimeoutError');
  budget.abort(reason);
  assert.equal(combined.aborted, true);
  assert.equal(combined.reason, reason);
  assert.equal(combined.reason.name, 'TimeoutError');
});

test('an already-aborted input aborts the combination immediately', () => {
  const caller = new AbortController();
  caller.abort(new DOMException('gone', 'AbortError'));
  const combined = signals.combineSignals([caller.signal, new AbortController().signal]);
  assert.equal(combined.aborted, true);
  assert.equal(combined.reason.name, 'AbortError');
});

test('the listener fallback keeps the same reason semantics', () => {
  const any = AbortSignal.any;
  // Force the pre-AbortSignal.any branch; the fallback must not lose the reason.
  AbortSignal.any = undefined;
  try {
    const caller = new AbortController();
    const budget = new AbortController();
    const combined = signals.combineSignals([caller.signal, budget.signal]);
    const reason = new DOMException('Read attempt stalled', 'TimeoutError');
    budget.abort(reason);
    assert.equal(combined.aborted, true);
    assert.equal(combined.reason, reason);

    const settled = new AbortController();
    settled.abort(new DOMException('first', 'AbortError'));
    const late = new AbortController();
    const both = signals.combineSignals([settled.signal, late.signal]);
    late.abort(new DOMException('second', 'TimeoutError'));
    assert.equal(both.reason.message, 'first');
  } finally {
    AbortSignal.any = any;
  }
});