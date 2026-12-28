import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openMaterialWorkflowStore } from '../lib/materials/workflow-store.js';
import { createVenueService, venueOverlap, isOccupyingVenue, VENUE_APPLICATION_STATUS, VENUE_ROOM_STATUS } from '../lib/materials/venue-service.js';
import { VENUE_ROOM_TABLE, VENUE_APPLICATION_TABLE } from '../lib/materials/venue-schema.js';
import { venuePublicRoutes, venueManagementRoutes } from '../lib/materials/venue-api.js';
import { withRequestBudget, currentRequestBudget } from '../lib/http/request-budget.js';

function fixture() {
  const tables = {
    [VENUE_ROOM_TABLE]: [
      { _id: 'room-a', '场地名称': '会议室A', '地点': '大活305', '可借开始时间': '08:00', '可借结束时间': '22:00', '容量': 30, '状态': '启用', '备注': '' },
      { _id: 'room-b', '场地名称': '活动室B', '地点': '大活306', '可借开始时间': '08:00', '可借结束时间': '22:00', '容量': 50, '状态': '停用', '备注': '' },
    ],
    [VENUE_APPLICATION_TABLE]: [],
  };
  let sequence = 0;
  const writes = [];
  const client = {
    async appendRow(table, row) { const result = { ...structuredClone(row), _id: `${table === VENUE_ROOM_TABLE ? 'room' : 'app'}-${++sequence}` }; tables[table].push(result); writes.push({ type: 'append', table, id: result._id }); return structuredClone(result); },
    async updateRow(table, id, patch) { const row = tables[table].find(item => item._id === id); if (!row) throw new Error('not-found'); Object.assign(row, structuredClone(patch)); writes.push({ type: 'update', table, id }); return structuredClone(row); },
  };
  const listRows = async table => { const rows = structuredClone(tables[table]); Object.defineProperty(rows, 'readMeta', { value: { total: rows.length, truncated: false } }); return rows; };
  const options = { client, listRows, actor: '测试管理员', now: () => '2026-11-17 10:00', locks: new Map() };
  const createService = overrides => createVenueService({ ...options, ...overrides });
  const service = createService();
  const apply = (roomId, start, end, purpose, submitter) => service.submitApplication({ roomId, start, end, purpose }, submitter);
  return { tables, client, listRows, service, createService, apply, writes, locks: options.locks };
}

test('场地清单返回可借时段、容量与状态，公众端只取启用场地', async () => {
  const f = fixture();
  const result = await f.service.rooms();
  assert.equal(result.integration.status, 'pending');
  const rooms = result.rooms;
  assert.equal(rooms.length, 2);
  const a = rooms.find(r => r.id === 'room-a');
  assert.equal(a.name, '会议室A'); assert.equal(a.capacity, 30); assert.equal(a.enabled, true);
  assert.equal(rooms.find(r => r.id === 'room-b').enabled, false);
  assert.equal((await f.service.rooms(true)).rooms.length, 1);
});

test('venueOverlap 半开区间：重叠拦截，首尾相接放行', () => {
  assert.equal(venueOverlap('10:00', '12:00', '11:00', '13:00'), true);
  assert.equal(venueOverlap('10:00', '12:00', '11:00', '11:30'), true);
  assert.equal(venueOverlap('10:00', '12:00', '12:00', '13:00'), false);
  assert.equal(venueOverlap('10:00', '12:00', '08:00', '10:00'), false);
  assert.equal(isOccupyingVenue(VENUE_APPLICATION_STATUS.APPROVED), true);
  assert.equal(isOccupyingVenue(VENUE_APPLICATION_STATUS.PENDING), true);
  assert.equal(isOccupyingVenue(VENUE_APPLICATION_STATUS.REJECTED), false);
});

test('提交借用申请创建待审批记录并写入提交时间', async () => {
  const f = fixture();
  const result = await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '急救培训', { account: 'u1', realName: '张三' });
  assert.equal(result.application.status, VENUE_APPLICATION_STATUS.PENDING);
  assert.equal(result.application.roomName, '会议室A');
  assert.equal(result.application.applicant, '张三');
  assert.equal(f.tables[VENUE_APPLICATION_TABLE].length, 1);
  assert.equal(f.tables[VENUE_APPLICATION_TABLE][0]['提交时间'], '2026-11-17 10:00');
});

test('申请借用需落在场地可借时段内', async () => {
  const f = fixture();
  await assert.rejects(f.apply('room-a', '2026-11-20 07:00', '2026-11-20 09:00', '早于开放', { account: 'u1', realName: '张三' }), /可借时段/);
  await assert.rejects(f.apply('room-a', '2026-11-20 21:00', '2026-11-20 23:00', '晚于关闭', { account: 'u2', realName: '李四' }), /可借时段/);
  await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '时段内', { account: 'u3', realName: '王五' });
  assert.equal(f.tables[VENUE_APPLICATION_TABLE].length, 1);
});

test('同场地重叠时段冲突被拦截，相邻时段允许', async () => {
  const f = fixture();
  await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '甲', { account: 'u1', realName: '张三' });
  await assert.rejects(f.apply('room-a', '2026-11-20 11:00', '2026-11-20 13:00', '乙', { account: 'u2', realName: '李四' }), /冲突/);
  await f.apply('room-a', '2026-11-20 12:00', '2026-11-20 13:00', '丙', { account: 'u3', realName: '王五' });
  assert.equal(f.tables[VENUE_APPLICATION_TABLE].length, 2);
});

test('拒绝或取消的申请释放时段，后续申请可重叠', async () => {
  const f = fixture();
  const first = await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '甲', { account: 'u1', realName: '张三' });
  await f.service.reviewApplication(first.application.id, { approve: false, reason: '时间冲突' });
  await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '乙', { account: 'u2', realName: '李四' });
  assert.equal(f.tables[VENUE_APPLICATION_TABLE].length, 2);
});

test('审批通过写审批人与时间，拒绝需理由，非待审批不可审批', async () => {
  const f = fixture();
  const app = await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '甲', { account: 'u1', realName: '张三' });
  const id = app.application.id;
  const approved = await f.service.reviewApplication(id, { approve: true });
  assert.equal(approved.application.status, VENUE_APPLICATION_STATUS.APPROVED);
  assert.equal(approved.application.reviewer, '测试管理员');
  assert.equal(approved.application.reviewedAt, '2026-11-17 10:00');
  await assert.rejects(f.service.reviewApplication(id, { approve: true }), /只能审批待审批/);
  const app2 = await f.apply('room-a', '2026-11-21 10:00', '2026-11-21 12:00', '乙', { account: 'u2', realName: '李四' });
  await assert.rejects(f.service.reviewApplication(app2.application.id, { approve: false }), /理由/);
});

test('停用与不存在的场地拒绝申请', async () => {
  const f = fixture();
  await assert.rejects(f.apply('room-b', '2026-11-20 10:00', '2026-11-20 12:00', '甲', { account: 'u1', realName: '张三' }), /停用/);
  await assert.rejects(f.apply('nope', '2026-11-20 10:00', '2026-11-20 12:00', '甲', { account: 'u1', realName: '张三' }), /不存在/);
});

test('取消仅限本人或管理员，终态不可取消', async () => {
  const f = fixture();
  const app = await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '甲', { account: 'u1', realName: '张三' });
  const id = app.application.id;
  await assert.rejects(f.service.cancelApplication(id, 'u2'), /本人/);
  assert.equal((await f.service.cancelApplication(id, 'u1')).application.status, VENUE_APPLICATION_STATUS.CANCELLED);
  await assert.rejects(f.service.cancelApplication(id, 'u1'), /不可取消/);
  const app2 = await f.apply('room-a', '2026-11-21 10:00', '2026-11-21 12:00', '乙', { account: 'u3', realName: '王五' });
  assert.equal((await f.service.cancelApplication(app2.application.id, null, { admin: true })).application.status, VENUE_APPLICATION_STATUS.CANCELLED);
});

test('占用日历只含有效申请并按开始时间排序', async () => {
  const f = fixture();
  await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '甲', { account: 'u1', realName: '张三' });
  const second = await f.apply('room-a', '2026-11-21 10:00', '2026-11-21 12:00', '乙', { account: 'u2', realName: '李四' });
  await f.service.reviewApplication(second.application.id, { approve: false, reason: '冲突' });
  const cal = await f.service.calendar();
  assert.equal(cal.bookings.length, 1);
  assert.equal(cal.bookings[0].purpose, '甲');
});

test('管理端只读一次两张表，状态筛选和占用共用同一批申请，写入仍重新检查', async () => {
  const f = fixture();
  const current = await f.apply('room-a', '2026-11-20 10:00', '2026-11-20 12:00', '培训', { account: 'u1', realName: '合成用户' });
  const calls = [];
  const service = f.createService({ listRows: async table => { calls.push(table); return f.listRows(table); } });
  const snapshot = await service.workspace();
  assert.deepEqual(calls.sort(), [VENUE_ROOM_TABLE, VENUE_APPLICATION_TABLE].sort());
  assert.equal(snapshot.rooms[0].activeBookings, 1);
  assert.equal(snapshot.applications[0].occupying, true);
  assert.equal(snapshot.applications[0].id, current.application.id);
  await f.service.updateRoom('room-a', { status: VENUE_ROOM_STATUS.DISABLED });
  await assert.rejects(service.reviewApplication(current.application.id, { approve: true }), { statusCode: 409 });
  assert.ok(calls.length > 2);
});

test('创建与更新场地，容量与状态校验', async () => {
  const f = fixture();
  const created = await f.service.createRoom({ name: '阶梯教室', location: '教学楼101', openTime: '08:00', closeTime: '21:00', capacity: 100, note: '' });
  assert.equal(created.room.name, '阶梯教室'); assert.equal(created.room.capacity, 100);
  const updated = await f.service.updateRoom(created.room.id, { status: VENUE_ROOM_STATUS.DISABLED, capacity: 80 });
  assert.equal(updated.room.enabled, false); assert.equal(updated.room.capacity, 80);
  await assert.rejects(f.service.createRoom({ name: 'x', capacity: -1 }), /容量/);
  await assert.rejects(f.service.updateRoom(created.room.id, { status: '未知' }), /启用或停用/);
});

test('截断的操作数据拒绝读取与写入', async () => {
  const f = fixture();
  const truncated = f.createService({ listRows: async table => { const rows = structuredClone(f.tables[table]); Object.defineProperty(rows, 'readMeta', { value: { total: rows.length, truncated: true } }); return rows; } });
  await assert.rejects(truncated.rooms(), error => error.statusCode === 503);
  await assert.rejects(truncated.submitApplication({ roomId: 'room-a', start: '2026-11-20 10:00', end: '2026-11-20 12:00', purpose: '甲' }, { account: 'u1', realName: '张三' }), error => error.statusCode === 503);
});

const user = { id: 'account-A', realName: '合成甲' };
const slot = { roomId: 'room-a', start: '2026-11-21 11:00', end: '2026-11-21 12:00', purpose: '合成培训' };

test('场地接入取已登录的业务客户端，未配置时公私读写均关闭，不读取不存在的表', async () => {
  const f = fixture();
  let reads = 0;
  const service = f.createService({
    getClient: async () => ({ getMetadata: async () => ({ tables: [] }) }),
    listRows: async () => { reads++; return []; },
  });
  for (const read of [() => service.rooms(true), () => service.rooms(), () => service.workspace(), () => service.calendar(),
    () => service.listApplications({}, user.id), () => service.submitApplication(slot, user)]) {
    await assert.rejects(read(), { code: 'venue_not_ready' });
  }
  assert.equal(reads, 0);
  assert.equal(f.writes.length, 0);
  const unavailable = f.createService({ getClient: () => ({ getMetadata: async () => { throw new Error('unavailable'); } }) });
  await assert.rejects(unavailable.rooms(), { code: 'venue_storage_failed' });
});

test('申请写入超时且暂不可见，重启后不重复追加，恢复可见后沿用原记录', async t => {
  const f = fixture();
  const directory = mkdtempSync(join(tmpdir(), 'venue-test-'));
  const file = join(directory, 'intents.sqlite');
  let receipts = openMaterialWorkflowStore({ file });
  t.after(() => { receipts.close(); rmSync(directory, { recursive: true, force: true }); });
  let attempts = 0, committed;
  const client = {
    async appendRow(table, row) {
      attempts++;
      committed = { ...row, _id: 'late-record' };
      throw new Error('transport timeout after commit');
    },
  };
  const input = { ...slot, requestId: 'lost-acknowledgement' };
  const service = () => f.createService({ client, receipts, locks: new Map() });
  await assert.rejects(service().submitApplication(input, user), { code: 'venue_write_unconfirmed' });
  receipts.close();
  receipts = openMaterialWorkflowStore({ file });
  await assert.rejects(service().submitApplication(input, user), { code: 'venue_write_unconfirmed' });
  await assert.rejects(service().submitApplication({ ...input, purpose: '变化' }, user), { code: 'venue_request_conflict' });
  f.tables[VENUE_APPLICATION_TABLE].push(committed);
  const replay = await service().submitApplication(input, user);
  assert.equal(replay.replayed, true);
  assert.equal(replay.application.id, 'late-record');
  const [key, fingerprint] = committed.提交回执.split(':');
  const intent = await receipts.once('venue:application:' + key, fingerprint, async () => null);
  assert.deepEqual(intent, { _id: 'late-record' });
  assert.equal(attempts, 1);
});

test('上游只写入部分申请字段时，后续重放仍须核对原行，不能误报已提交', async t => {
  const f = fixture();
  const receipts = openMaterialWorkflowStore({ file: ':memory:' });
  t.after(() => receipts.close());
  const service = f.createService({ receipts, client: {
    appendRow: (table, row) => f.client.appendRow(table, { ...row, 状态: '' }),
  } });
  const input = { ...slot, requestId: 'missing-status' };
  await assert.rejects(service.submitApplication(input, user), { code: 'venue_write_unconfirmed' });
  await assert.rejects(service.submitApplication(input, user), { code: 'venue_write_unconfirmed' });
  f.tables[VENUE_APPLICATION_TABLE][0].状态 = '待审批';
  assert.equal((await service.submitApplication(input, user)).replayed, true);
  assert.equal(f.writes.length, 1);
});

test('只有明确拒绝且回读为空，才允许用原标识再次提交；断连、服务异常、回读失败均不追加', async t => {
  const f = fixture();
  const receipts = openMaterialWorkflowStore({ file: ':memory:' });
  t.after(() => receipts.close());
  const input = { name: '业务活动室', requestId: 'rejected-create' };
  let attempts = 0;
  const rejected = f.createService({ receipts, client: { async appendRow() {
    attempts++;
    throw Object.assign(new Error('rejected'), { response: { status: 422 } });
  } } });
  await assert.rejects(rejected.createRoom(input), { code: 'venue_write_declined' });
  const normal = f.createService({ receipts });
  const created = await normal.createRoom(input);
  assert.equal((await normal.createRoom(input)).room.id, created.room.id);
  for (const reason of ['offline', '503', 'read-failed']) {
    let upstream = 0;
    const service = f.createService({ receipts, listRows: async table => {
      if (upstream && reason === 'read-failed') throw new Error('failed to confirm');
      return f.listRows(table);
    }, client: { async appendRow() {
      upstream++;
      if (reason === 'offline') throw new Error('offline');
      throw Object.assign(new Error('failed'), { response: { status: reason === '503' ? 503 : 422 } });
    } } });
    const body = { ...input, requestId: reason };
    await assert.rejects(service.createRoom(body), { code: 'venue_write_unconfirmed' });
    await assert.rejects(normal.createRoom(body), { code: 'venue_write_unconfirmed' });
    assert.equal(upstream, 1);
  }
  assert.equal(attempts, 1);
  assert.equal(f.writes.length, 1);
});

test('新场地任务的拒绝不能移除旧待核对、已完成或物资模块的写入回执', async t => {
  const store = openMaterialWorkflowStore({ file: ':memory:' });
  t.after(() => store.close());
  const pending = 'venue:room:' + 'a'.repeat(64);
  const done = 'venue:application:' + 'b'.repeat(64);
  const fresh = 'venue:room:' + 'c'.repeat(64);
  const unrelated = 'record:material-test';
  let called = 0;
  const declined = async () => { called++; return { declined: true }; };
  const unknown = async () => null;
  const saved = { _id: 'confirmed' };
  await assert.rejects(store.once(pending, 'p', unknown), { code: 'materials_write_uncertain' });
  await store.once(done, 'd', async () => saved);
  await assert.rejects(store.once(unrelated, 'u', unknown), { code: 'materials_write_uncertain' });
  await assert.rejects(store.onceForVenue(fresh, 'f', declined, unknown), { code: 'materials_write_uncertain' });
  assert.deepEqual(await store.onceForVenue(fresh, 'f', async () => saved, unknown), saved);
  await assert.rejects(store.onceForVenue(pending, 'p', declined, unknown), { code: 'materials_write_uncertain' });
  assert.deepEqual(await store.onceForVenue(done, 'd', declined, unknown), saved);
  assert.throws(() => store.onceForVenue(unrelated, 'u', declined, unknown), { statusCode: 400 });
  await assert.rejects(store.once(unrelated, 'u', declined, unknown), { code: 'materials_write_uncertain' });
  assert.equal(called, 1);
});

test('真实日期、过期、跨日越窗和空白时段均按注入的北京时间校验', async () => {
  const f = fixture();
  for (const [start, end] of [
    ['2027-02-29 10:00', '2027-02-29 11:00'],
    ['2026-11-21 23:00', '2026-11-22 05:00'],
    ['2026-11-21 10:00', '2026-11-22 12:00'],
    ['2026-11-21 12:00', '2026-11-21 12:00'],
    ['2026-11-17 09:59', '2026-11-17 11:00'],
    ['2026-11-21 12:60', '2026-11-21 13:30'],
    ['2026-11-21 22:00', '2026-11-21 24:00'],
    ['', ''],
  ]) {
    await assert.rejects(f.service.submitApplication({ ...slot, start, end }, user), e => [400, 409].includes(e.statusCode));
  }
  assert.equal(f.writes.length, 0);
  await f.apply('room-a', '2028-02-29 08:00', '2028-02-29 22:00', '闰日', user);
  const patch = { openTime: '', closeTime: '' };
  await f.service.updateRoom('room-a', patch);
  await f.apply('room-a', '2028-03-01 23:00', '2028-03-02 01:00', '全天开放', user);
  await assert.rejects(f.service.updateRoom('room-a', { openTime: '12:00' }), /时段/);
  for (const capacity of ['abc', 0.3, true, -1]) {
    await assert.rejects(f.service.updateRoom('room-a', { capacity }), /容量/);
  }
});

test('日历按场地、日期或半开分钟区间过滤，已结束的记录不计入当前占用', async () => {
  const f = fixture();
  await f.service.submitApplication(slot, user);
  await f.apply('room-a', slot.end, '2026-11-21 13:00', '紧邻预约', user);
  const next = f.createService({ now: () => slot.end });
  const result = await next.calendar({ from: slot.end, to: '2026-11-21 13:00', roomId: 'room-a' });
  assert.equal(result.rooms[0].activeBookings, 1);
  assert.deepEqual(result.bookings.map(row => row.purpose), ['紧邻预约']);
  assert.equal((await next.calendar({ from: '2026-11-21', to: '2026-11-21' })).bookings.length, 2);
  assert.equal((await next.calendar({ roomId: 'room-b' })).bookings.length, 0);
  assert.equal((await next.listApplications()).applications.find(row => row.start === slot.start).ended, true);
  await assert.rejects(next.calendar({ from: '2026-11-31' }), /日历/);
});

test('审批前重验场地启用状态、借用窗口、结束时间与并发冲突', async () => {
  const f = fixture();
  const { application: { id } } = await f.service.submitApplication(slot, user);
  const approve = () => f.service.reviewApplication(id, { approve: true });
  await assert.rejects(f.service.reviewApplication(id, { approve: 'false' }), { statusCode: 400 });
  await f.service.updateRoom(slot.roomId, { status: '停用' });
  await assert.rejects(approve(), /停用/);
  await f.service.updateRoom(slot.roomId, { status: '启用', openTime: '13:00' });
  await assert.rejects(approve(), /时段/);
  await f.service.updateRoom(slot.roomId, { openTime: '08:00' });
  await assert.rejects(f.createService({ now: () => slot.end }).reviewApplication(id, { approve: true }), /已经结束/);
  const rows = f.tables[VENUE_APPLICATION_TABLE];
  rows.push({ ...rows[0], _id: 'imported', 状态: '审批通过', 用途: '另一位用户的安排' });
  await assert.rejects(approve(), e => e.code === 'venue_conflict' && !e.message.includes('另一位用户的安排'));
  assert.equal(rows[0].状态, '待审批');
});

test('不同服务实例共享房间队列，并行重叠申请只有一个写入，其他场地不阻塞', async () => {
  const f = fixture();
  await f.service.updateRoom('room-b', { status: '启用' });
  const entered = Promise.withResolvers(), resume = Promise.withResolvers();
  const submit = f.createService({ client: { ...f.client, async appendRow(table, row) {
    entered.resolve();
    await resume.promise;
    return f.client.appendRow(table, row);
  } } });
  const first = submit.submitApplication(slot, user);
  await entered.promise;
  const second = assert.rejects(f.service.submitApplication(slot, { id: 'account-B' }), { code: 'venue_conflict' });
  try { await f.service.submitApplication({ ...slot, roomId: 'room-b' }, user); } finally { resume.resolve(); }
  await Promise.all([first, second]);
  assert.equal(f.tables[VENUE_APPLICATION_TABLE].length, 2);
});

test('请求超时后不补写；取消的排队请求释放队列，后续正常请求可继续', async () => {
  const f = fixture();
  const slow = f.createService({ listRows: async table => {
    const rows = await f.listRows(table);
    currentRequestBudget().expire();
    return rows;
  } });
  await assert.rejects(withRequestBudget(() => slow.submitApplication(slot, user)), { code: 'external_request_timeout' });
  assert.equal(f.writes.length, 0);
  const entered = Promise.withResolvers(), resume = Promise.withResolvers();
  const changed = f.createService({ client: { ...f.client, async updateRow(...args) {
    entered.resolve();
    await resume.promise;
    return f.client.updateRow(...args);
  } } }).updateRoom(slot.roomId, { name: '名称修订' });
  await entered.promise;
  const controller = new AbortController();
  const aborted = assert.rejects(withRequestBudget(() => f.service.submitApplication(slot, user), { signal: controller.signal }),
    { code: 'external_request_cancelled' });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  resume.resolve();
  await Promise.all([changed, aborted]);
  assert.equal(f.tables[VENUE_APPLICATION_TABLE].length, 0);
  await f.service.submitApplication(slot, user);
  assert.equal(f.tables[VENUE_APPLICATION_TABLE].length, 1);
});

test('相同请求并发重放只写一行，同一标识跨场地更改内容被拒绝', async () => {
  const f = fixture();
  const input = { ...slot, requestId: 'stable-form-id' };
  const calls = Array.from({ length: 10 }, () => f.createService().submitApplication(input, user));
  const conflict = assert.rejects(f.createService().submitApplication({ ...input, roomId: 'room-b' }, user),
    { code: 'venue_request_conflict' });
  const result = await Promise.all(calls);
  await conflict;
  assert.equal(new Set(result.map(row => row.application.id)).size, 1);
  assert.equal(result.filter(row => !row.replayed).length, 1);
  assert.equal(f.writes.length, 1);
});

test('并发修改场地和审批复用同一房间队列，审批不使用停用前的快照', async () => {
  const f = fixture();
  const { application: { id } } = await f.service.submitApplication(slot, user);
  const entered = Promise.withResolvers(), resume = Promise.withResolvers();
  const administrator = f.createService({ client: { ...f.client, async updateRow(...args) {
    entered.resolve();
    await resume.promise;
    return f.client.updateRow(...args);
  } } });
  const disabled = administrator.updateRoom(slot.roomId, { status: '停用' });
  await entered.promise;
  const reviewed = assert.rejects(f.service.reviewApplication(id, { approve: true }), /停用/);
  await new Promise(resolve => setImmediate(resolve));
  resume.resolve();
  await Promise.all([disabled, reviewed]);
  assert.equal(f.tables[VENUE_APPLICATION_TABLE][0].状态, '待审批');
});

test('审批与取消串行重读，拒绝终态不能被稍后的本人取消覆盖', async () => {
  const f = fixture();
  const { application: { id } } = await f.service.submitApplication(slot, user);
  const [first, second] = await Promise.allSettled([
    f.service.reviewApplication(id, { approve: false, reason: '场地维修' }),
    f.createService().cancelApplication(id, user.id),
  ]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.reason.statusCode, 409);
  assert.equal(f.tables[VENUE_APPLICATION_TABLE][0].状态, '审批不通过');
});

test('写入已落库但回执丢失时回读核对，重放沿用持久化结果且请求不能改内容', async () => {
  const f = fixture();
  const service = f.createService({ actorId: 'manager', client: {
    async appendRow(...args) { await f.client.appendRow(...args); throw new Error('lost response'); },
    async updateRow(...args) { await f.client.updateRow(...args); throw new Error('lost response'); },
    async getRow(table, id) { return structuredClone(f.tables[table].find(row => row._id === id)); },
  } });
  const create = { name: '新增场地', requestId: 'creation-1' };
  const room = await service.createRoom(create);
  assert.equal((await service.createRoom(create)).room.id, room.room.id);
  await assert.rejects(service.createRoom({ ...create, name: '其他场地' }), { code: 'venue_request_conflict' });
  const input = { ...slot, requestId: 'submission-1' };
  const { application } = await service.submitApplication(input, user);
  await service.reviewApplication(application.id, { approve: true });
  const replay = await f.createService().submitApplication(input, { ...user, realName: '改名' });
  assert.equal(replay.replayed, true);
  assert.equal(replay.application.id, application.id);
  assert.equal(replay.application.status, '审批通过');
  await assert.rejects(service.submitApplication({ ...input, roomId: room.room.id }, user), { code: 'venue_request_conflict' });
  assert.equal(f.writes.length, 3);
});

test('没有持久化、部分持久化、缺表或数据不完整都不得报告成功', async () => {
  const f = fixture();
  const silent = f.createService({ client: { ...f.client, appendRow: async () => ({ _id: 'never-created' }), updateRow: async () => ({ success: true }) } });
  await assert.rejects(silent.submitApplication(slot, user), { code: 'venue_write_unconfirmed' });
  await assert.rejects(silent.updateRoom('room-a', { status: '停用' }), { code: 'venue_write_unconfirmed' });
  const missing = f.createService({ client: { ...f.client, getMetadata: async () => ({ tables: [] }) } });
  await assert.rejects(missing.createRoom({ name: '测试' }), { code: 'venue_not_ready' });
  const incomplete = f.createService({ listRows: async table => Object.assign(structuredClone(f.tables[table]), { readMeta: { total: 900 } }) });
  await assert.rejects(incomplete.submitApplication(slot, user), { code: 'incomplete_operational_data' });
  assert.equal(f.writes.length, 0);
  const partial = f.createService({ client: { ...f.client, appendRow: (table, row) => f.client.appendRow(table, { ...row, 申请人账号: '' }) } });
  await assert.rejects(partial.submitApplication(slot, user), { code: 'venue_write_unconfirmed' });
});

function routes(f) {
  const audits = [], limit = [];
  async function call(path, { actor = user, username = 'member-a', method = 'GET', body = {}, csrf = true } = {}) {
    const req = { method }, res = {}, session = username ? { username } : null;
    const json = (_, status, data) => Object.assign(res, { status, data });
    const signedIn = () => {
      if (!session) json(res, 401, {});
      return session;
    };
    const checkCsrf = () => {
      if (!csrf) json(res, 403, {});
      return csrf;
    };
    const management = !path.startsWith('/api/public/');
    const ctx = {
      actorFor: () => actor, json, readJson: async () => structuredClone(body),
      requirePortalSession: signedIn, requirePortalWrite: () => signedIn() && checkCsrf() && session,
      requireConsoleAccess: (_req, _res, scope) => { assert.equal(scope, 'materials'); return signedIn(); },
      requireCsrf: checkCsrf, enforceLimit: (...args) => limit.push(args),
      recordAudit: (...args) => audits.push(args), audit: (...args) => audits.push(args),
      venue: management ? () => f.service : f.service,
    };
    const handler = management ? venueManagementRoutes : venuePublicRoutes;
    const handled = await handler(req, res, new URL(path, 'http://localhost'), ctx);
    return handled === false ? false : res;
  }
  return { call, audits, limit };
}
const submitPath = '/api/public/venues/room-a/applications';
const ownPath = '/api/public/venues/my-applications';

test('本人申请以稳定账号归属，改名后仍可见；同名他人不可见、不可取消且不暴露冲突用途', async () => {
  const f = fixture(), { call, audits, limit } = routes(f);
  const body = { ...slot, requestId: 'same-submission' };
  const created = await call(submitPath, { method: 'POST', body });
  assert.equal(created.status, 201);
  const { id } = created.data.application;
  const rename = { actor: { ...user, realName: '新名称' }, username: 'renamed' };
  const self = await call(ownPath, rename);
  assert.equal(self.data.total, 1);
  assert.equal(self.data.applications[0].id, id);
  assert.equal((await call(submitPath, { ...rename, method: 'POST', body })).status, 200);
  assert.equal(audits.length, 1);
  assert.equal(limit[0].at(-1), user.id);
  const other = { actor: { ...user, id: 'account-B' } };
  const hidden = await call(ownPath + '?q=' + encodeURIComponent(slot.purpose), other);
  assert.deepEqual(hidden.data, { ok: true, applications: [], total: 0 });
  const cancelPath = '/api/public/venues/applications/' + id + '/cancel';
  await assert.rejects(call(cancelPath, { ...other, method: 'POST' }), { statusCode: 403 });
  await assert.rejects(f.service.cancelApplication(id, ''), { statusCode: 403 });
  await assert.rejects(call(submitPath, { ...other, method: 'POST', body }),
    e => e.statusCode === 409 && !e.message.includes(slot.purpose) && !e.message.includes(user.realName));
  const publicRooms = await call('/api/public/venues', { username: null });
  assert.equal(publicRooms.data.rooms.length, 1);
  assert.doesNotMatch(JSON.stringify(publicRooms.data), /合成培训|合成甲|account-A/);
  assert.equal((await call(cancelPath, { ...rename, method: 'POST' })).data.application.status, '已取消');
});

test('场地接口校验本人会话、管理范围和 CSRF，未授权不写入；合法管理操作可完成审批', async () => {
  const f = fixture(), { call } = routes(f);
  const admin = { ...user, canReview: true };
  assert.equal((await call(ownPath, { username: null })).status, 401);
  assert.equal((await call(ownPath, { actor: null })).status, 403);
  assert.equal((await call(submitPath, { method: 'POST', body: slot, csrf: false })).status, 403);
  assert.equal((await call(submitPath, { method: 'POST', body: slot, actor: { id: '' } })).status, 403);
  await assert.rejects(call(submitPath, { method: 'POST', body: { ...slot, applicantAccount: 'other' } }), { statusCode: 400 });
  assert.equal((await call('/api/venues/applications')).status, 403);
  assert.equal((await call('/api/venues/rooms', { actor: admin, method: 'POST', body: { name: 'X' }, csrf: false })).status, 403);
  assert.equal(await call('/api/venues-missing'), false);
  assert.equal(await call('/api/public/venues-missing'), false);
  assert.equal(f.writes.length, 0);
  const result = await call(submitPath, { method: 'POST', body: slot });
  const path = '/api/venues/applications/' + result.data.application.id + '/review';
  const approved = await call(path, { actor: admin, method: 'POST', body: { approve: true } });
  assert.equal(approved.data.application.status, '审批通过');
  assert.equal((await call('/api/venues/calendar', { actor: admin })).data.bookings.length, 1);
  assert.equal((await call('/api/venues?view=workspace', { actor: admin })).data.applications[0].occupying, true);
  assert.equal((await call('/api/venues?view=workspace')).status, 403);
  assert.equal((await call('/api/public/venues?view=workspace')).data.applications, undefined);
  assert.equal((await call('/api/venues/applications?status=' + encodeURIComponent('审批通过'), { actor: admin })).data.total, 1);
});
