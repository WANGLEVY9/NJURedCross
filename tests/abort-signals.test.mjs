import test from 'node:test';
import assert from 'node:assert/strict';
import { requestBlob } from '../public/app/core/api.js';
import { combineSignals, downloadBudget } from '../public/app/core/abort-signals.js';

test('binary transfers stay live while bytes arrive and drop their timer when finished', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const transfer = downloadBudget(controller.signal);
  let stream;
  const response = new Response(new ReadableStream({ start(writer) { stream = writer; } }));
  const received = transfer.read(response);
  for (const value of [1, 2, 3, 4]) {
    t.mock.timers.tick(25_000);
    stream.enqueue(Uint8Array.of(value));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(transfer.signal.aborted, false);
  }
  stream.close();
  const blob = await received;
  transfer.dispose();
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [1, 2, 3, 4]);
  controller.abort();
  t.mock.timers.tick(61_000);
  assert.equal(transfer.signal.aborted, false);
});

test('native download timeouts never retry a POST and the next manual attempt can succeed', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let count = 0;
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
    if (++count === 1) {
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    }
    return new Response('synthetic');
  });
  const download = () => requestBlob('/api/synthetic-export', { method: 'POST', body: {} });
  const first = assert.rejects(download(), { code: 'download_timeout', status: 408 });
  t.mock.timers.tick(60_000);
  await first;
  assert.equal(count, 1);
  assert.equal(await (await download()).blob.text(), 'synthetic');
});

test('combineSignals propagates the first abort reason', () => {
  const first = new AbortController();
  const second = new AbortController();
  const combined = combineSignals([first.signal, second.signal]);
  assert.equal(combined.aborted, false);
  const reason = new Error('caller cancelled');
  second.abort(reason);
  assert.equal(combined.aborted, true);
  assert.equal(combined.reason, reason);
});

test('combineSignals works when AbortSignal.any is unavailable', () => {
  const original = AbortSignal.any;
  try {
    delete AbortSignal.any;
    const caller = new AbortController();
    const deadline = new AbortController();
    const combined = combineSignals([caller.signal, deadline.signal]);
    const reason = new DOMException('deadline', 'TimeoutError');
    deadline.abort(reason);
    assert.equal(combined.aborted, true);
    assert.equal(combined.reason, reason);
    const already = new AbortController();
    already.abort('early');
    assert.equal(combineSignals([already.signal, new AbortController().signal]).aborted, true);
  } finally {
    AbortSignal.any = original;
  }
});

test('combineSignals returns a single signal unchanged', () => {
  const controller = new AbortController();
  assert.equal(combineSignals([controller.signal]), controller.signal);
});
