import assert from 'node:assert/strict';
import test from 'node:test';
import { displayRead, withDisplayReads, invalidateDisplayReads } from '../lib/http/display-reads.js';

test('an incomplete display load is shared with current readers only and cannot mask a subsequent complete result', async () => {
  const client = {};
  let calls = 0;
  const read = () => withDisplayReads(() => displayRead(client, 'latest', async () => ({
    complete: ++calls >= 2, calls,
  }), 5000, ['A'], { staleMs: 0, cacheIf: value => value.complete }));
  const first = await Promise.all(Array.from({ length: 24 }, read));
  assert.equal(calls, 1);
  for (const result of first) assert.deepEqual(result, { complete: false, calls: 1 });
  assert.equal((await read()).complete, true);
  assert.equal((await read()).calls, 2);
  invalidateDisplayReads(['A']);
  assert.equal((await read()).calls, 3);
});

test('an incomplete forced refresh discards the old hit but an invalidated late load cannot evict a newer hit', async () => {
  const client = {};
  const read = (load, refresh = false) => withDisplayReads(() =>
    displayRead(client, 'card', load, 5000, ['A'], { refresh, cacheIf: value => value !== null }));
  assert.equal(await read(() => 'first'), 'first');
  assert.equal(await read(() => null, true), null);
  assert.equal(await read(() => 'second'), 'second');
  const gate = Promise.withResolvers();
  const late = read(() => gate.promise, true);
  invalidateDisplayReads(['A']);
  assert.equal(await read(() => 'third'), 'third');
  gate.resolve(null);
  assert.equal(await late, null);
  assert.equal(await read(assert.fail), 'third');
});
