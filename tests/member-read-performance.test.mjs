import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attendanceRequests } from '../lib/events/attendance-request-store.js';
import { workflowRoutes } from '../lib/events/workflow-api.js';
import { createWorkflow } from '../lib/events/workflow.js';
import { memberOverview } from '../lib/events/member-overview.js';

const originalPath = process.env.ATTENDANCE_REQUEST_DB;
let db;
before(async () => {
  // A failed first open must not poison the singleton. This path has a file as its parent.
  process.env.ATTENDANCE_REQUEST_DB = join(fileURLToPath(import.meta.url), 'not-a-db');
  await assert.rejects(attendanceRequests());
  process.env.ATTENDANCE_REQUEST_DB = ':memory:';
  const stores = await Promise.all(Array.from({ length: 12 }, () => attendanceRequests()));
  db = stores[0];
  assert.equal(new Set(stores).size, 1);
});
after(() => {
  db?.close();
  if (originalPath === undefined) delete process.env.ATTENDANCE_REQUEST_DB;
  else process.env.ATTENDANCE_REQUEST_DB = originalPath;
});

const member = suffix => ({ accountId: 'member-' + suffix, realName: '合成' + suffix, studentId: 'test-' + suffix, emailVerified: true });
const a = member('a'), b = member('b');
const activity = (id, config = {}) => ({
  _id: 'event-' + id, 活动ID: id, 活动名称: '合成活动' + id, 报名日期: '2099-01-02',
  状态: '报名中', 报名页配置: JSON.stringify(config),
});
const registration = (account, id) => ({
  _id: 'row-' + id, 报名ID: 'code-' + id, 活动ID: id, 账号ID: account.accountId,
  姓名: account.realName, 学号: account.studentId, 报名状态: '已确认',
});
const data = () => ({
  events: [activity('a'), activity('b')], registrations: [registration(a, 'a'), registration(b, 'b')],
  ledger: [], profiles: [],
});
const extra = { platformHours: null, hoursUnavailable: false };
function read(account, workflow, getVolunteerPlatformHours) {
  const context = {
    requirePortalSession: () => ({ username: 'synthetic' }), getAccount: async () => account,
    getWorkflow: async () => workflow, json: (_res, status, body) => ({ status, body }),
    getVolunteerPlatformHours,
  };
  return workflowRoutes({ method: 'GET', headers: { host: 'localhost' } }, null,
    new URL('http://localhost/api/portal/workflow/me'), context);
}

test('the attendance lookup uses an account/time index without a temporary sort', () => {
  const sql = 'SELECT * FROM attendance_requests WHERE account_id = ? ORDER BY created_at DESC';
  const plan = db.db.prepare('EXPLAIN QUERY PLAN ' + sql).all(a.accountId).map(step => step.detail).join('\n');
  assert.match(plan, /SEARCH attendance_requests USING INDEX attendance_requests_account_created_idx/);
  assert.doesNotMatch(plan, /TEMP B-TREE/);
});

test('no private reads begin for a missing account', async () => {
  let calls = 0;
  const result = await read({}, { memberRead() { calls++; } }, () => { calls++; });
  assert.equal(result.status, 403);
  assert.equal(calls, 0);
});

test('independent hours and workflow reads overlap only after account validation', async () => {
  const gate = Promise.withResolvers();
  const started = [];
  const request = read(a, {
    async memberRead() { started.push('registration'); await gate.promise; return data(); },
  }, async who => { started.push(who.accountId); await gate.promise; return { total: 18 }; });
  await nextTurn();
  const beforeRelease = started.slice();
  gate.resolve();
  const { status, body } = await request;
  assert.deepEqual(beforeRelease.sort(), ['member-a', 'registration']);
  assert.equal(status, 200);
  assert.deepEqual(body.platformHours, { total: 18 });
  assert.equal(body.hoursUnavailable, false);
});

test('optional hours failure is isolated; a mandatory failure keeps the safe diagnostic stage', async () => {
  const normal = await read(a, { memberRead: data });
  const failed = await read(a, { memberRead: data }, () => { throw Object.assign(Error('private'), { statusCode: 504 }); });
  assert.deepEqual(failed.body, { ...normal.body, hoursUnavailable: true });
  await assert.rejects(read(a, { memberRead() { throw Error('secret value'); } }, async () => null), e =>
    e.code === 'workflow_member_data_failed' && !e.message.includes('secret'));
});

test('parallel member requests isolate profiles, requests, ledger, event lists and hours', async () => {
  const rows = data();
  for (const [i, who] of [a, b].entries()) {
    rows.profiles.push({ 账号ID: who.accountId, 明细摘要: 'hours-v2:summary', 志愿时长: i + 6, 培训时长: 1, 交通时长: 2 });
    rows.ledger.push({ 账号ID: who.accountId, 服务时长: i + 2, 交通时长: 0, 培训时长: 0 });
    for (const day of [1, 3, 2]) db.submit({
      registrationCode: who.accountId + day, accountId: who.accountId, reason: '补签' + day, now: '2026-01-0' + day,
    });
  }
  const responses = await Promise.all([a, b].map(who =>
    read(who, { memberRead: () => rows }, async user => { await nextTurn(); return user.accountId; })));
  for (const [i, who] of [a, b].entries()) {
    const { body } = responses[i];
    assert.deepEqual(body.attendanceRequests.map(row => row.registration_code), [3, 2, 1].map(d => who.accountId + d));
    assert.deepEqual(body.registrations.map(row => row.code), [rows.registrations[i].报名ID]);
    assert.deepEqual(body.events.map(row => row.activityId), [rows.events[i].活动ID]);
    assert.equal(body.platformHours, who.accountId);
    assert.equal(body.profile.serviceHours, i + 3);
    assert.deepEqual(body.ledger.map(row => row.serviceHours), [i + 2]);
    assert.ok(!JSON.stringify(body).includes([b, a][i].accountId));
  }
});

test('source aliases retain first match, with manual verification and published results only', () => {
  const manual = { ...registration(a, 'manual'), 账号ID: 'manual:' + a.studentId };
  const rows = {
    ...data(),
    events: [
      { ...activity('a'), rosterState: { phase: 'publishing' } },
      { ...activity('a'), 活动名称: 'duplicate name' },
      activity('parent', { sourceActivityIds: ['a'] }), activity('second', { sourceActivityIds: ['a'] }),
      activity('manual'), activity('secret', { special: { v: 1, type: 'component-donation' } }),
    ],
    registrations: [
      { ...registration(a, 'a'), 处理说明: 'draft' }, manual, registration(a, 'secret'),
      { ...manual, 姓名: b.realName }, { ...manual, 学号: b.studentId }, registration(a, 'removed'),
    ],
  };
  const project = who => memberOverview(who, {}, rows, [], extra);
  const result = project(a);
  assert.deepEqual(result.registrations.map(row => row.eventId), ['event-parent', 'event-manual', '']);
  assert.equal(result.registrations[0].eventName, '合成活动a');
  assert.equal(result.registrations[0].status, '待筛选');
  assert.equal(result.registrations[0].reason, '');
  assert.equal(result.registrations[1].leaveAllowed, false);
  assert.equal(result.registrations[1].attendanceOpen, false);
  assert.deepEqual(project({ ...a, emailVerified: false }).registrations.map(row => row.code), ['code-a', 'code-removed']);
});

test('review locks apply to project siblings only and new evidence is visible on the next read', () => {
  const group = { ordinary: { groupId: 'project' } };
  const rows = {
    ...data(),
    events: [activity('a', group), activity('other', { ...group, runningReview: { status: 'submitted' } }), activity('b')],
    registrations: [registration(a, 'a'), registration(a, 'b')],
  };
  const workflow = createWorkflow({}, { now: () => Date.parse('2099-01-02T12:00:00+08:00') });
  const render = () => memberOverview(a, workflow, rows, [], extra);
  const result = render();
  assert.deepEqual(result.registrations.map(row => row.leaveAllowed), [false, true]);
  assert.deepEqual(result.registrations.map(row => row.attendanceOpen), [false, true]);
  rows.ledger.push({ 账号ID: a.accountId, 报名行ID: 'row-b', 幂等键: 'RUNNING:row-b' });
  assert.equal(render().registrations[1].leaveAllowed, false);
  assert.deepEqual(render().ledger, []);
});

test('activity config reads grow with rows, not the product of events and registrations', () => {
  let reads = 0;
  const rows = {
    ...data(),
    events: Array.from({ length: 500 }, (_, i) => ({
      ...activity(String(i)), get 报名页配置() { reads++; return '{}'; },
    })),
    registrations: Array.from({ length: 50 }, (_, i) => registration(a, String(499 - i))),
  };
  const result = memberOverview(a, { attendanceOpen: () => false }, rows, [], extra);
  assert.equal(result.registrations.length, 50);
  assert.ok(reads < 5 * rows.events.length, 'excess config reads: ' + reads);
});

test('indexed evidence exactly matches full ledger checks, including conflicts and old archives', () => {
  const workflow = createWorkflow({});
  const own = registration(a, 'a');
  const other = registration(b, 'b');
  const line = {
    ...own, 报名行ID: own._id, 幂等键: 'SERVICE:' + own._id,
    状态: '已批准', 服务时长: 2, 培训时长: 1, 交通时长: 0,
  };
  const archive = {
    status: 'exported', exportedAt: '2026-01-01T10:00:00Z',
    rows: [{ id: own._id, name: own.姓名, studentId: own.学号, serviceHours: 2, trainingHours: 1, travelHours: 0, decision: 'pass' }],
  };
  const final = { ...line, 幂等键: 'FINAL:' + own._id, 备注: JSON.stringify({ v: 2, d: 'pass' }) };
  for (const ledger of [
    [], [line], [line, { ...line }], [{ ...line, 账号ID: b.accountId }], [{ ...line, 学号: b.studentId }],
    [{ ...line, 幂等键: 'RUNNING:' + own._id }], [final, line],
    [{ ...final, 报名行ID: other._id }], [{ ...line, 报名行ID: other._id }, line],
    [{ ...final, 幂等键: 'FINAL:' + other._id }], [final, { ...final, 姓名: b.realName }],
  ]) {
    for (const finalHours of [undefined, archive, { ...archive, status: 'submitted' }]) {
      const rows = { ...data(), events: [activity('a', { finalHours })], ledger };
      const result = memberOverview(a, workflow, rows, [], extra).registrations[0];
      assert.deepEqual(result.hours, workflow.hoursProgress(own, ledger, rows.events));
      if (ledger.some(entry => entry.报名行ID === own._id)) assert.equal(result.leaveAllowed, false);
    }
  }
});

test('unrelated ledger lines are visited a bounded number of times for many personal registrations', () => {
  let reads = 0;
  const ids = Array.from({ length: 60 }, (_, i) => String(i));
  const rows = {
    events: ids.map(id => activity(id)), registrations: ids.map(id => registration(a, id)), profiles: [],
    ledger: Array.from({ length: 3000 }, (_, i) => ({
      账号ID: b.accountId,
      get 报名行ID() { reads++; return 'unrelated-' + i; },
      get 幂等键() { reads++; return 'SERVICE:unrelated-' + i; },
    })),
  };
  const result = memberOverview(a, createWorkflow({}), rows, [], extra);
  assert.equal(result.registrations.length, ids.length);
  assert.ok(reads <= rows.ledger.length * 3, 'ledger rescanned per registration: ' + reads);
});
