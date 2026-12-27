import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { materialProductionFixture, productionOwner as owner, productionManager as admin } from './helpers/material-production-fixture.js';
import { createMaterialsService, MATERIAL_TABLES as tables, applicationSummary, flowSummary } from '../lib/materials/service.js';
import { createProductionMaterialWorkflow } from '../lib/materials/production-workflow.js';
import { MATERIAL_WORKFLOW_TABLE } from '../lib/materials/workflow-store.js';

async function production(t) {
  const f = await materialProductionFixture();
  t.after(() => f.close());
  const get = f.client.getMetadata;
  f.metadataReads = 0;
  f.client.getMetadata = () => { f.metadataReads++; return get(); };
  return f;
}

test('loan readiness and pending state come from one checked registration snapshot per request', async t => {
  const f = await production(t);
  await assert.rejects(f.workflow.listLoans({ ...owner, emailVerified: false }), { statusCode: 403 });
  assert.equal(f.metadataReads, 0);
  const first = await f.workflow.listLoans(owner);
  assert.equal(f.metadataReads, 1);
  assert.equal(first.registrationReady, true);
  assert.equal(first.loans[0].pendingReturn, false);

  await f.workflow.submit(owner, { applicationId: first.loans[0].id, quantity: 1, idempotencyKey: 'synthetic-batch-return' });
  const before = f.metadataReads;
  assert.equal((await f.workflow.listLoans(owner)).loans[0].pendingReturn, true);
  assert.equal(f.metadataReads, before + 1);
  f.state.truncated = MATERIAL_WORKFLOW_TABLE;
  await assert.rejects(f.workflow.listLoans(owner), { code: 'incomplete_operational_data' });
  f.state.truncated = '';
  f.metadata.tables = f.metadata.tables.filter(row => row.name !== MATERIAL_WORKFLOW_TABLE);
  const missing = await f.workflow.listLoans(owner);
  assert.equal(missing.registrationReady, false);
  assert.equal(missing.loans.length, 1);
  assert.equal(missing.loans[0].pendingReturn, false);
});

test('loan grouping preserves identity, table order, legacy whitespace, losses and ambiguous checkout guards', async t => {
  const f = await production(t);
  const apps = f.data[tables.applications], flows = f.data[tables.flows], inventory = f.data[tables.inventory];
  const sample = apps.find(row => row._id === 'synthetic-overdue');
  const checkout = flows.find(row => row.申请单ID === sample._id);
  inventory.push({ ...inventory.find(row => row._id === 'synthetic-pressure'), 物资名称: '不得覆盖第一条' });
  for (const key of ['second', 'duplicate', 'different', 'pending', 'foreign', 'rejected', 'closed']) {
    apps.push({ ...sample, _id: key, 邮箱: key === 'foreign' ? 'other@example.invalid' : owner.email.toUpperCase(),
      状态: key === 'rejected' ? '审批不通过' : '借出' });
    flows.push({ ...checkout, _id: 'out-' + key, 申请单ID: ' ' + key + ' ',
      异常说明: key === 'pending' ? '申请状态同步失败：内部信息' : '' });
  }
  flows.push({ ...checkout, _id: 'second-checkout', 申请单ID: 'duplicate' });
  flows.push({ ...checkout, _id: 'wrong-asset', 申请单ID: 'different', 操作类型: '归还', 资产编码: 'NJU-RC-other', 数量: 1 });
  flows.push({ ...checkout, _id: 'partial', 申请单ID: 'second', 操作类型: '归还', 数量: 2, 损耗数量: 1 });
  flows.push({ ...checkout, _id: 'complete', 申请单ID: 'closed', 操作类型: '归还' });
  const { loans } = await f.workflow.listLoans(owner);
  assert.deepEqual(loans.map(row => [row.id, row.outstanding]), [[sample._id, 5], ['second', 2]]);
  assert.ok(loans.every(row => row.name === '血压计（合成）'));
  assert.deepEqual((await f.workflow.listLoans({ ...owner, realName: '其他账号' })).loans, []);
  assert.equal(f.writes.length, 0);
});

test('overview checks permission first, overlaps read-only branches and applies disabled assets consistently', async () => {
  const started = [], gate = Promise.withResolvers();
  const item = { id: 'kit', untrackedDifference: 7 };
  const workflow = createProductionMaterialWorkflow({
    getClient: async () => { started.push('client'); return {}; },
    readOverview: async () => {
      started.push('inventory');
      await gate.promise;
      return { inventory: [item], lowStock: [item], thresholdNotices: [item], stats: {} };
    },
    store: { entries: async () => {
      started.push('state');
      return { ready: true, records: [{ document: { kind: 'asset', inventoryId: item.id, availability: 'disabled', initialization: 'inbound-ledger' } }] };
    } },
  });
  await assert.rejects(workflow.overview(owner), { statusCode: 403 });
  assert.deepEqual(started, []);
  const reading = workflow.overview(admin);
  await nextTurn();
  const concurrent = started.slice();
  gate.resolve();
  const result = await reading;
  assert.deepEqual(concurrent, ['client', 'inventory', 'state']);
  for (const list of [result.inventory, result.lowStock, result.thresholdNotices]) assert.equal(list[0].availability, 'disabled');
  assert.equal(result.stats.totalUntrackedDifference, 0);
  assert.equal(item.untrackedDifference, 7);
});

test('a failed management read never silently marks assets active or affects the next read', async t => {
  const f = await production(t);
  f.state.truncated = MATERIAL_WORKFLOW_TABLE;
  await assert.rejects(f.workflow.overview(admin), { code: 'incomplete_operational_data' });
  f.state.truncated = tables.inventory;
  await assert.rejects(f.workflow.overview(admin), { code: 'incomplete_operational_data' });
  f.state.truncated = '';
  assert.equal((await f.workflow.overview(admin)).capabilities.inventoryLifecycle.availability, true);
});

test('availability writes still recheck the latest state after the stock read', async () => {
  const gate = Promise.withResolvers(), order = [];
  const workflow = createProductionMaterialWorkflow({
    getClient: async () => ({}),
    readOverview: async () => {
      order.push('stock');
      await gate.promise;
      return { inventory: [{ id: 'kit' }], lowStock: [], stats: {} };
    },
    store: {
      get: async () => null, save: assert.fail,
      entries: async () => {
        order.push('state');
        return { ready: true, records: [{ document: { kind: 'asset', inventoryId: 'kit', availability: 'disabled' } }] };
      },
    },
  });
  const write = workflow.changeAvailability(admin, 'kit', { availability: 'disabled', reason: '检修', idempotencyKey: 'same-state' });
  await nextTurn();
  const beforeStock = order.slice();
  gate.resolve();
  await assert.rejects(write, { statusCode: 409, message: '物资已处于该状态，请刷新核对。' });
  assert.deepEqual(beforeStock, ['stock']);
  assert.deepEqual(order, ['stock', 'state']);
});

test('management schema uses one current metadata snapshot, withholds raw columns and fails closed', async t => {
  const f = await production(t);
  await assert.rejects(f.workflow.schema(owner), { statusCode: 403 });
  assert.equal(f.metadataReads, 0);
  f.metadata.tables.push({ name: 'private-table', columns: [{ name: 'private-field', type: 'text' }] });
  const result = await f.workflow.schema(admin);
  assert.equal(f.metadataReads, 1);
  assert.equal(result.fields.name.editable, true);
  assert.equal(result.registrationReady, true);
  assert.doesNotMatch(JSON.stringify(result), /metadata|private-table|private-field/);
  f.metadata.tables.push(f.metadata.tables.find(table => table.name === MATERIAL_WORKFLOW_TABLE));
  assert.equal((await f.workflow.schema(admin)).registrationReady, false);
  assert.equal(f.metadataReads, 2);
  f.client.getMetadata = async () => { throw Error('private service data'); };
  await assert.rejects(f.workflow.schema(admin), { code: 'material_storage_failed', statusCode: 502, message: '无法读取物资字段配置，请稍后重试。' });
  assert.equal(f.writes.length, 0);
});

test('inventory creation independently verifies the registration table before any write', async t => {
  const f = await production(t), get = f.client.getMetadata;
  f.client.getMetadata = async () => {
    const result = await get();
    if (f.metadataReads === 2) result.tables = result.tables.filter(row => row.name !== MATERIAL_WORKFLOW_TABLE);
    return result;
  };
  await assert.rejects(f.workflow.createInventory(admin, {
    name: '合成物资', unit: '件', center: '合成苏州中心', cabinet: 'D', level: '1', initialQuantity: 2,
    threshold: 1, thresholdEnabled: true, idempotencyKey: 'schema-changed',
  }), { code: 'materials_schema_pending' });
  assert.equal(f.metadataReads, 2);
  assert.equal(f.writes.length, 0);
});

test('flow paging reads only visible annotations, preserves tied dates and does one application index pass', async () => {
  let ids = 0, annotations = 0;
  const applications = Array.from({ length: 200 }, (_, i) => ({ get _id() { ids++; return 'a' + i; }, 姓名: '申请人' + i, 借用用途: '演练' }));
  const flows = Array.from({ length: 300 }, (_, i) => ({
    _id: 'f' + i, 申请单ID: ' a' + (i % applications.length) + ' ', 操作时间: '2026-12-17', _ctime: 'same',
    get 异常说明() { annotations++; return '常规'; },
  }));
  const service = createMaterialsService({ listRows: async table => table === tables.flows ? flows : applications });
  const page = await service.listFlows(new URLSearchParams({ page: '7', pageSize: '10' }));
  assert.equal(ids, applications.length);
  assert.equal(annotations, page.pageSize);
  assert.equal(page.total, flows.length);
  assert.equal(page.totalPages, 30);
  assert.deepEqual(page.flows.map(item => item.id), flows.slice(60, 70).map(row => row._id));
  assert.equal(page.flows[0].destination, '申请人60 · 演练');
  assert.deepEqual((await service.listFlows({ page: 31, pageSize: 10 })).flows, []);
  assert.equal(annotations, 10);
});

test('flow search counts all matching pages, uses the first linked application, and searches sanitized text', async () => {
  const apps = [{ _id: 'a', 姓名: '合成甲', 借用用途: 'First' }, { _id: 'a', 姓名: '合成乙', 借用用途: 'Later' }];
  const row = { 申请单ID: ' a ', 操作时间: '2026-12-15', 操作类型: '归还', 资产编码: 'KIT', 操作人: 'Agent-A', 损耗数量: 1 };
  const flows = [
    { ...row, _id: 'a', 异常说明: '申请状态同步失败：private-token' },
    { ...row, _id: 'b', 异常说明: '备注\n[RC-MATERIALS-V1]{"v":1,"resolution":{"note":"Rechecked"}}' },
    { ...row, _id: 'c', 流转去向: '直接填写' },
    { ...row, _id: 'd', 操作时间: '2026-12-16' },
    { ...row, _id: 'e', 损耗数量: 0 },
  ];
  const service = createMaterialsService({ listRows: async table => table === tables.flows ? flows : apps });
  const filters = { assetCode: 'KIT', operation: '归还', from: '2026-12-15', to: '2026-12-15', operator: 'aGeNt', errorOnly: '1', q: 'FIRST', pageSize: '1', page: '2' };
  const result = await service.listFlows(new URLSearchParams(filters));
  assert.equal(result.totalPages, 2);
  assert.equal(result.total, 2);
  assert.deepEqual(result.flows, [flowSummary(flows[0], apps)]);
  assert.doesNotMatch(JSON.stringify(result), /private-token/);
  assert.equal((await service.listFlows({ q: 'private-token' })).total, 0);
  assert.equal((await service.listFlows({ q: 'later' })).total, 0);
  assert.equal((await service.listFlows({ q: 'rechecked' })).flows[0].id, 'b');
  flows.readMeta = { truncated: true };
  await assert.rejects(service.listFlows(), { code: 'incomplete_operational_data' });
});

test('batch application summaries agree with single-row decisions and do not rescan unrelated flows', async () => {
  let visits = 0;
  const apps = Array.from({ length: 120 }, (_, i) => ({ _id: 'a' + i, 状态: '借出', 借出审批: '审批通过', 拟归还日期: '2026-11-01' }));
  const flows = apps.map(app => ({ _id: 'out-' + app._id, 资产编码: 'KIT', 操作类型: '出库', 数量: 3, get 申请单ID() { visits++; return ' ' + app._id + ' '; } }));
  flows.push({ ...flows[3], _id: 'duplicate' }, { ...flows[6], _id: 'partial', 操作类型: '归还', 数量: 1 });
  const data = { [tables.flows]: flows, [tables.applications]: apps, [tables.inventory]: [], [tables.config]: [] };
  const service = createMaterialsService({ listRows: async name => data[name], today: () => '2026-11-03' });
  const result = await service.overview();
  assert.ok(visits < flows.length * 5);
  assert.deepEqual(result.applications, apps.map(row => applicationSummary(row, flows, '2026-11-03')));
});
