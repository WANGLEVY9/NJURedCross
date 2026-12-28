import test from 'node:test';
import assert from 'node:assert/strict';
import { Base } from 'seatable-api';
import {
  VENUE_ROOM_TABLE, VENUE_APPLICATION_TABLE, VENUE_ROOM_COLUMNS, VENUE_APPLICATION_COLUMNS,
  ensureVenueSchema, planVenueSchema,
} from '../lib/materials/venue-schema.js';
import { createVenueService } from '../lib/materials/venue-service.js';

const options = { apply: true, expectedUuid: 'synthetic-business', confirmation: 'ADD-VENUE' };
const shape = (name, columns) => ({
  name, _id: 'id-' + name, columns: Object.entries(columns).map(([name, type]) => ({ name, type, key: 'key-' + name })),
});
function sdk(tables = [], { wrapped = false, loseAck = false } = {}) {
  const mutations = [];
  function saved(...args) {
    mutations.push(args);
    if (loseAck) throw new Error('acknowledgement lost');
  }
  const client = {
    dtableUuid: options.expectedUuid,
    async getMetadata() { return structuredClone(wrapped ? { metadata: { tables } } : { tables }); },
    async addTable(name, language, columns) {
      assert.equal(language, 'zh-cn');
      tables.push(shape(name, Object.fromEntries(columns.map(column => [column.column_name, column.column_type]))));
      saved(name);
    },
    async insertColumn(table, name, type) {
      tables.find(item => item.name === table).columns.push({ name, type });
      saved(table, name);
    },
  };
  return { client, mutations, tables };
}

test('默认仅预览，错库或缺少确认不执行建表', async () => {
  const f = sdk();
  const report = await ensureVenueSchema(f.client, { expectedUuid: options.expectedUuid });
  assert.equal(report.ready, false);
  assert.equal(report.rowWrites, 0);
  assert.deepEqual(report.plan.map(item => item.table), [VENUE_ROOM_TABLE, VENUE_APPLICATION_TABLE]);
  await assert.rejects(ensureVenueSchema(f.client, { ...options, expectedUuid: 'another-base' }), /目标不一致/);
  await assert.rejects(ensureVenueSchema(f.client, { ...options, confirmation: '' }), /确认/);
  assert.equal(f.mutations.length, 0);
});

test('新库同次创建两张表，丢失回执后核对具体表，重跑不写入', async () => {
  const f = sdk([], { wrapped: true, loseAck: true });
  for (let i = 0; i < 2; i++) {
    const report = await ensureVenueSchema(f.client, options);
    assert.equal(report.ready, true);
    assert.equal(report.rowWrites, 0);
  }
  assert.deepEqual(f.mutations, [[VENUE_ROOM_TABLE], [VENUE_APPLICATION_TABLE]]);
  assert.deepEqual(planVenueSchema(await f.client.getMetadata()), []);
  assert.equal(f.tables[0].columns.find(column => column.name === '容量').type, 'number');
  assert.equal(f.tables[1].columns.find(column => column.name === '提交回执').type, 'text');
});

test('旧表只追加缺失列，同名列按表分别确认，保留旧列与原键', async () => {
  const room = shape(VENUE_ROOM_TABLE, { ...VENUE_ROOM_COLUMNS, 旧备注: 'text' });
  const applications = shape(VENUE_APPLICATION_TABLE, VENUE_APPLICATION_COLUMNS);
  for (const table of [room, applications]) table.columns = table.columns.filter(column => !['创建回执', '提交回执', '状态'].includes(column.name));
  const f = sdk([room, applications], { loseAck: true });
  await ensureVenueSchema(f.client, options);
  assert.deepEqual(f.mutations, [
    [VENUE_ROOM_TABLE, '状态'], [VENUE_ROOM_TABLE, '创建回执'],
    [VENUE_APPLICATION_TABLE, '状态'], [VENUE_APPLICATION_TABLE, '提交回执'],
  ]);
  assert.equal(room.columns.find(column => column.name === '旧备注').key, 'key-旧备注');
  assert.deepEqual(planVenueSchema({ tables: f.tables }), []);
});

test('拒绝重名表列、错类型、未落库与意外替换原列，不盲目重发', async () => {
  const room = shape(VENUE_ROOM_TABLE, VENUE_ROOM_COLUMNS);
  assert.throws(() => planVenueSchema({ tables: [room, room] }), /重名/);
  assert.throws(() => planVenueSchema({ tables: [{ ...room, columns: [...room.columns, room.columns[0]] }] }), /列名冲突/);
  assert.throws(() => planVenueSchema({ tables: [shape(VENUE_ROOM_TABLE, { 容量: 'text' })] }), /类型不匹配/);
  const empty = sdk();
  let attempts = 0;
  empty.client.addTable = async () => { attempts++; };
  await assert.rejects(ensureVenueSchema(empty.client, options), /尚未确认/);
  assert.equal(attempts, 1);
  const altered = sdk([room]);
  const addTable = altered.client.addTable;
  altered.client.addTable = async (...args) => {
    await addTable(...args);
    room.columns[0].key = 'changed';
  };
  await assert.rejects(ensureVenueSchema(altered.client, options), /既有数据表或字段发生变化/);
});

test('使用实际 SDK 的按行读回约定，回执只含 _id 时仍核对结果，缺少回执列时停止写入', async () => {
  const f = sdk([], { wrapped: true });
  // Use the installed SDK's methods and serializer with a local, in-memory transport.
  const client = new Base({ server: 'https://synthetic.invalid', APIToken: 'synthetic-only' });
  client.dtableUuid = options.expectedUuid;
  const rows = { [VENUE_ROOM_TABLE]: [], [VENUE_APPLICATION_TABLE]: [] };
  let reads = 0;
  client.req = {
    async post(url, { table_name: name, lang, columns, row }) {
      if (url.endsWith('/tables/')) return f.client.addTable(name, lang, columns);
      assert.match(url, /\/rows\/$/);
      const _id = 'row-' + rows[name].length;
      rows[name].push({ ...structuredClone(row), _id });
      return { _id };
    },
    async get(url, { params } = {}) {
      if (url.endsWith('/metadata/')) return client.getResult({ config: { url, method: 'get' }, data: await f.client.getMetadata() });
      reads++;
      const data = structuredClone(rows[params.table_name].find(row => row._id === url.split('/').at(-2)));
      return client.getResult({ config: { url, method: 'get' }, data });
    },
    async put(url, { table_name: name, row_id: id, row: patch }) {
      assert.match(url, /\/rows\/$/);
      Object.assign(rows[name].find(row => row._id === id), patch);
      return { success: true, updated_row_count: 1 };
    },
  };
  await ensureVenueSchema(client, options);
  const service = createVenueService({ client, listRows: async name => structuredClone(rows[name]), now: () => '2026-11-18 10:00' });
  const { room } = await service.createRoom({ name: '合成活动室', capacity: 10 });
  const { application } = await service.submitApplication({
    roomId: room.id, start: '2026-11-21 10:00', end: '2026-11-21 11:00', purpose: '合成培训',
  }, { realName: '合成人员', id: 'member-a' });
  await service.reviewApplication(application.id, { approve: true });
  assert.equal(rows[VENUE_APPLICATION_TABLE][0].状态, '审批通过');
  assert.equal(reads, 4);
  f.tables[1].columns = f.tables[1].columns.filter(column => column.name !== '提交回执');
  await assert.rejects(service.updateRoom(room.id, { status: '停用' }), { code: 'venue_not_ready' });
  assert.equal(rows[VENUE_ROOM_TABLE][0].状态, '启用');
});
