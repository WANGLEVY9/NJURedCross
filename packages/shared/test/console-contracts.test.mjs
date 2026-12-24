/**
 * Cross-domain console contracts: the pure modules several console domains share.
 * Each forward must be the native binding itself (identity), and the semantics the
 * domains rely on must agree with the native single source of truth.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REGISTRATION_CAPABILITIES,
  REGISTRATION_ENTRY_FLAGS,
  registrationCapabilities,
  registrationExperience,
} from '../src/registration-capabilities.js';
import { activityWindow, positionWithinActivity, shanghaiInstant } from '../src/activity-window.js';
import { hoursLocked, hoursReadiness, supportsHoursSubmission } from '../src/hours-submission.js';
import { scheduleBoardLayout, scheduledSession } from '../src/schedule-board-layout.js';
import { ACTIVITY_CATEGORY_OPTIONS } from '../src/activity-taxonomy.js';
import {
  ACTIVITY_CENTERS,
  HALF_HOURS,
  canDecideRegistration,
  filterRoster,
  hasRegistrationResult,
  matchesActivity,
  noticeRegistrationTime,
  noticeTemplate,
  registrationOpen,
  selectedPendingIds,
  selectedResultIds,
  serviceDuration,
  syncNoticeSchedule,
} from '../src/activity-management.js';
import {
  normalizeTimeRange,
  canResumeManualHoursDraft,
  manualHoursClosePrompt,
  registrationTimeLabel,
  pendingReviewFirst,
  positionOptionLabel,
  runningHourDefaults,
  runningHours,
  runningParticipants,
  runningPositions,
  runningPresetHours,
} from '../src/activity-running.js';
import {
  activityGroupId,
  activityProjectKey,
  activityProjects,
  bloodWeekEnd,
  bloodWeekKey,
  bloodWeekLabel,
  bloodWeekName,
  bloodWeekStart,
  compatibleStoredActivityGroup,
  legacyBloodMonthKey,
  projectEventGroups,
  projectEventsFrom,
  weekRowContainingDate,
} from '../src/activity-projects.js';
import {
  buildPositionMap,
  buildPositionMapFromRows,
  createPositionLabels,
  labelPosition,
  numeral,
  positionCode,
  positionLabel,
  positionLegend,
} from '../src/position-labels.js';
import {
  calendarActivityAllowed,
  calendarActivityName,
  calendarAddDays,
  calendarEntries,
  calendarMonday,
  calendarToday,
  calendarWeekLayout,
} from '../src/activity-calendar.js';
import * as nativeCapabilities from '../../../public/app/shared/registration-capabilities.js';
import * as nativeWindow from '../../../public/app/shared/activity-window.js';
import * as nativeHours from '../../../public/app/shared/hours-submission.js';
import * as nativeBoard from '../../../public/app/shared/schedule-board-layout.js';
import * as nativeManagement from '../../../public/app/shared/activity-management.js';
import * as nativeRunning from '../../../public/app/shared/activity-running.js';
import * as nativeProjects from '../../../public/app/shared/activity-projects.js';
import * as nativePositions from '../../../public/app/shared/position-labels.js';
import * as nativeCalendar from '../../../public/app/shared/activity-calendar.js';

test('every console contract forward is the native binding, not a copy', () => {
  const pairs = [
    [REGISTRATION_ENTRY_FLAGS, nativeCapabilities.REGISTRATION_ENTRY_FLAGS],
    [REGISTRATION_CAPABILITIES, nativeCapabilities.REGISTRATION_CAPABILITIES],
    [registrationExperience, nativeCapabilities.registrationExperience],
    [registrationCapabilities, nativeCapabilities.registrationCapabilities],
    [shanghaiInstant, nativeWindow.shanghaiInstant],
    [activityWindow, nativeWindow.activityWindow],
    [positionWithinActivity, nativeWindow.positionWithinActivity],
    [hoursReadiness, nativeHours.hoursReadiness],
    [hoursLocked, nativeHours.hoursLocked],
    [supportsHoursSubmission, nativeHours.supportsHoursSubmission],
    [scheduledSession, nativeBoard.scheduledSession],
    [scheduleBoardLayout, nativeBoard.scheduleBoardLayout],
    [ACTIVITY_CENTERS, nativeManagement.ACTIVITY_CENTERS],
    [HALF_HOURS, nativeManagement.HALF_HOURS],
    [serviceDuration, nativeManagement.serviceDuration],
    [noticeRegistrationTime, nativeManagement.noticeRegistrationTime],
    [syncNoticeSchedule, nativeManagement.syncNoticeSchedule],
    [noticeTemplate, nativeManagement.noticeTemplate],
    [registrationOpen, nativeManagement.registrationOpen],
    [matchesActivity, nativeManagement.matchesActivity],
    [filterRoster, nativeManagement.filterRoster],
    [canDecideRegistration, nativeManagement.canDecideRegistration],
    [hasRegistrationResult, nativeManagement.hasRegistrationResult],
    [selectedPendingIds, nativeManagement.selectedPendingIds],
    [selectedResultIds, nativeManagement.selectedResultIds],
    [canResumeManualHoursDraft, nativeRunning.canResumeManualHoursDraft],
    [manualHoursClosePrompt, nativeRunning.manualHoursClosePrompt],
    [runningPositions, nativeRunning.runningPositions],
    [positionOptionLabel, nativeRunning.positionOptionLabel],
    [normalizeTimeRange, nativeRunning.normalizeTimeRange],
    [registrationTimeLabel, nativeRunning.registrationTimeLabel],
    [runningParticipants, nativeRunning.runningParticipants],
    [runningHours, nativeRunning.runningHours],
    [runningHourDefaults, nativeRunning.runningHourDefaults],
    [runningPresetHours, nativeRunning.runningPresetHours],
    [pendingReviewFirst, nativeRunning.pendingReviewFirst],
    [activityProjectKey, nativeProjects.activityProjectKey],
    [activityGroupId, nativeProjects.activityGroupId],
    [bloodWeekStart, nativeProjects.bloodWeekStart],
    [bloodWeekEnd, nativeProjects.bloodWeekEnd],
    [bloodWeekLabel, nativeProjects.bloodWeekLabel],
    [bloodWeekName, nativeProjects.bloodWeekName],
    [bloodWeekKey, nativeProjects.bloodWeekKey],
    [compatibleStoredActivityGroup, nativeProjects.compatibleStoredActivityGroup],
    [legacyBloodMonthKey, nativeProjects.legacyBloodMonthKey],
    [projectEventGroups, nativeProjects.projectEventGroups],
    [projectEventsFrom, nativeProjects.projectEventsFrom],
    [weekRowContainingDate, nativeProjects.weekRowContainingDate],
    [activityProjects, nativeProjects.activityProjects],
    [positionLabel, nativePositions.positionLabel],
    [createPositionLabels, nativePositions.createPositionLabels],
    [numeral, nativePositions.numeral],
    [positionCode, nativePositions.positionCode],
    [buildPositionMap, nativePositions.buildPositionMap],
    [buildPositionMapFromRows, nativePositions.buildPositionMapFromRows],
    [labelPosition, nativePositions.labelPosition],
    [positionLegend, nativePositions.positionLegend],
    [calendarToday, nativeCalendar.calendarToday],
    [calendarAddDays, nativeCalendar.calendarAddDays],
    [calendarMonday, nativeCalendar.calendarMonday],
    [calendarActivityAllowed, nativeCalendar.calendarActivityAllowed],
    [calendarEntries, nativeCalendar.calendarEntries],
    [calendarActivityName, nativeCalendar.calendarActivityName],
    [calendarWeekLayout, nativeCalendar.calendarWeekLayout],
  ];
  for (const [forwarded, native] of pairs) assert.equal(forwarded, native);
});

test('the unified workspace flag is frozen and both experiences share one action set', () => {
  assert.equal(REGISTRATION_ENTRY_FLAGS.unifiedWorkspace, true);
  assert.ok(Object.isFrozen(REGISTRATION_ENTRY_FLAGS));
  assert.equal(REGISTRATION_CAPABILITIES.workspace, REGISTRATION_CAPABILITIES.legacy);
  assert.equal(registrationExperience({ 报名页配置: '{"workspaceSubmission":true}' }), 'workspace');
  assert.equal(registrationExperience({ 报名页配置: '{}' }), 'legacy');
  assert.equal(registrationExperience({ 报名页配置: 'not json' }), 'legacy');
  assert.equal(registrationExperience({}), 'legacy');
  assert.equal(registrationCapabilities({ 报名页配置: '{"workspaceSubmission":true}' }).batchAdmission, true);
});

test('Shanghai wall time is parsed independently of the host timezone', () => {
  assert.deepEqual(shanghaiInstant('2026-12-07T08:00'), {
    local: '2026-12-07T08:00:00',
    canonical: '2026-12-07T08:00:00+08:00',
    timestamp: Date.parse('2026-12-07T08:00:00+08:00'),
  });
  assert.equal(shanghaiInstant('2026-12-07T08:00:00+08:00').local, '2026-12-07T08:00:00');
  assert.equal(shanghaiInstant('2026-02-30T08:00'), null);
  assert.equal(shanghaiInstant('2026-12-07 08:00'), null);
  assert.equal(shanghaiInstant(''), null);
  assert.equal(shanghaiInstant(null), null);
});

test('an activity window needs a strictly later end, and positions must sit inside it', () => {
  assert.deepEqual(activityWindow('2026-12-07T08:00', '2026-12-07T11:00'), {
    start: '2026-12-07T08:00:00+08:00',
    end: '2026-12-07T11:00:00+08:00',
    seconds: 10800,
  });
  assert.equal(activityWindow('2026-12-07T11:00', '2026-12-07T08:00'), null);
  assert.equal(activityWindow('2026-12-07T08:00', '2026-12-07T08:00'), null);
  const activity = { start: '2026-12-07T08:00', end: '2026-12-07T18:00' };
  assert.equal(positionWithinActivity({ start: '2026-12-07T08:00', end: '2026-12-07T11:00' }, activity), true);
  assert.equal(positionWithinActivity({ start: '2026-12-07T07:00', end: '2026-12-07T11:00' }, activity), false);
  assert.equal(positionWithinActivity({ start: '2026-12-07T17:00', end: '2026-12-07T19:00' }, activity), false);
  assert.equal(positionWithinActivity(null, activity), false);
});

test('hours readiness counts confirmed attendance, approved leave and pending evidence', () => {
  const registrations = [
    { _id: 'r1', 报名状态: '已签到', 请假状态: '' },
    { _id: 'r2', 报名状态: '已确认', 请假状态: '' },
    { _id: 'r3', 报名状态: '已确认', 请假状态: '已批准' },
    { _id: 'r4', 报名状态: '已确认', 请假状态: '待审批' },
    { _id: 'r5', 报名状态: '已取消', 请假状态: '' },
  ];
  const ledger = [{ 报名行ID: 'r1', 状态: '已批准' }];
  const ready = hoursReadiness(registrations, ledger);
  assert.deepEqual(ready.required.map((row) => row._id), ['r1', 'r2', 'r4']);
  assert.deepEqual(ready.pending.map((row) => row._id), ['r2', 'r4']);
  assert.equal(ready.complete, 1);
  assert.deepEqual(ready.absent, []);

  const absent = hoursReadiness(registrations, ledger, { absences: { r2: true } });
  assert.deepEqual(absent.absent.map((row) => row._id), ['r2']);
  assert.deepEqual(absent.pending.map((row) => row._id), ['r4']);
  assert.equal(absent.complete, 2);
  assert.deepEqual(hoursReadiness([], []), { required: [], pending: [], absent: [], complete: 0 });
});

test('hours submission locks after submit and skips generated or registry specials', () => {
  assert.equal(hoursLocked({ hoursSubmission: { phase: 'submitted' } }), true);
  assert.equal(hoursLocked({ hoursSubmission: { phase: 'open' } }), false);
  assert.equal(hoursLocked(null), false);
  const configured = (config) => ({ 报名页配置: JSON.stringify(config) });
  assert.equal(supportsHoursSubmission(configured({})), true);
  assert.equal(supportsHoursSubmission(configured({ source: { kind: 'generated_blood' } })), false);
  assert.equal(supportsHoursSubmission(configured({ special: { week: '2026-12-07' } })), false);
  assert.equal(supportsHoursSubmission(configured({ special: { type: 'province-service' } })), false);
  assert.equal(supportsHoursSubmission(configured({ special: { type: 'component-donation' } })), false);
  assert.equal(supportsHoursSubmission(configured({ special: { type: 'schedule' } })), true);
  assert.equal(supportsHoursSubmission({ 报名页配置: 'broken' }), true);
  assert.equal(supportsHoursSubmission(null), true);
});

const scheduleConfig = (extra = {}) => JSON.stringify({
  special: { v: 1, type: 'schedule', rootId: 'ROOT1', week: '2026-12-07' },
  ...extra,
});
const scheduleRows = [
  { 报名日期: '2026-12-07', 地点: '校医院一楼', 报名时段: '08:00-11:00', 报名页配置: scheduleConfig({ recurringDuty: true }) },
  { 报名日期: '2026-12-08', 地点: '校医院一楼', 报名时段: '14:00-17:00', 报名页配置: scheduleConfig({ recurringDuty: true }) },
  { 报名日期: '2026-12-09', 地点: '校医院二楼', 报名时段: '19:00-21:00', 报名页配置: scheduleConfig({ recurringDuty: true }) },
];

test('the schedule matrix is five days for recurring duty and seven otherwise', () => {
  assert.equal(scheduledSession(scheduleRows[0]), true);
  assert.equal(scheduledSession({ 报名页配置: '{}' }), false);
  const board = scheduleBoardLayout(scheduleRows);
  assert.deepEqual(board.days, ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
  assert.deepEqual(board.locations, ['校医院一楼', '校医院二楼']);
  assert.deepEqual(board.periods('校医院一楼'), ['08:00-11:00', '14:00-17:00']);
  assert.deepEqual(board.periods('校医院二楼'), ['19:00-21:00']);
  assert.equal(board.label('08:00-11:00'), '上午');
  assert.equal(board.label('14:00-17:00'), '下午');
  assert.equal(board.label('19:00-21:00'), '晚间');
  assert.equal(board.time('08:00-11:00'), '08–11');
  assert.equal(board.weekday('2026-12-07'), '周一');

  const once = scheduleRows.map((row) => ({ ...row, 报名页配置: scheduleConfig() }));
  assert.equal(scheduleBoardLayout(once).days.length, 7);
  assert.equal(scheduleBoardLayout([{ 报名日期: '2026-12-07', 报名页配置: '{}' }]), null);
  assert.equal(scheduleBoardLayout([]), null);
});

const NOW = Date.parse('2026-12-07T00:00:00+08:00');
const gate = (config, extra = {}) => ({ 状态: '报名中', 报名页配置: JSON.stringify(config), ...extra });

test('half-hour spans and notice times are validated on the calendar, not the host clock', () => {
  assert.equal(HALF_HOURS.length, 48);
  assert.equal(HALF_HOURS[0], '00:00');
  assert.equal(HALF_HOURS[47], '23:30');
  assert.equal(ACTIVITY_CENTERS, ACTIVITY_CATEGORY_OPTIONS);
  assert.equal(serviceDuration('08:00', '11:00'), 3);
  assert.equal(serviceDuration('08:00', '08:30'), 0.5);
  assert.equal(serviceDuration('11:00', '08:00'), null);
  assert.equal(serviceDuration('08:00', '08:00'), null);
  assert.equal(serviceDuration('08:15', '11:00'), null);
  assert.equal(noticeRegistrationTime('2026-12-07T08:00'), '12月7日 08:00');
  assert.equal(noticeRegistrationTime('2026-12-07T08:00:30+08:00'), '12月7日 08:00:30');
  assert.equal(noticeRegistrationTime('2026-02-30T08:00'), '');
  assert.equal(noticeRegistrationTime(''), '');
});

test('the notice schedule line is replaced in place, inserted before 报名方式, or dropped', () => {
  const source = '南大红会 献血车\n【活动时间】：12月7日\n【报名开始】11月1日 开始报名（北京时间）\n【报名方式】：登录平台';
  const replaced = syncNoticeSchedule(source, '2026-12-07T08:00');
  assert.ok(replaced.includes('【报名开始】12月7日 08:00 开始报名（北京时间）'));
  assert.ok(!replaced.includes('11月1日'));
  assert.equal(replaced.split('\n').length, source.split('\n').length);

  const inserted = syncNoticeSchedule('【活动时间】：12月7日\n【报名方式】：登录平台', '2026-12-07T08:00');
  assert.deepEqual(inserted.split('\n'), [
    '【活动时间】：12月7日',
    '【报名开始】12月7日 08:00 开始报名（北京时间）',
    '【报名方式】：登录平台',
  ]);
  assert.equal(syncNoticeSchedule(source, '').includes('【报名开始】'), false);
  assert.ok(syncNoticeSchedule(source.replace(/\n/g, '\r\n'), '2026-12-07T08:00').includes('\r\n'));

  const notice = noticeTemplate({
    name: '南大红会 献血车',
    date: '2026-12-07',
    slot: '08:00-11:00',
    location: '校医院',
    capacity: 20,
    publishAt: '2026-12-06T09:00',
  });
  assert.equal(notice.split('\n')[0], '南大红会 献血车');
  assert.ok(notice.includes('【活动时间】：2026-12-07 08:00-11:00'));
  assert.ok(notice.includes('【录取名额】：20 人'));
  assert.ok(notice.includes('【报名开始】12月6日 09:00 开始报名（北京时间）'));
  assert.ok(notice.endsWith('【报名方式】：登录平台活动中心，选择本活动报名。'));
});

test('registration stays closed for grouped, reviewed, unpublished and expired gates', () => {
  assert.equal(registrationOpen(gate({}), NOW), true);
  assert.equal(registrationOpen(gate({}, { 状态: '进行中' }), NOW), false);
  assert.equal(registrationOpen(gate({ bookingMode: 'grouped' }), NOW), false);
  assert.equal(registrationOpen(gate({ rosterReview: { closed: true } }), NOW), false);
  assert.equal(registrationOpen(gate({ registrationDeadline: '2026-12-06T00:00:00+08:00' }), NOW), false);
  assert.equal(registrationOpen(gate({ registrationDeadline: '2026-12-08T00:00:00+08:00' }), NOW), true);
  assert.equal(registrationOpen(gate({ publishAt: '2026-12-08T00:00:00+08:00' }), NOW), false);
  assert.equal(registrationOpen(gate({ blood: { start: '2026-12-06T00:00:00+08:00' } }), NOW), false);
  assert.equal(registrationOpen({ 状态: '报名中', 报名页配置: 'broken' }, NOW), false);

  const ordinary = (control) => gate({ ordinary: {} }, { registrationControl: control });
  assert.equal(registrationOpen(ordinary({ enabled: true, deadline: '2026-12-08T00:00:00+08:00' }), NOW), true);
  assert.equal(registrationOpen(ordinary({ enabled: false, deadline: '2026-12-08T00:00:00+08:00' }), NOW), false);
  assert.equal(registrationOpen(ordinary({ enabled: true, deadline: '2026-12-06T00:00:00+08:00' }), NOW), false);
});

test('list modes, category facets and NFKC search agree across the console', () => {
  const item = { name: '献血车', status: '报名中', center: '献血车专项', date: '2026-12-07' };
  assert.equal(matchesActivity(item), true);
  assert.equal(matchesActivity({ ...item, status: '已归档' }), false);
  assert.equal(matchesActivity({ ...item, status: '已归档' }, { mode: 'trash' }), true);
  assert.equal(matchesActivity({ ...item, status: '待审核' }, { mode: 'review' }), true);
  assert.equal(matchesActivity(item, { mode: 'review' }), false);
  assert.equal(matchesActivity({ ...item, status: '进行中' }, { mode: 'open' }), true);
  assert.equal(matchesActivity({ ...item, status: '待配置' }, { mode: 'sources' }), true);
  assert.equal(matchesActivity(item, { category: '献血车专项' }), true);
  assert.equal(matchesActivity(item, { category: '博爱中心' }), false);
  assert.equal(matchesActivity(item, { search: '献血' }), true);
  assert.equal(matchesActivity(item, { search: '不存在' }), false);
  assert.equal(matchesActivity({ ...item, name: '活动Ａ' }, { search: '活动a' }), true);
});

const roster = [
  { _id: 'b', 姓名: '乙', 岗位: '登记岗', 报名状态: '已确认', 创建时间: '2026-12-01T10:00:00+08:00', participant: { campus: '仙林' } },
  { _id: 'a', 姓名: '甲', 岗位: '引导岗', 报名状态: '待筛选', 创建时间: '2026-12-02T10:00:00+08:00', participant: { campus: '鼓楼' } },
  { _id: 'c', 姓名: '丙', 岗位: '引导岗', 报名状态: '已签到', 创建时间: '2026-12-01T09:00:00+08:00', participant: { campus: '鼓楼' } },
];
const ids = (rows) => rows.map((row) => row._id);

test('roster filtering keeps pending rows on top and accepts several campuses', () => {
  assert.deepEqual(ids(filterRoster(roster)), ['a', 'c', 'b']);
  assert.deepEqual(ids(filterRoster(roster, { order: 'desc' })), ['a', 'b', 'c']);
  assert.deepEqual(ids(filterRoster(roster, { campus: ['鼓楼'] })), ['a', 'c']);
  assert.deepEqual(ids(filterRoster(roster, { campus: '仙林' })), ['b']);
  assert.deepEqual(ids(filterRoster(roster, { position: '引导岗' })), ['a', 'c']);
  assert.deepEqual(ids(filterRoster(roster, { status: 'success' })), ['c', 'b']);
  assert.deepEqual(ids(filterRoster(roster, { search: '甲' })), ['a']);
  assert.deepEqual(ids(filterRoster(roster, { leave: 'none' })), ['a', 'c', 'b']);

  assert.equal(canDecideRegistration({ 报名状态: '待筛选', 请假状态: '' }), true);
  assert.equal(canDecideRegistration({ 报名状态: '待筛选', 请假状态: '待审批' }), false);
  assert.equal(canDecideRegistration(null), false);
  assert.equal(hasRegistrationResult({ 报名状态: '未入选' }), true);
  assert.equal(hasRegistrationResult({ 报名状态: '待筛选' }), false);
  assert.deepEqual(selectedPendingIds(roster, new Set(['a', 'b'])), ['a']);
  assert.deepEqual(selectedResultIds(roster, new Set(['a', 'b', 'c'])), ['b', 'c']);
});

const runningData = {
  events: [
    { _id: 'e1', 活动ID: 'A1', 岗位: '引导岗', 报名页配置: '{}' },
    { _id: 'e2', 活动ID: 'A2', 岗位: '项目', 报名页配置: '{"bookingMode":"grouped"}' },
  ],
  registrations: [
    { _id: 'r1', 活动ID: 'A1', 报名状态: '已确认' },
    { _id: 'r2', 活动ID: 'A1', 报名状态: '已签到', 请假状态: '已批准' },
    { _id: 'r3', 报名ID: 'WMH-1', 活动ID: 'A1', 报名状态: '已确认' },
    { _id: 'r4', 活动ID: 'A9', 报名状态: '已确认' },
  ],
  ledger: [{ 报名行ID: 'r1', 活动ID: 'A1', 服务时长: 2, 培训时长: 1, 交通时长: 0.5 }],
};

test('a participation resolves to one position, and only an unambiguous ledger row attaches', () => {
  assert.deepEqual(runningPositions(runningData).map((row) => row['活动ID']), ['A1']);
  const reviewed = runningParticipants(runningData, 'A1', [{ id: 'r1', decision: 'pass' }]);
  assert.equal(reviewed.length, 1);
  assert.equal(reviewed[0].registration._id, 'r1');
  assert.equal(reviewed[0].review, '初审通过');
  assert.equal(reviewed[0].entry, runningData.ledger[0]);
  assert.equal(reviewed[0].ambiguous, false);
  assert.equal(runningParticipants(runningData, 'A1')[0].review, '待初审');
  assert.equal(runningParticipants(runningData, 'A2').length, 0);

  const doubled = { ...runningData, ledger: [...runningData.ledger, { 报名行ID: 'r1', 活动ID: 'A1' }] };
  const ambiguous = runningParticipants(doubled, 'A1')[0];
  assert.equal(ambiguous.entry, null);
  assert.equal(ambiguous.ambiguous, true);
});

test('an unfinished manual hours draft may await a position but never stand in for a removed one', () => {
  const jobs = [{ id: 'first' }, { id: 'second' }];
  const unassigned = { eventId: '' };
  const pending = { submitted: { requestId: 'pending' } };
  assert.equal(canResumeManualHoursDraft(jobs, null), false);
  assert.equal(canResumeManualHoursDraft(jobs, {}), false);
  assert.equal(canResumeManualHoursDraft(jobs, unassigned), true);
  assert.equal(canResumeManualHoursDraft(jobs.slice(0, 1), unassigned), false);
  assert.equal(canResumeManualHoursDraft(jobs, { ...unassigned, ...pending }), false);
  assert.equal(canResumeManualHoursDraft(jobs, { eventId: 'removed' }), false);
  assert.equal(canResumeManualHoursDraft(jobs, unassigned, true), false);
  assert.equal(canResumeManualHoursDraft(jobs, { eventId: 'second' }, true), false);
  assert.equal(canResumeManualHoursDraft(jobs, { eventId: 'second', ...pending }, true), true);
  assert.match(manualHoursClosePrompt(true).description, /保留在当前浏览器会话中/);
  assert.match(manualHoursClosePrompt(false).description, /可能无法恢复/);
});

test('position option text leads with the name, and time ranges normalise to one spelling', () => {
  assert.equal(
    positionOptionLabel({ 岗位: '引导岗', 报名日期: '2026-12-07', 报名时段: '08:00-11:00', 地点: '校医院' }),
    '引导岗 · 2026-12-07 08:00-11:00 · 校医院',
  );
  assert.equal(
    positionOptionLabel({ 岗位: '引导岗', 报名时段: '校医院 08:00', 地点: '校医院' }),
    '引导岗 · 校医院 08:00',
  );
  assert.equal(positionOptionLabel(null), '未命名岗位');
  assert.equal(normalizeTimeRange('14:00:00-16:00:00'), '14:00—16:00');
  assert.equal(normalizeTimeRange('14:00—16:00'), '14:00—16:00');
  assert.equal(normalizeTimeRange(null), '');
  assert.equal(registrationTimeLabel('2030-01-02', '2030-01-02 09:00:00 — 2030-01-02 12:00:00'), '2030-01-02 09:00—12:00');
});

test('preset hours fall back position → row → activity, and unreviewed rows sort first', () => {
  assert.equal(runningHours({ 服务时长: 2, 培训时长: 1, 交通时长: 0.5 }), '服务 2 · 培训 1 · 交通 0.5');
  assert.equal(runningHours(null), '—');
  assert.deepEqual(
    runningHourDefaults({ 服务时长: '4', 培训时长: '1', 报名页配置: '{"positionHours":{"serviceHours":"3"},"travel":"0.5"}' }),
    { serviceHours: 3, trainingHours: 1, travelHours: 0.5 },
  );
  assert.deepEqual(runningHourDefaults({ 报名页配置: '{"service":"2"}' }), {
    serviceHours: 2,
    trainingHours: undefined,
    travelHours: undefined,
  });
  assert.equal(runningPresetHours({ serviceHours: 2 }), '服务 2 · 培训 — · 交通 —');
  assert.equal(runningPresetHours({}), '—');
  assert.equal(runningPresetHours(null), '—');
  assert.deepEqual(pendingReviewFirst([{ decision: 'pass' }, { decision: '' }, { decision: 'fail' }]), [
    { decision: '' },
    { decision: 'pass' },
    { decision: 'fail' },
  ]);
});

const projectRows = [
  { _id: 'p2', 活动名称: '献血车 周二', 报名日期: '2026-12-08', 状态: '进行中', 报名页配置: '{"blood":{}}' },
  { _id: 'p1', 活动名称: '献血车 周一', 报名日期: '2026-12-07', 状态: '报名中', 报名页配置: '{"blood":{}}' },
  { _id: 'p3', 活动名称: '独立活动', 报名日期: '2026-12-09', 状态: '报名中', 报名页配置: '{}' },
  { _id: 'p4', 活动名称: '已被取代', sourceSuperseded: true, 报名页配置: '{}' },
];

test('blood weeks group by Monday and every other project keeps an explicit identity', () => {
  assert.equal(bloodWeekStart('2026-12-09'), '2026-12-07');
  assert.equal(bloodWeekStart('2026-12-13'), '2026-12-07');
  assert.equal(bloodWeekStart('2026-12-14'), '2026-12-14');
  assert.equal(bloodWeekStart('2026-02-30'), '');
  assert.equal(bloodWeekStart(''), '');
  assert.equal(bloodWeekEnd('2026-12-07'), '2026-12-13');
  assert.equal(bloodWeekLabel('2026-12-07'), '12.7-12.13');
  assert.equal(bloodWeekName('2026-12-07'), '12.7-12.13 市血液献血车志愿服务活动');
  assert.equal(bloodWeekKey('2026-12-07'), 'blood:2026-12-07');
  assert.equal(legacyBloodMonthKey({ 报名日期: '2026-12-09', 报名页配置: '{"blood":{}}' }), 'blood:2026-12');
  assert.equal(legacyBloodMonthKey({ 报名日期: '2026-12-09', 报名页配置: '{}' }), '');

  assert.equal(activityProjectKey(projectRows[0]), 'blood:2026-12-07');
  assert.equal(activityProjectKey(projectRows[2]), 'event:p3');
  assert.equal(activityProjectKey({ _id: 'g', 活动组ID: 'G1', 报名页配置: '{"ordinary":{"groupId":"G1"}}' }), 'ordinary:G1');
  assert.equal(activityProjectKey({ _id: 'x', 活动组ID: 'G9', 报名页配置: '{}' }), 'event:x');
  assert.equal(compatibleStoredActivityGroup({ _id: 'x', 活动组ID: 'G9', 报名页配置: '{}' }), false);
  assert.equal(activityProjectKey({ _id: 's', 报名页配置: scheduleConfig() }), 'schedule:ROOT1:2026-12-07');
  assert.equal(activityProjectKey({ _id: 'm', 活动ID: 'A5', 报名页配置: '{"bookingMode":"grouped"}' }), 'ordinary:PROJECT-A5');
  assert.equal(activityGroupId({ _id: 'd', configurationError: true, 报名页配置: '{}' }), null);
  assert.equal(activityGroupId(projectRows[2]), 'event:p3');

  const groups = projectEventGroups(projectRows);
  assert.equal(groups.size, 3);
  assert.deepEqual(ids(projectEventsFrom(groups, projectRows[1])), ['p2', 'p1']);
  const orphan = { _id: 'zz', 报名页配置: '{}' };
  assert.deepEqual(projectEventsFrom(groups, orphan), [orphan]);
});

test('a project picks one representative and drops superseded source rows', () => {
  const projects = activityProjects(projectRows);
  assert.equal(projects.length, 2);
  assert.deepEqual(ids(projects[0].sessions), ['p1', 'p2']);
  assert.equal(projects[0]._id, 'p1');
  assert.equal(projects[0].projectName, '12.7-12.13 市血液献血车志愿服务活动');
  assert.equal(projects[1].projectName, '独立活动');

  const weeks = [{ sessions: [{ 报名日期: '2026-12-07' }] }, { sessions: [{ 报名日期: '2026-12-14' }] }];
  assert.equal(weekRowContainingDate(weeks, '2026-12-10'), weeks[0]);
  assert.equal(weekRowContainingDate(weeks, '2026-12-20'), weeks[1]);
  assert.equal(weekRowContainingDate(weeks, '2026-12-21'), null);
  assert.equal(weekRowContainingDate([{ 报名日期: '2026-12-14' }], '2026-12-15')['报名日期'], '2026-12-14');
  assert.equal(weekRowContainingDate([], '2026-12-10'), null);
});

const positionParent = {
  _id: 'P',
  活动ID: 'P',
  报名页配置: JSON.stringify({
    positionPlan: {
      positions: [{ name: '引导岗', location: '校医院', campus: '鼓楼' }, { name: '登记岗', location: '校医院' }],
      eventIds: ['C1', 'C2'],
    },
  }),
};
const positionChildren = [
  { _id: 'C1', 活动ID: 'C1', 岗位: '引导岗', 地点: '校医院', 报名日期: '2026-12-07', 报名时段: '08:00-11:00', 报名页配置: '{"parentActivityId":"P","ordinary":{"campus":"鼓楼"}}' },
  { _id: 'C2', 活动ID: 'C2', 岗位: '登记岗', 地点: '校医院', 报名页配置: '{"parentActivityId":"P"}' },
];

test('position numbering follows the project plan and reads back from any row', () => {
  assert.equal(positionLabel(1), '岗位一');
  assert.equal(positionLabel(10), '岗位十');
  assert.equal(positionLabel(11), '岗位十一');
  assert.equal(positionLabel(101), '岗位一百零一');
  assert.equal(positionLabel(110), '岗位一百一十');
  assert.equal(positionLabel(1000), '岗位1000');
  assert.equal(positionLabel(0), '');
  assert.equal(positionLabel(1.5), '');
  assert.equal(numeral(1), '一');
  assert.equal(positionCode(2), '岗位二');

  const labels = createPositionLabels({ event: positionParent, events: [positionParent, ...positionChildren] });
  assert.deepEqual(labels.entries.map((entry) => entry.label), ['岗位一', '岗位二']);
  assert.deepEqual(labels.entries.map((entry) => entry.eventId), ['C1', 'C2']);
  assert.equal(labels.entries[0].date, '2026-12-07');
  assert.equal(labels.entries[0].slot, '08:00-11:00');
  assert.equal(labels.labelFor(positionChildren[0]), '岗位一');
  assert.equal(labels.labelFor({ _id: 'X', 岗位: '引导岗' }), '岗位一');
  assert.equal(labels.labelFor({ 岗位: '未知岗位' }), '未知岗位');
  assert.equal(labels.labelFor({}), '不限岗位');
  assert.equal(labels.legend, '岗位一：引导岗（鼓楼校区 · 校医院）；岗位二：登记岗（校医院）');
});

test('a position map keys unique names and only legends two or more positions', () => {
  const map = buildPositionMap(['引导岗', '登记岗', '引导岗']);
  assert.equal(map.size, 2);
  assert.deepEqual(map.get('引导岗'), { code: '岗位一', index: 1, name: '引导岗' });
  assert.equal(map.get('登记岗').code, '岗位二');
  assert.equal(labelPosition(map, '引导岗'), '岗位一 · 引导岗');
  assert.equal(labelPosition(map, '未知'), '未知');
  assert.equal(labelPosition(map, ''), '不限岗位');
  assert.equal(labelPosition(null, ''), '不限岗位');
  assert.equal(positionLegend(map), '岗位一 引导岗 · 岗位二 登记岗');
  assert.equal(positionLegend(buildPositionMap(['引导岗'])), '');
  assert.deepEqual([...buildPositionMapFromRows([{ 岗位: '引导岗' }, { 岗位: '登记岗' }]).keys()], ['引导岗', '登记岗']);

  const planned = buildPositionMap([positionParent, ...positionChildren]);
  assert.equal(typeof planned.entryFor, 'function');
  assert.equal(planned.entryFor(positionChildren[1]).code, '岗位二');
  assert.equal(labelPosition(planned, positionChildren[0]), '岗位一 · 引导岗');
});

test('calendar arithmetic is UTC-anchored and the week starts on Monday', () => {
  assert.equal(calendarAddDays('2026-12-07', 7), '2026-12-14');
  assert.equal(calendarAddDays('2026-12-07', -7), '2026-11-30');
  assert.equal(calendarMonday('2026-12-07'), '2026-12-07');
  assert.equal(calendarMonday('2026-12-11'), '2026-12-07');
  assert.equal(calendarMonday('2026-12-13'), '2026-12-07');
  assert.match(calendarToday(), /^\d{4}-\d{2}-\d{2}$/);
});

test('routine programmes never enter the calendar', () => {
  const base = { _id: 'a', 活动ID: 'A', 活动名称: '值班', 状态: '审批通过', 报名日期: '2026-12-08' };
  assert.equal(calendarActivityAllowed({ ...base, 报名页配置: '{}' }), true);
  assert.equal(calendarActivityAllowed({ ...base, 报名页配置: 'not json' }), true);
  assert.equal(calendarActivityAllowed({ ...base, 报名页配置: '{"longTerm":true}' }), false);
  assert.equal(calendarActivityAllowed({ ...base, 报名页配置: '{"recurringDuty":true}' }), false);
  assert.equal(calendarActivityAllowed({ ...base, 报名页配置: '{"blood":{}}' }), false);
  assert.equal(calendarActivityAllowed({ ...base, 报名页配置: '{"source":{"kind":"generated_blood"}}' }), false);
  assert.equal(calendarActivityAllowed({ ...base, 报名页配置: '{"special":{"type":"province-service"}}' }), false);
  assert.equal(calendarActivityAllowed({ ...base, 报名页配置: '{"special":{"type":"component-donation"}}' }), false);
  assert.equal(calendarActivityAllowed({ ...base, 活动类别: '献血车志愿服务' }), false);
});

test('a position plan becomes one entry per day and its children are dropped', () => {
  const parent = {
    _id: 'p',
    活动ID: 'P',
    活动名称: '12月8日 校园服务',
    状态: '审批通过',
    报名日期: '2026-12-08',
    报名时段: '上午',
    地点: '仙林',
    报名页配置: JSON.stringify({
      positionPlan: {
        positions: [
          { start: '2026-12-08T08:00', end: '2026-12-08T11:00' },
          { start: '2026-12-09T09:00', end: '2026-12-09T12:00' },
        ],
      },
    }),
  };
  const child = {
    _id: 'c',
    活动ID: 'C',
    活动名称: '子岗位',
    状态: '审批通过',
    报名日期: '2026-12-08',
    报名页配置: JSON.stringify({ parentActivityId: 'P' }),
  };
  const entries = calendarEntries([parent, child], '2026-12-07', '2026-12-13');
  assert.deepEqual(entries.map((entry) => entry.date), ['2026-12-08', '2026-12-09']);
  assert.equal(entries[0].time, '08:00–11:00');
  assert.equal(entries[0].positions, 1);
  assert.equal(entries[0].location, '仙林');
  assert.equal(entries[0].status, '审批通过');
  assert.deepEqual(calendarEntries([parent], '2026-12-20', '2026-12-26'), []);
});

test('a full-day span reads 全天 and a bare date falls back to the slot', () => {
  const allDay = {
    _id: 'd',
    活动名称: '全天服务',
    状态: '审批通过',
    报名页配置: JSON.stringify({ ordinary: { start: '2026-12-08T00:00', end: '2026-12-08T23:59' } }),
  };
  assert.equal(calendarEntries([allDay], '2026-12-07', '2026-12-13')[0].time, '全天');
  const bare = {
    _id: 'e',
    活动名称: '无时段',
    状态: '审批通过',
    报名日期: '2026-12-08',
    报名时段: '下午',
    报名页配置: '{}',
  };
  assert.equal(calendarEntries([bare], '2026-12-07', '2026-12-13')[0].time, '下午');
});

test('calendarActivityName strips only the leading date', () => {
  assert.equal(calendarActivityName('12月8日 校园服务'), '校园服务');
  assert.equal(calendarActivityName('2026-12-08 校园服务'), '校园服务');
  assert.equal(calendarActivityName('12月8-10日 校园服务'), '校园服务');
  assert.equal(calendarActivityName('12月8至10日 校园服务'), '校园服务');
  // A range spelled `8日至10日` keeps its tail: the pattern consumes one day, then 日.
  assert.equal(calendarActivityName('12月8日至10日 校园服务'), '至10日 校园服务');
  assert.equal(calendarActivityName('校园服务'), '校园服务');
  assert.equal(calendarActivityName(null), '');
});

test('a daily series becomes one bar clipped to the rendered week', () => {
  const entries = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-12'].map((date) => ({
    id: 'x',
    date,
    name: '12月8日 常态服务',
    category: '综事中心',
    region: '',
    status: '审批通过',
    time: '08:00–11:00',
    location: '',
    positions: 1,
  }));
  const { spans, singles } = calendarWeekLayout(entries, '2026-12-07');
  assert.equal(spans.length, 1);
  assert.equal(spans[0].name, '常态服务');
  assert.equal(spans[0].start, '2026-12-07');
  assert.equal(spans[0].end, '2026-12-09');
  assert.equal(spans[0].actualStart, '2026-12-06');
  assert.equal(spans[0].actualEnd, '2026-12-09');
  assert.equal(spans[0].column, 1);
  assert.equal(spans[0].length, 3);
  assert.equal(spans[0].continuesBefore, true);
  assert.equal(spans[0].continuesAfter, false);
  assert.deepEqual(singles.map((item) => item.date), ['2026-12-12']);

  const tagged = entries.map((entry) => ({ ...entry, ownerId: 'mine' }));
  assert.equal(calendarWeekLayout(tagged, '2026-12-07').spans[0].ownerId, 'mine');
});