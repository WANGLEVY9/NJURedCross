import assert from 'node:assert/strict';
import { StatementSync } from 'node:sqlite';
import test from 'node:test';
import { createActivityLifecycleStore } from '../lib/events/activity-lifecycle-store.js';
import { BLOOD_POINTS, BLOOD_SHIFTS, workflowConfig } from '../lib/events/blood-roster.js';
import { BLOOD_SOURCE_TABLE, generatedBloodEvents } from '../lib/events/blood-source.js';
import { createBloodWeekStore } from '../lib/events/blood-week-store.js';
import { attachOrdinaryControls } from '../lib/events/ordinary-groups.js';
import { projectWorkflowEvents } from '../lib/events/public-workflow.js';
import { publicWorkflowEvents } from '../lib/events/public-workflow-events.js';
import { createWorkflow, WF, workflowApprovalHash, workflowEventApproved } from '../lib/events/workflow.js';
import { invalidateDisplayReads, withDisplayReads } from '../lib/http/display-reads.js';
import { withRequestBudget } from '../lib/http/request-budget.js';

const now = Date.parse('2030-01-01T00:00:00+08:00');
function shift(date, i = 0) {
  return {
    _id: date + '-' + i, 日期: date, 点位: BLOOD_POINTS[i % 4], 活动时间: BLOOD_SHIFTS[Math.floor(i / 4)], 周次: 4,
  };
}
const session = row => JSON.stringify(['blood-session', BLOOD_SOURCE_TABLE, [row.日期, row.点位, row.活动时间].join('|')]);
function fixture(t, source, events = [], registrations = []) {
  const state = createActivityLifecycleStore(), weeks = createBloodWeekStore();
  t.after(() => { state.close(); weeks.close(); });
  const calls = [];
  const base = {
    async listRows(name, _view, _sort, _desc, start, limit) {
      calls.push(name);
      const rows = name === BLOOD_SOURCE_TABLE ? source : name === WF.events ? events : name === WF.registrations ? registrations : [];
      return rows.slice(start, start + limit);
    },
    async query() {
      calls.push(WF.registrations);
      return registrations.filter(row => ['待筛选', '已确认', '已签到'].includes(row.报名状态));
    },
  };
  const flow = createWorkflow(base, {
    now: () => now, bloodSourceTable: BLOOD_SOURCE_TABLE, activityLifecycleStore: state, bloodWeekStore: weeks,
  });
  const read = () => flow.publicRead({ catalogueOnly: true });
  return { state, weeks, calls, read, display: () => withDisplayReads(read), management: () => withDisplayReads(() => flow.overview()) };
}

test('blood seats use one registration snapshot when management and public views warm in either order', async t => {
  for (const publicFirst of [false, true]) for (const activeFirst of [false, true]) {
    const source = [{ ...shift('2030-01-07'), 网站报名ID: 'X', 报名结果: '成功' }, { ...shift('2030-01-07'), _id: 'spare' }];
    const id = generatedBloodEvents(source, now)[0].活动ID;
    const booking = { _id: 'row', 报名ID: 'X', 活动ID: id, 报名状态: activeFirst ? '已确认' : '已撤回' };
    const { display, management, calls } = fixture(t, source, [], [booking]);
    const [warm, next] = publicFirst ? [display, management] : [management, display];
    const check = (data, active) => {
      assert.equal(workflowConfig(data.events[0]).sourceOccupied, active ? 0 : 1);
      const [project] = projectWorkflowEvents(data.events, data.registrations, now);
      assert.equal(project.confirmed, active ? 1 : 0);
      assert.equal(project.remaining, 1);
      assert.equal(publicWorkflowEvents(data, now)[0].remaining, 1);
    };
    check(await warm(), activeFirst);
    // The source seat remains occupied while another client updates the website row.
    booking.报名状态 = activeFirst ? '已撤回' : '已确认';
    check(await next(), !activeFirst);
    check(await next(), !activeFirst);
    assert.equal(calls.filter(name => name === WF.registrations).length, 2);
    assert.equal(calls.filter(name => name === BLOOD_SOURCE_TABLE).length, 1);
    assert.equal(calls.filter(name => name === WF.events).length, 1);
    invalidateDisplayReads([WF.registrations]);
    check(await warm(), !activeFirst);
  }
});

test('hundreds of shifts read bounded batches and keep decisions on both sides of a batch boundary', async t => {
  const source = Array.from({ length: 38 }, (_, day) => {
    const date = new Date(Date.UTC(2030, 0, 7 + day)).toISOString().slice(0, 10);
    return Array.from({ length: 8 }, (_, i) => shift(date, i));
  }).flat();
  const { state, read, calls } = fixture(t, source);
  state.setStopPoints([255, 256, 302].map(i => ({ key: session(source[i]), receipt: { reason: 'stop-' + i } })));
  state.setRegistrationMany([session(source[3]), session(source[303])], { enabled: false });
  const get = t.mock.method(StatementSync.prototype, 'get');
  const all = t.mock.method(StatementSync.prototype, 'all');
  const { events } = await read();
  assert.equal(events.length, 304);
  assert.ok(all.mock.callCount() + get.mock.callCount() <= 16);
  assert.ok(all.mock.calls.every(call => call.arguments.length <= 256));
  assert.deepEqual(calls.sort(), [WF.events, WF.registrations, BLOOD_SOURCE_TABLE].sort());
  for (const [i, row] of events.entries()) {
    assert.equal(row.状态, [255, 256, 302].includes(i) ? '停点' : [3, 303].includes(i) ? '进行中' : '报名中');
    if (row.状态 === '停点') assert.equal(row.停点说明, 'stop-' + i);
    assert.equal(workflowEventApproved(row), true);
  }
});

test('month, week and session overrides stay distinct and a later write changes the next read', async t => {
  const source = ['2030-01-31', '2030-02-01', '2030-02-02'].map(date => shift(date));
  const { state, weeks, display } = fixture(t, source);
  const key = 'blood:2030-01-28';
  state.setRegistration('blood:2030-02', { enabled: false, revision: 0 });
  state.setRegistration(session(source[2]), { enabled: true, defaultEnabled: false, revision: 0 });
  const first = await display();
  assert.deepEqual(first.events.map(row => row.状态), ['报名中', '进行中', '报名中']);
  assert.equal(workflowConfig(first.events[2]).sourceProjectRegistration.enabled, false);
  state.setRegistration(key, { enabled: true, defaultEnabled: false, revision: 0 });
  state.setContact(key, { notes: 'internal-contact' });
  state.setStopPoints([{ key: session(source[0]), receipt: { reason: 'internal-stop' } }]);
  weeks.setSchedule(key, '2030-01-20T09:00:00+08:00');
  invalidateDisplayReads([BLOOD_SOURCE_TABLE]);
  const updated = await display();
  assert.deepEqual(updated.events.map(row => row.状态), ['停点', '报名中', '报名中']);
  assert.equal(workflowConfig(updated.events[1]).registrationContact.notes, 'internal-contact');
  assert.deepEqual(publicWorkflowEvents(updated, now), []);
  const listed = publicWorkflowEvents(updated, Date.parse('2030-01-21'));
  assert.equal(listed.length, 2);
  assert.doesNotMatch(JSON.stringify(listed), /internal-/);
  assert.equal(first.events[1].状态, '进行中');
});

test('shared display rows recheck corrections without leaking mutable absence data or private details', async t => {
  const source = [shift('2030-02-04'), shift('2030-02-05'), shift('2030-02-11')];
  const { state, calls, display } = fixture(t, source);
  const key = 'blood:2030-02-04';
  const first = await display();
  state.setInformation(key, { name: '合成更正', notice: '合成通知', qqGroup: 'internal-number' });
  state.setInformation(key + ':hours-progress', { started: true });
  state.setInformation(key + ':absences', { rows: { id: { reason: 'internal-absence' } } });
  const result = await display();
  const [a, b, c] = result.events;
  assert.equal(calls.length, 3);
  assert.equal(a.活动名称, '合成更正');
  assert.ok(result.events.every(workflowEventApproved));
  assert.deepEqual(result.events.map(row => row.bloodHoursReview), [true, true, false]);
  a.bloodAbsences.id.reason = 'changed';
  assert.equal(b.bloodAbsences.id.reason, 'internal-absence');
  assert.deepEqual(first.events[0].bloodAbsences, {});
  assert.deepEqual(c.bloodAbsences, {});
  const views = [publicWorkflowEvents(result, now), projectWorkflowEvents(result.events, [], now)];
  assert.doesNotMatch(JSON.stringify(views), /internal-|changed/);
  assert.equal((await display()).events[0].bloodAbsences.id.reason, 'internal-absence');
});

test('ending or recycling a project marks its whole scope once and keeps independent projects visible', async t => {
  const source = [shift('2030-02-04'), shift('2030-02-05'), shift('2030-02-11')];
  const row = (id, groupId, action) => ({
    _id: id, 活动ID: id, 状态: '报名中', 活动名称: '同名',
    报名页配置: JSON.stringify({ ordinary: { groupId }, ...(action && { workspaceRemoval: { action } }) }),
  });
  const { state, read } = fixture(t, source, [
    row('one', 'same', 'recycle'), row('two', 'same', 'end'), row('three', 'same'), row('four', 'other'),
  ]);
  state.save('blood:2030-02-04', { action: 'end' });
  const result = await read();
  assert.deepEqual(result.events.map(event => event.状态), ['已删除', '已删除', '已删除', '报名中', '已归档', '已归档', '报名中']);
  assert.equal(publicWorkflowEvents(result, now).length, 1);
});

test('ordinary sessions index groups in one pass and reject duplicate or missing controls', () => {
  let visits = 0;
  const group = id => ({ get 活动组ID() { visits++; return id; }, 状态: '已发布', 报名开关: '开放', 活动名称: id });
  const groups = [group('one'), group('dup'), group('dup'), group('dup')];
  const sessions = ['one', 'dup', 'missing', 'one'].map(groupId => ({
    报名页配置: JSON.stringify({ ordinary: { groupId } }),
  }));
  const [a, b, c, d] = attachOrdinaryControls(sessions, groups);
  assert.equal(visits, groups.length);
  assert.equal(a.registrationControl.enabled, true);
  assert.deepEqual(d.registrationControl, a.registrationControl);
  assert.deepEqual(b.relationshipIssueCodes, ['duplicate_group_row']);
  assert.deepEqual(c.relationshipIssueCodes, ['group_record_missing']);
  assert.equal(b.registrationControl, undefined);
  assert.equal(c.registrationControl, undefined);
});

test('scheduled sessions keep weekly archive and absence decisions scoped to approved rows', async t => {
  const stored = Array.from({ length: 80 }, (_, i) => {
    const week = i < 40 ? '2030-02-04' : '2030-02-11';
    const row = {
      _id: 'shift-' + i, 活动ID: 'activity-' + i, 状态: '报名中', 申请版本: 1, 批准版本: 1,
      报名页配置: JSON.stringify({ special: { v: 1, type: 'schedule', week, rootId: 'project' } }),
    };
    row.批准摘要 = workflowApprovalHash(row);
    return row;
  });
  stored[0].申请版本 = 2;
  const { state, read } = fixture(t, [], stored);
  const key = 'schedule:project:2030-02-04';
  state.save(key + ':hours-archive', { reference: 'archived' });
  state.setInformation(key + ':absences', { rows: { private: true } });
  const get = t.mock.method(StatementSync.prototype, 'get');
  const all = t.mock.method(StatementSync.prototype, 'all');
  const { events } = await read();
  assert.ok(get.mock.callCount() + all.mock.callCount() <= 5);
  assert.equal(events.filter(row => row.状态 === '已结束').length, 39);
  assert.equal(workflowEventApproved(events[0]), false);
  assert.ok(events.slice(1).every(workflowEventApproved));
  assert.equal(workflowConfig(events[1]).bloodWeekArchive.reference, 'archived');
  assert.equal(events[1].bloodAbsences.private, true);
  assert.deepEqual(events[40].bloodAbsences, {});
});

test('historical shifts still verify the archive and skip duplicate rows already in the live roster', async t => {
  const source = [shift('2030-02-04'), shift('2030-02-05'), shift('2030-02-06')];
  const { state, read } = fixture(t, source.slice(0, 1));
  const frozen = generatedBloodEvents(source, now);
  const key = 'blood:2030-02-04', eventId = frozen[0]._id;
  const reference = state.saveFinalHoursState(eventId, { events: [...frozen, frozen[2]] });
  state.save(key + ':hours-archive', { eventId, reference });
  state.save(key + ':restoration', { action: 'end' });
  const { events } = await read();
  assert.deepEqual(events.map(row => row._id), [frozen[1]._id, frozen[2]._id, frozen[0]._id]);
  assert.ok(events.every(row => row.状态 === '已结束' && workflowConfig(row).workspaceRestoration.action === 'end'));
  assert.ok(events.every(row => workflowConfig(row).bloodWeekArchive.reference === reference));
  state.save('blood:2030-02-11:hours-archive', { eventId: 'missing', reference: 'unavailable' });
  await assert.rejects(read(), { statusCode: 503 });
});

test('a failed batch rejects the projection, retries cleanly and respects a cancelled request', async t => {
  const { state, display, read } = fixture(t, [shift('2030-01-31')]);
  t.mock.method(state, 'bloodDecisions', () => { throw new Error('unavailable'); }, { times: 1 });
  await assert.rejects(display(), /unavailable/);
  assert.equal((await display()).events.length, 1);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(withRequestBudget(read, { signal: controller.signal }), { code: 'external_request_cancelled' });
});
