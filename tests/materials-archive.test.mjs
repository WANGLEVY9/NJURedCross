import test from 'node:test';
import assert from 'node:assert/strict';
import { materialProductionFixture } from './helpers/material-production-fixture.js';
import { materialProductionServer } from './helpers/material-production-server.js';
import { createMaterialsService, MATERIAL_TABLES } from '../lib/materials/service.js';
import {
  MATERIAL_FLOW_ARCHIVE_TABLE as backups, MATERIAL_FLOW_ARCHIVE_COLUMNS as columns,
  MATERIAL_FLOW_ARCHIVE_COLUMN as state, MATERIAL_FLOW_ARCHIVE_STATUS as status,
  planMaterialArchiveSchema, ensureMaterialArchiveSchema,
} from '../lib/materials/archive-schema.js';

const flows = MATERIAL_TABLES.flows, cutoff = '2026-10-01', confirm = 'ARCHIVE-MATERIAL-FLOWS';
const old = id => ({ _id: id, 操作日期: '', 操作时间: '2026-09-01', 操作类型: '入库', 物资名称: '合成急救箱', 资产编码: 'NJU-RC-synthetic-kit', 数量: 1 });
const addSchema = f => {
  f.metadata.tables.find(t => t.name === flows).columns.push({ name: state, type: 'text' });
  f.metadata.tables.push({ name: backups, columns: Object.entries(columns).map(([name, type]) => ({ name, type })) });
  f.data[backups] = [];
};

async function fixture(t, count = 1) {
  const f = await materialProductionFixture();
  t.after(() => f.close());
  addSchema(f);
  f.data[flows] = Array.from({ length: count }, (_, index) => old('old-' + String(index).padStart(3, '0')));
  const locks = new Map();
  const service = overrides => createMaterialsService({ client: f.client, listRows: f.list, readFresh: f.list,
    today: () => '2026-10-02', actorId: 'owner', actor: '合成管理员', locks, ...overrides });
  const api = service();
  const preview = async () => ({ confirm, previewToken: (await api.archivePreview(cutoff)).previewToken });
  return { ...f, api, service, preview, locks, archive: async () => api.archiveFlows(cutoff, await preview()) };
}

test('archive rejects a missing, changed or cross-account preview without mutating the ledger', async t => {
  const f = await fixture(t);
  for (const value of ['2026-09-31', '2026-02-29', '2026-10-03', '', null]) {
    await assert.rejects(f.api.archivePreview(value), { statusCode: 400 });
  }
  const body = await f.preview();
  for (const invalid of [null, { confirm }, { ...body, confirm: '' }]) {
    await assert.rejects(f.api.archiveFlows(cutoff, invalid), { statusCode: 400 });
  }
  await assert.rejects(f.service({ actorId: 'other' }).archiveFlows(cutoff, body), { statusCode: 409 });
  await assert.rejects(f.api.archiveFlows('2026-09-30', body), { statusCode: 409 });
  f.data[flows][0].数量++;
  await assert.rejects(f.api.archiveFlows(cutoff, body), { code: 'material_archive_stale' });
  f.state.truncated = flows;
  await assert.rejects(f.api.archivePreview(cutoff), { code: 'incomplete_operational_data' });
  assert.deepEqual(f.writes, []);
});

test('Shanghai cutoff, invalid dates, unresolved sync and unknown archive states cannot hide live work', async t => {
  const f = await fixture(t);
  f.data[flows].push(...['', '2026-02-30', cutoff, '2026-09-30T16:00:00Z', '2026-09-30 25:99'].map((value, i) => ({
    ...old('skip-' + i), 操作时间: value,
  })), { ...old('sync'), 异常说明: '申请状态同步失败' }, { ...old('other'), [state]: '待核对' });
  const preview = await f.api.archivePreview(cutoff);
  assert.equal(preview.count, 1);
  assert.deepEqual(Object.keys(preview.samples[0]).sort(), ['date', 'material', 'operation']);
  await f.archive();
  assert.deepEqual(f.data[flows].filter(row => row[state] === status.ARCHIVED).map(row => row._id), ['old-000']);
});

test('lost receipts, unreadable or corrupted backups and a changed source never lead to blind writes', async t => {
  for (const fault of ['missing', 'lost', 'corrupt', 'mutate', 'truncated']) {
    const f = await fixture(t);
    const append = f.client.appendRow;
    f.client.appendRow = async (table, row) => {
      assert.equal(table, backups);
      if (fault === 'missing') return {};
      await append(table, row);
      if (fault === 'corrupt') f.data[backups][0].流水快照 = '{}';
      if (fault === 'mutate') f.data[flows][0].数量++;
      if (fault === 'truncated') f.state.truncated = backups;
      if (fault === 'lost') throw Error('synthetic acknowledgement loss');
    };
    if (fault === 'lost') assert.equal((await f.archive()).archived, 1);
    else {
      await assert.rejects(f.archive(), { statusCode: fault === 'mutate' ? 409 : fault === 'truncated' ? 503 : 502 });
      assert.equal(f.data[flows][0][state], undefined);
    }
  }
});

test('bounded batches use targeted backups, verify partial writes, and resume without duplicating snapshots', async t => {
  const f = await fixture(t, 101);
  const calls = [], queries = [];
  f.client.query = async sql => {
    assert.match(sql, /^SELECT `备份ID`, `原流水ID`, `流水快照` FROM `物资流水归档备份表` WHERE `备份ID` IN \('ARC-[a-f0-9]{64}'/);
    queries.push(sql);
    return structuredClone(f.data[backups].filter(row => sql.includes(row.备份ID)));
  };
  f.client.batchAppendRows = async (table, rows) => {
    assert.equal(table, backups);
    calls.push(['backup', rows.length]);
    f.data[table].push(...rows);
  };
  let dropOne = true;
  f.client.batchUpdateRows = async (table, rows) => {
    assert.equal(table, flows);
    calls.push(['mark', rows.length]);
    for (const { row_id, row } of dropOne ? rows.slice(1) : rows) {
      assert.deepEqual(Object.keys(row), [state]);
      Object.assign(f.data[flows].find(r => r._id === row_id), row);
    }
    dropOne = false;
  };
  const preview = await f.api.archivePreview(cutoff);
  assert.deepEqual([preview.count, preview.remaining], [100, 1]);
  await assert.rejects(f.archive(), { code: 'material_archive_unconfirmed' });
  assert.deepEqual(calls, [['backup', 100], ['mark', 100]]);
  assert.equal((await f.archive()).archived, 2);
  assert.equal(f.data[backups].length, 101);
  assert.equal(new Set(f.data[backups].map(row => row.原流水ID)).size, 101);
  assert.equal(queries.length, 4);
  assert.equal((await f.api.archivePreview(cutoff)).count, 0);
  assert.equal(f.locks.size, 0);
});

test('concurrent confirmations serialize, and restore preserves stock, history and the physical ledger', async t => {
  const f = await fixture(t);
  const before = await f.api.overview();
  const body = await f.preview();
  const attempts = await Promise.allSettled([f.api, f.service()].map(s => s.archiveFlows(cutoff, body)));
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(attempts.find(result => result.status === 'rejected').reason.statusCode, 409);
  const after = await f.api.overview();
  assert.deepEqual(after.inventory, before.inventory);
  assert.deepEqual(after.applications, before.applications);
  assert.equal(after.recentFlows.length, 0);
  assert.equal(after.stats.flowCount, 0);
  assert.equal((await f.api.listFlows()).total, 0);
  assert.equal((await f.api.listFlows({ includeArchived: 'true', q: '急救箱' })).flows[0].archived, true);
  const id = f.data[flows][0]._id;
  await assert.rejects(f.api.reviewFlow(id, { note: 'synthetic' }), { statusCode: 409 });
  for (const bad of [[], [id, id], [''], null]) await assert.rejects(f.api.restoreFlows(bad), { statusCode: 400 });
  await assert.rejects(f.api.restoreFlows([id, 'missing']), { statusCode: 404 });
  f.state.failUpdateBefore = flows;
  await assert.rejects(f.api.restoreFlows([id]), { code: 'material_archive_unconfirmed' });
  assert.equal((await f.api.restoreFlows([id])).restored, 1);
  assert.equal((await f.api.restoreFlows([id])).restored, 0);
  assert.equal((await f.api.listFlows()).total, 1);
  assert.equal(f.data[backups].length, 1);
  assert.deepEqual(JSON.parse(f.data[backups][0].流水快照), old(id));
});

test('capacity counts only allowed tables, with bounded parallelism and no fallback to all rows', async t => {
  const f = await fixture(t);
  let active = 0, peak = 0;
  const queries = [];
  f.metadata.tables.push({ name: '平台账号表', columns: [] });
  f.client.query = async sql => {
    assert.match(sql, /^SELECT COUNT\(\*\) AS `count` FROM `[^`]+`$/);
    queries.push(sql);
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (sql.includes('备份表')) return [{ count: '' }];
    if (sql.includes('配置表')) throw Error('private');
    return [{ count: '12' }];
  };
  const result = await f.service({ listRows: () => assert.fail('no row scan') }).capacity();
  assert.equal(queries.length, 5);
  assert.equal(peak, 3);
  assert.equal(result.measuredTables, 3);
  assert.equal(result.totalRows, 36);
  assert.equal(result.tables.filter(row => row.rows === null).length, 2);
  assert.doesNotMatch(JSON.stringify([result, queries]), /平台账号表|private/);
  assert.deepEqual(f.writes, []);
});

test('archive schema validates existing columns, real target and preview mode without creating a missing ledger', async t => {
  const f = await fixture(t);
  const client = { ...f.client, dtableUuid: 'local' };
  const options = { expectedUuid: 'local', apply: true, confirmation: 'ADD-MATERIALS-ARCHIVE' };
  assert.equal((await ensureMaterialArchiveSchema(client, options)).ready, true);
  await assert.rejects(ensureMaterialArchiveSchema(client, { ...options, expectedUuid: 'other' }));
  await assert.rejects(ensureMaterialArchiveSchema(client, { ...options, confirmation: '' }));
  f.metadata.tables = f.metadata.tables.filter(row => row.name !== backups);
  const plan = await ensureMaterialArchiveSchema(client, { expectedUuid: 'local' });
  assert.deepEqual(plan.plan.map(p => p.action), ['add-table']);
  await assert.rejects(f.api.archivePreview(cutoff), { statusCode: 503 });
  assert.throws(() => planMaterialArchiveSchema({ tables: [] }), { statusCode: 503 });
  const twice = f.metadata.tables.find(t => t.name === flows);
  assert.throws(() => planMaterialArchiveSchema({ tables: [twice, twice] }), { statusCode: 503 });
  twice.columns.find(column => column.name === state).type = 'number';
  await assert.rejects(f.api.archivePreview(cutoff), { statusCode: 503 });
  assert.deepEqual(f.writes, []);
});

test('archive, restore and capacity endpoints require an authenticated material manager and CSRF for writes', async t => {
  const f = await materialProductionServer();
  t.after(() => f.close());
  addSchema(f);
  f.data[flows] = [old('test')];
  const url = f.origin + '/api/materials', archive = url + '/archive?before=' + cutoff;
  for (const path of [archive, url + '/capacity']) assert.equal((await fetch(path)).status, 403);
  f.state.role = 'manager';
  const preview = await (await fetch(archive)).json();
  assert.equal(preview.count, 1);
  const post = (target, body, csrf = true) => fetch(target, { method: 'POST', headers: {
    'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': f.csrf } : {}),
  }, body: JSON.stringify(body) });
  const body = { confirm, previewToken: preview.previewToken };
  assert.equal((await post(archive, body, false)).status, 403);
  assert.equal((await post(archive, { confirm })).status, 400);
  assert.deepEqual(f.writes, []);
  assert.equal((await post(archive, body)).status, 200);
  const restore = url + '/archive/restore';
  assert.equal((await post(restore, { flowIds: ['test'] }, false)).status, 403);
  assert.equal((await post(restore, { flowIds: ['test'] })).status, 200);
  assert.equal(f.data[flows][0][state], status.ACTIVE);
});
