import test from 'node:test';
import assert from 'node:assert/strict';
import { withRequestReads, displayRead, invalidateDisplayReads, clearDisplayReads } from '../lib/http/display-reads.js';
import { trackClient } from '../lib/cache/write-tracker.js';
import { openMaterialWorkflowStore, MATERIAL_WORKFLOW_TABLE, MATERIAL_WORKFLOW_COLUMNS } from '../lib/materials/workflow-store.js';

const onWrite = table => invalidateDisplayReads([table]);

test('a material save can confirm its append, update and lost acknowledgement in the same write request', async t => {
  const rows = [], writes = [];
  let reads = 0;
  const client = trackClient({
    async getMetadata() {
      return { tables: [{ name: MATERIAL_WORKFLOW_TABLE,
        columns: Object.entries(MATERIAL_WORKFLOW_COLUMNS).map(([name, type]) => ({ name, type })) }] };
    },
    async appendRow(table, row) {
      writes.push(table);
      rows.push({ ...row, _id: 'row-' + rows.length });
      if (row.登记ID === 'asset:two') throw Error('lost acknowledgement');
    },
    async updateRow(table, id, row) {
      writes.push(table);
      Object.assign(rows.find(item => item._id === id), row);
    },
  }, { onWrite });
  const store = openMaterialWorkflowStore({
    file: ':memory:', getClient: async () => client,
    listRows: (base, table) => displayRead(base, table, async () => {
      reads++;
      return structuredClone(rows);
    }, 30_000, [table]),
  });
  t.after(() => store.close());
  await withRequestReads(async () => {
    const asset = { id: 'asset:one', kind: 'asset', status: 'active' };
    assert.equal((await store.save(asset)).version, 1);
    assert.equal((await store.save({ ...asset, status: 'disabled' }, 1)).version, 2);
    const second = { ...asset, id: 'asset:two' };
    assert.deepEqual((await store.save(second)).document, second);
    assert.deepEqual((await store.save(second)).document, second);
    assert.equal((await store.get(asset.id)).document.status, 'disabled');
    assert.equal(writes.length, 3);
    assert.equal(reads, 4, 'one initial snapshot and one confirmation per actual write');
  });
});

test('a pending pre-write read cannot replace its successor, even when it fails late', async () => {
  await withRequestReads(async () => {
    const client = {}, gate = Promise.withResolvers();
    const read = load => displayRead(client, 'projection', load, 5000, ['A', 'B']);
    const old = read(() => gate.promise);
    assert.equal(read(assert.fail), old);
    const other = displayRead(client, 'other', async () => 'retained', 5000, ['C']);
    invalidateDisplayReads(['B']);
    const next = read(async () => 'current');
    gate.reject(Error('old failure'));
    await assert.rejects(old, /old failure/);
    assert.equal(await next, 'current');
    assert.equal(await read(assert.fail), 'current');
    assert.equal(await displayRead(client, 'other', assert.fail, 5000, ['C']), await other);
    clearDisplayReads();
    assert.equal(await read(async () => 'fresh'), 'fresh');
  });
});

test('failed reads are retryable and unknown dependencies are dropped on writes', async () => {
  await withRequestReads(async () => {
    const client = {};
    await assert.rejects(displayRead(client, 'a', async () => { throw Error('offline'); }), /offline/);
    assert.equal(await displayRead(client, 'a', async () => 1), 1);
    invalidateDisplayReads(['B']);
    assert.equal(await displayRead(client, 'a', async () => 2), 2);
    assert.equal(await displayRead(client, 'a', async () => 3, 5_000, [], { refresh: true }), 3);
    assert.equal(await displayRead(client, 'a', assert.fail), 3);
  });
});

test('a synchronous zero is a real result, while partial projections and failed refreshes require a retry', async () => {
  await withRequestReads(async () => {
    const client = {};
    const read = (load, options) => displayRead(client, 'count', load, 5000, ['table'], options);
    assert.equal(read(() => 0), 0);
    assert.equal(read(assert.fail), 0);
    assert.throws(() => read(() => { throw Error('interrupted'); }, { refresh: true }), /interrupted/);
    assert.equal(read(() => -1, { cacheIf: n => n >= 0 }), -1);
    assert.equal(await read(async () => -2, { cacheIf: n => n >= 0 }), -2);
    assert.equal(await read(async () => 10), 10);
    assert.equal(await read(assert.fail), 10);
  });
});

test('concurrent requests never share private snapshots or remove each other’s local entries', async () => {
  const client = {};
  const read = load => displayRead(client, 'same-key', load, 5_000, ['A']);
  const started = Promise.withResolvers(), updated = Promise.withResolvers();
  await Promise.all([
    withRequestReads(async () => {
      assert.equal(await read(async () => 'one'), 'one');
      started.resolve();
      await updated.promise;
      assert.equal(await read(assert.fail), 'one');
    }),
    withRequestReads(async () => {
      await started.promise;
      assert.equal(await read(async () => 'two'), 'two');
      invalidateDisplayReads(['A']);
      updated.resolve();
      assert.equal(await read(async () => 'new two'), 'new two');
    }),
  ]);
});
