import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flexibleCapacity, activityRegistrationLimit } from '../src/activity-capacity.js';
import { REGISTRATION_STATUS_ITEMS, blocksRegistrationCutoff, registrationCapacity } from '../src/activity-registration.js';
import { eventResponsibleIds, canReviewActivityLeave } from '../src/activity-responsibility.js';
import { positionLeaveSummary } from '../src/activity-leave-attention.js';
import { FINAL_HOURS_COLUMNS, FINAL_HOURS_INSTRUCTIONS, finalTrainingHours } from '../src/activity-final-hours.js';
import { isActivityChangeSupported, activityChangePatch } from '../src/activity-change.js';
import * as nativeCapacity from '../../../public/app/shared/activity-capacity.js';
import * as nativeRegistration from '../../../public/app/shared/activity-registration.js';
import * as nativeResponsibility from '../../../public/app/shared/activity-responsibility.js';
import * as nativeLeave from '../../../public/app/shared/activity-leave-attention.js';
import * as nativeFinalHours from '../../../public/app/shared/activity-final-hours.js';
import * as nativeChange from '../../../public/app/shared/activity-change.js';

const config = (value) => JSON.stringify(value);

test('the six forwards are the native modules, not copies', () => {
  assert.equal(flexibleCapacity, nativeCapacity.flexibleCapacity);
  assert.equal(activityRegistrationLimit, nativeCapacity.activityRegistrationLimit);
  assert.equal(registrationCapacity, nativeRegistration.registrationCapacity);
  assert.equal(blocksRegistrationCutoff, nativeRegistration.blocksRegistrationCutoff);
  assert.equal(REGISTRATION_STATUS_ITEMS, nativeRegistration.REGISTRATION_STATUS_ITEMS);
  assert.equal(eventResponsibleIds, nativeResponsibility.eventResponsibleIds);
  assert.equal(canReviewActivityLeave, nativeResponsibility.canReviewActivityLeave);
  assert.equal(positionLeaveSummary, nativeLeave.positionLeaveSummary);
  assert.equal(FINAL_HOURS_COLUMNS, nativeFinalHours.FINAL_HOURS_COLUMNS);
  assert.equal(FINAL_HOURS_INSTRUCTIONS, nativeFinalHours.FINAL_HOURS_INSTRUCTIONS);
  assert.equal(finalTrainingHours, nativeFinalHours.finalTrainingHours);
  assert.equal(isActivityChangeSupported, nativeChange.isActivityChangeSupported);
  assert.equal(activityChangePatch, nativeChange.activityChangePatch);
});

test('flexibleCapacity accepts 0–10 and rejects everything else with a 400 code', () => {
  assert.equal(flexibleCapacity(undefined), 0);
  assert.equal(flexibleCapacity(''), 0);
  assert.equal(flexibleCapacity('3'), 3);
  assert.equal(flexibleCapacity(10), 10);
  for (const bad of ['11', '-1', '1.5', 'abc']) {
    assert.throws(() => flexibleCapacity(bad), (error) => error.code === 'activity_capacity_invalid' && error.statusCode === 400);
  }
});

test('the booking limit widens only for approved flexibility', () => {
  const event = { 容量: '20' };
  assert.equal(activityRegistrationLimit(event, {}), 20);
  assert.equal(activityRegistrationLimit(event, { flexibleCapacity: '2' }), 22);
  assert.equal(activityRegistrationLimit({ ...event, 报名页配置: config({ flexibleCapacity: '1' }) }), 21);
  assert.equal(activityRegistrationLimit(event, { approval: { mode: 'workspace-regional' }, registrationLimit: 5 }), 20);
  assert.equal(activityRegistrationLimit(event, { registrationLimit: 5 }), 5);
  assert.equal(activityRegistrationLimit(event, { bookingMode: 'grouped', registrationLimit: 7 }), 7);
  assert.equal(
    activityRegistrationLimit(event, {
      bookingMode: 'grouped',
      positionPlan: { positions: [{ capacity: '5', flexibleCapacity: '1' }, { capacity: '3' }] },
    }),
    9,
  );
});

test('signup cutoff accepts resolved rows and keeps every pending leave or unknown state blocking', () => {
  for (const 报名状态 of ['已确认', '已签到', '未入选', '已请假', '已撤回', '已取消']) {
    assert.equal(blocksRegistrationCutoff({ 报名状态 }), false);
    assert.equal(blocksRegistrationCutoff({ 报名状态, 请假状态: '待审批' }), true);
  }
  for (const 报名状态 of ['待筛选', '候补', '未知', '', undefined]) {
    assert.equal(blocksRegistrationCutoff({ 报名状态 }), true);
  }
});

test('registrationCapacity counts only live statuses and honours source occupancy', () => {
  const event = { 活动ID: 'A', 状态: '报名中', 容量: '2' };
  const rows = [
    { 活动ID: 'A', 报名状态: '待筛选' },
    { 活动ID: 'A', 报名状态: '已确认' },
    { 活动ID: 'A', 报名状态: '未入选' },
    { 活动ID: 'B', 报名状态: '已确认' },
  ];
  assert.deepEqual(registrationCapacity(event, rows), { capacity: 2, occupied: 2, full: true });
  assert.equal(registrationCapacity({ ...event, 状态: '进行中' }, rows).full, false);
  const sourced = { ...event, 容量: '3', 报名页配置: config({ sourceActivityIds: ['B'], sourceOccupied: 1 }) };
  assert.deepEqual(registrationCapacity(sourced, rows), { capacity: 3, occupied: 4, full: true });
  assert.deepEqual(registrationCapacity({ ...event, 报名页配置: '{broken' }, rows), { full: false, occupied: 0, capacity: 0 });
});

test('ownership ids are deduped and shape-checked', () => {
  const event = {
    负责人账号ID: 'owner-1',
    报名页配置: config({ coOwners: ['owner-1', 'owner_2', 'bad id', '', 7] }),
  };
  assert.deepEqual(eventResponsibleIds(event), ['owner-1', 'owner_2']);
});

test('server registration authority outranks the local role', () => {
  const event = { 负责人账号ID: 'owner-1', 报名页配置: '{}' };
  assert.equal(canReviewActivityLeave({ ...event, approvalAccess: { canManageRegistration: false } }, { role: 'super_admin' }), false);
  assert.equal(canReviewActivityLeave({ ...event, approvalAccess: { canManageRegistration: true } }, {}), true);
  assert.equal(canReviewActivityLeave(event, { role: 'super_admin' }), true);
  assert.equal(canReviewActivityLeave(event, { accountId: 'owner-1' }), true);
  assert.equal(canReviewActivityLeave(event, { username: 'someone-else' }), false);
});

test('leave attention drops rows owned by two positions', () => {
  const data = {
    events: [
      { 活动ID: 'P1', 报名页配置: config({ sourceActivityIds: ['S'] }) },
      { 活动ID: 'P2', 报名页配置: config({ sourceActivityIds: ['S'] }) },
      { 活动ID: 'P3', 报名页配置: config({ bookingMode: 'grouped' }) },
    ],
    registrations: [
      { _id: 'r1', 活动ID: 'P1', 报名状态: '已确认', 请假状态: '待审批' },
      { _id: 'r2', 活动ID: 'S', 报名状态: '已确认', 请假状态: '待审批' },
      { _id: 'r3', 活动ID: 'P1', 报名状态: '未入选', 请假状态: '待审批' },
      { _id: 'r4', 活动ID: 'P1', 报名状态: '已确认', 请假状态: '已批准' },
    ],
    ledger: [],
  };
  const summary = positionLeaveSummary(data);
  assert.deepEqual([...summary.keys()], ['P1', 'P2']);
  assert.equal(summary.get('P1').pending, 1);
  assert.equal(summary.get('P1').rows.length, 3);
  assert.equal(summary.get('P2').rows.length, 0);
});

test('the final hours table keeps columns and instructions aligned', () => {
  assert.equal(FINAL_HOURS_COLUMNS.length, 11);
  assert.equal(FINAL_HOURS_INSTRUCTIONS.length, FINAL_HOURS_COLUMNS.length);
  assert.deepEqual(FINAL_HOURS_COLUMNS[0], ['index', '分工时长表']);
  assert.equal(finalTrainingHours(0.4), 0);
  assert.equal(finalTrainingHours(0.5), 1);
  assert.equal(finalTrainingHours('2.4'), 2);
});

test('in-place edits are refused for grouped, blood and scheduled activities', () => {
  const plain = { 状态: '报名中', 报名页配置: '{}' };
  assert.equal(isActivityChangeSupported(plain), true);
  assert.equal(isActivityChangeSupported({ ...plain, 报名页配置: config({ positionPlan: {} }) }), false);
  assert.equal(isActivityChangeSupported({ ...plain, 报名页配置: config({ bookingMode: 'grouped' }) }), false);
  assert.equal(isActivityChangeSupported({ ...plain, 报名页配置: config({ source: { kind: 'generated_blood' } }) }), false);
  assert.equal(isActivityChangeSupported({ 状态: '已结束', 报名页配置: '{}' }), true);
  assert.equal(isActivityChangeSupported({ 状态: '已结束', 报名页配置: config({ source: { kind: 'generated_blood' } }) }), false);
  assert.equal(isActivityChangeSupported({ 状态: '进行中', 报名页配置: '{}' }), false);
});

test('the change patch keeps only edits and normalizes the window', () => {
  const event = { 状态: '报名中', 活动名称: '旧名', 容量: '10', 报名页配置: '{}' };
  assert.deepEqual(activityChangePatch(event, { 活动名称: '旧名', 容量: '12' }), { 容量: '12' });
  assert.deepEqual(activityChangePatch(event, { 活动标签: 'x' }), {});
  assert.deepEqual(activityChangePatch({ ...event, 状态: '已结束' }, { 活动标签: 'x' }), { 活动标签: 'x' });
  const patched = activityChangePatch(event, { windowStart: '2026-12-20T09:00', windowEnd: '2026-12-20T11:30' });
  assert.equal(patched['报名日期'], '2026-12-20');
  assert.equal(patched['报名时段'], '2026-12-20 09:00:00 — 2026-12-20 11:30:00');
  assert.throws(() => activityChangePatch(event, { windowStart: '2026-12-20T11:00', windowEnd: '2026-12-20T09:00' }), /有效的活动起止时间/);
});
