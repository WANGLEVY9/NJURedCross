import test from 'node:test';
import assert from 'node:assert/strict';
import { createBatchedRowRead } from '../lib/http/batched-rows.js';
import { withRequestBudget } from '../lib/http/request-budget.js';

const turn = () => new Promise(resolve => setImmediate(resolve));
function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [], first = Promise.withResolvers();
  const client = {};
  const read = createBatchedRowRead(async (base, table, values) => {
    const n = calls.push({ client: base, table, keys: [...values] });
    if (n === 1) await first.promise;
    return Array.from(values, id => ({ id, n }));
  }, (_table, row) => row.id, { maxWaitMs: 160 });
  t.after(() => first.resolve());
  return { calls, first, client, read };
}

test('idle reads start without a timer, later turns form a fresh batch as soon as the first settles', async t => {
  const { calls, first, client, read } = fixture(t);
  const a = read(client, 'one', ['old']);
  await turn();
  assert.equal(calls.length, 1);
  const b = read(client, 'one', ['old', 'new']);
  await turn();
  const c = read(client, 'one', ['other']);
  await turn();
  assert.equal(calls.length, 1);
  first.resolve();
  assert.deepEqual(await a, [{ id: 'old', n: 1 }]);
  await turn();
  assert.deepEqual(await b, [{ id: 'old', n: 2 }, { id: 'new', n: 2 }]);
  assert.deepEqual(await c, [{ id: 'other', n: 2 }]);
  assert.deepEqual(calls[1].keys, ['old', 'new', 'other']);
  t.mock.timers.tick(200);
  assert.equal(calls.length, 2);
});

test('a stalled batch cannot hold new readers past the timer or delay another table or Base', async t => {
  const { calls, first, client, read } = fixture(t);
  const a = read(client, 'one', ['old']);
  await turn();
  const b = read(client, 'one', ['new']);
  await Promise.all([read({}, 'one', ['elsewhere']), read(client, 'two', ['separate'])]);
  t.mock.timers.tick(159);
  assert.equal(calls.length, 3);
  t.mock.timers.tick(1);
  assert.deepEqual(await b, [{ id: 'new', n: 4 }]);
  first.resolve();
  await a;
  assert.equal(calls.length, 4);
});

test('full bursts dispatch early, and a cancelled queued reader consumes no query', async t => {
  const { calls, first, client, read } = fixture(t);
  const a = read(client, 'one', ['old']);
  await turn();
  const burst = Array.from({ length: 32 }, (_, i) => read(client, 'one', ['r-' + i]));
  const values = await Promise.all(burst);
  assert.equal(calls.length, 2);
  values.forEach((value, i) => assert.deepEqual(value, [{ id: 'r-' + i, n: 2 }]));
  const abort = new AbortController();
  const cancelled = withRequestBudget(() => read(client, 'one', ['cancelled']), { signal: abort.signal });
  abort.abort();
  await assert.rejects(cancelled, { code: 'external_request_cancelled' });
  t.mock.timers.tick(200);
  first.resolve();
  await a;
  await turn();
  assert.equal(calls.length, 2);
});

test('overlapping slow groups do not flush the waiting group on every single completion', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const groups = [Promise.withResolvers(), Promise.withResolvers()];
  const client = {};
  let started = 0;
  const read = createBatchedRowRead(async (_client, _table, ids) => {
    const group = groups[started++];
    if (group) await group.promise;
    return [...ids];
  }, (_table, id) => id, { maxWaitMs: 160 });
  const a = read(client, 'one', ['a']);
  await turn();
  const b = read(client, 'one', ['b']);
  t.mock.timers.tick(160);
  const c = read(client, 'one', ['c']);
  groups[0].resolve();
  await a;
  await turn();
  assert.equal(started, 2);
  const d = read(client, 'one', ['d']);
  groups[1].resolve();
  assert.deepEqual(await Promise.all([b, c, d]), [['b'], ['c'], ['d']]);
  assert.equal(started, 3);
});
