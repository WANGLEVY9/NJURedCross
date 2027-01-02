import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLOOD_POINTS, bloodPointRank, bloodSlotCompare } from '../src/blood-points.js';
import {
  LEGACY_HONGYANG_AUTO_CONFIRM,
  isLegacyHongyangAutoConfirmed,
  isLegacyHongyangAutoConfirmedRegistration,
  registrationLeavePolicy,
} from '../src/registration-leave.js';
import { successMailDefaults, validateSuccessMail, renderSuccessMail } from '../src/result-mail.js';
import { REGISTRY_HOURS, registryHours, SCHEDULE_ACTIVITY_NAMES, isManagedDutyContent, newSchedulePeriod, newSchedulePlace, scheduleMonth, scheduleType, validServiceDate } from '../src/special-activity.js';
import {
  ACTIVITY_TAG_GROUPS,
  ACTIVITY_FEEDBACK_CHOICES,
  activityTagGroup,
  activityFeedbackTemplate,
} from '../src/activity-taxonomy.js';
import * as nativePoints from '../../../public/app/shared/blood-points.js';
import * as nativeLeave from '../../../public/app/shared/registration-leave.js';
import * as nativeMail from '../../../public/app/shared/result-mail.js';
import {workspaceDraftSessionCount, workspaceNoticeWhileEditing} from '../src/activity-workspace.js';
import * as nativeWorkspace from '../../../public/app/shared/activity-workspace.js';
import * as nativeSpecial from '../../../public/app/shared/special-activity.js';
import * as nativeTaxonomy from '../../../public/app/shared/activity-taxonomy.js';

const config = (value) => JSON.stringify(value);

test('draft counts and partial notices use the shared implementation', () => {
  assert.equal(workspaceDraftSessionCount, nativeWorkspace.workspaceDraftSessionCount);
  assert.equal(workspaceNoticeWhileEditing, nativeWorkspace.workspaceNoticeWhileEditing);
  const draft = {
    name: '合成排班', category: '排班专项', bookingMode: 'grouped', notice: '上一次有效通知',
    special: { v: 1, type: 'schedule', dates: ['2030-11-29', '2030-12-02', '2030-12-10'],
      places: [newSchedulePlace(), newSchedulePlace()], cutoffMinutes: '' },
  };
  draft.special.places[0].periods.push(newSchedulePeriod(true));
  assert.equal(workspaceDraftSessionCount(draft), 9);
  assert.equal(workspaceDraftSessionCount({bookingMode:'grouped',positions:[{},{}]}), 2);
  assert.equal(workspaceNoticeWhileEditing(draft), draft.notice);
  assert.throws(() => nativeWorkspace.normalizeWorkspaceDraft(draft), /提前截止分钟/);
  draft.special.cutoffMinutes = 2880;
  assert.match(workspaceNoticeWhileEditing(draft), /2880分钟/);
  assert.equal(workspaceNoticeWhileEditing({...draft, name: ''}), draft.notice);
});

test('schedule controls share the calendar and create independent draft rows', () => {
  assert.deepEqual(scheduleMonth('2024-02'), { month: '2024-02', offset: 3, days: 29 });
  assert.equal(scheduleMonth('2025-02').days, 28);
  assert.equal(scheduleMonth('2030-12', 1).month, '2031-01');
  assert.equal(scheduleMonth('2030-01', -1).month, '2029-12');
  assert.equal(scheduleMonth('2030-13'), null);
  const place = newSchedulePlace();
  place.periods[0].capacity = '12';
  assert.equal(newSchedulePlace().periods[0].capacity, '3');
  assert.equal(newSchedulePeriod(true).start, '13:00');
  assert.equal(scheduleType('hospital-examination'), true);
  assert.equal(scheduleType('province-service'), false);
});

test('the legacy-console forwards are the native modules, not copies', () => {
  assert.equal(BLOOD_POINTS, nativePoints.BLOOD_POINTS);
  assert.equal(bloodPointRank, nativePoints.bloodPointRank);
  assert.equal(bloodSlotCompare, nativePoints.bloodSlotCompare);
  assert.equal(LEGACY_HONGYANG_AUTO_CONFIRM, nativeLeave.LEGACY_HONGYANG_AUTO_CONFIRM);
  assert.equal(isLegacyHongyangAutoConfirmed, nativeLeave.isLegacyHongyangAutoConfirmed);
  assert.equal(
    isLegacyHongyangAutoConfirmedRegistration,
    nativeLeave.isLegacyHongyangAutoConfirmedRegistration,
  );
  assert.equal(registrationLeavePolicy, nativeLeave.registrationLeavePolicy);
  assert.equal(successMailDefaults, nativeMail.successMailDefaults);
  assert.equal(validateSuccessMail, nativeMail.validateSuccessMail);
  assert.equal(renderSuccessMail, nativeMail.renderSuccessMail);
  assert.equal(REGISTRY_HOURS, nativeSpecial.REGISTRY_HOURS);
  assert.equal(registryHours, nativeSpecial.registryHours);
  assert.equal(SCHEDULE_ACTIVITY_NAMES, nativeSpecial.SCHEDULE_ACTIVITY_NAMES);
  assert.equal(isManagedDutyContent, nativeSpecial.isManagedDutyContent);
  assert.equal(newSchedulePeriod, nativeSpecial.newSchedulePeriod);
  assert.equal(newSchedulePlace, nativeSpecial.newSchedulePlace);
  assert.equal(scheduleMonth, nativeSpecial.scheduleMonth);
  assert.equal(scheduleType, nativeSpecial.scheduleType);
  assert.equal(validServiceDate, nativeSpecial.validServiceDate);
  assert.equal(ACTIVITY_TAG_GROUPS, nativeTaxonomy.ACTIVITY_TAG_GROUPS);
  assert.equal(ACTIVITY_FEEDBACK_CHOICES, nativeTaxonomy.ACTIVITY_FEEDBACK_CHOICES);
  assert.equal(activityTagGroup, nativeTaxonomy.activityTagGroup);
  assert.equal(activityFeedbackTemplate, nativeTaxonomy.activityFeedbackTemplate);
});

test('an unknown blood site sorts after every supported one', () => {
  assert.deepEqual([...BLOOD_POINTS], ['新街口中央', '新街口印象汇', '仙林学则路', '浦口弘阳广场']);
  assert.equal(bloodPointRank('新街口中央'), 0);
  assert.equal(bloodPointRank('浦口弘阳广场'), 3);
  assert.equal(bloodPointRank('已撤销的点位'), BLOOD_POINTS.length);
  assert.ok(Object.isFrozen(BLOOD_POINTS));
});

test('same-day shifts sort by site rank, then slot, then site text', () => {
  const slots = [
    { location: '仙林学则路', slot: '09:00-12:00' },
    { location: '新街口中央', slot: '14:00-17:00' },
    { location: '新街口中央', slot: '09:00-12:00' },
  ];
  assert.deepEqual([...slots].sort(bloodSlotCompare).map((item) => `${item.location} ${item.slot}`), [
    '新街口中央 09:00-12:00',
    '新街口中央 14:00-17:00',
    '仙林学则路 09:00-12:00',
  ]);
});

test('the Hongyang mark only counts on a blood-configured event', () => {
  const row = { 报名状态: '已确认', 处理说明: LEGACY_HONGYANG_AUTO_CONFIRM };
  const blood = { 地点: '浦口弘阳广场', 报名页配置: config({ blood: true }) };
  assert.equal(isLegacyHongyangAutoConfirmed(blood, row), true);
  assert.equal(isLegacyHongyangAutoConfirmed({ ...blood, 报名页配置: '{}' }, row), false);
  assert.equal(isLegacyHongyangAutoConfirmed({ ...blood, 地点: '新街口中央' }, row), false);
  assert.equal(isLegacyHongyangAutoConfirmed(blood, { ...row, 报名状态: '待筛选' }), false);
  assert.equal(isLegacyHongyangAutoConfirmed(null, row), false);
  assert.equal(
    isLegacyHongyangAutoConfirmedRegistration({
      blood: true,
      location: '浦口弘阳广场',
      status: '已确认',
      reason: LEGACY_HONGYANG_AUTO_CONFIRM,
    }),
    true,
  );
  assert.equal(isLegacyHongyangAutoConfirmedRegistration({ blood: false }), false);
});

test('leave eligibility closes with the activity and opens before the deadline', () => {
  const event = { 状态: '报名中', 报名日期: '2026-12-20', 报名页配置: '{}' };
  const row = { 报名状态: '待筛选' };
  const now = Date.parse('2026-12-10T00:00:00+08:00');
  assert.deepEqual(registrationLeavePolicy(event, row, { now }), {
    allowed: true,
    autoApproved: true,
    reason: '',
  });
  assert.deepEqual(registrationLeavePolicy({ ...event, 状态: '已结束' }, row, { now }), {
    allowed: false,
    autoApproved: false,
    reason: '活动已关闭，请联系负责人',
  });
  assert.equal(
    registrationLeavePolicy(event, row, { now, hasRecordedEvidence: true }).reason,
    '已有签到或审核记录，请联系负责人处理',
  );
  assert.equal(
    registrationLeavePolicy(event, row, { now: Date.parse('2026-12-21T00:00:00+08:00') }).reason,
    '活动已开始或日期已过，请联系负责人处理',
  );
});

test('the mail validator passes null through and rejects unknown tokens', () => {
  assert.equal(validateSuccessMail(null), null);
  assert.deepEqual(validateSuccessMail({ subject: ' 主题 ', text: ' 正文 ' }), {
    subject: '主题',
    text: '正文',
  });
  assert.throws(() => validateSuccessMail({ subject: 'a\nb', text: 'x' }), /单行文本/);
  assert.throws(() => validateSuccessMail({ subject: '{未知}', text: 'x' }), /不支持的邮件变量：未知/);
  assert.throws(() => validateSuccessMail({ subject: 'ok', text: 'x', extra: 1 }), /格式无效/);
});

test('a stored legacy subject renders under the new rule, an edited one does not', () => {
  const event = { 活动名称: '献血', 报名日期: '2026-12-20', 报名时段: '09:00-12:00', 地点: '新街口中央' };
  const row = { 姓名: '小明' };
  assert.equal(
    renderSuccessMail({ subject: '南大红会｜{活动名称}报名成功', text: '{姓名}' }, event, row).subject,
    '活动报名-献血报名成功',
  );
  assert.equal(
    renderSuccessMail({ subject: '我自己写的主题', text: '{姓名}' }, event, row).subject,
    '我自己写的主题',
  );
  assert.equal(renderSuccessMail(successMailDefaults, event, row).text.includes('新街口中央'), true);
  assert.equal(renderSuccessMail(null, event, row).subject, '活动报名-献血报名结果');
  assert.equal(renderSuccessMail(null, event, {}).text.includes('志愿者'), true);
});

test('registry hours fall back per type and a configured override wins', () => {
  assert.deepEqual(registryHours({ 报名页配置: config({ special: { type: 'province-service' } }) }), {
    travelHours: 2,
    trainingHours: 2,
    serviceHours: 4,
  });
  assert.deepEqual(registryHours({ 报名页配置: config({ special: { type: 'component-donation' } }) }), {
    travelHours: 1,
    trainingHours: 1,
    serviceHours: 4,
  });
  assert.deepEqual(
    registryHours({
      报名页配置: config({ special: { type: 'province-service' }, registryHours: { serviceHours: 6 } }),
    }),
    { serviceHours: 6 },
  );
  assert.equal(registryHours({ 报名页配置: '{}' }), null);
  assert.equal(registryHours({ 报名页配置: 'not json' }), null);
  assert.equal(registryHours(undefined), null);
});

test('a configured feedback template wins over the tag-derived IHL form', () => {
  assert.equal(activityFeedbackTemplate('同伴教育', undefined), 'ihl');
  assert.equal(activityFeedbackTemplate('同伴教育', 'simple-rating'), 'simple-rating');
  assert.equal(activityFeedbackTemplate('急救培训', undefined), null);
  assert.equal(activityTagGroup('同伴教育')?.name, '青年参与');
  assert.equal(activityTagGroup('不存在的标签'), undefined);
  assert.deepEqual([...ACTIVITY_FEEDBACK_CHOICES], ['simple-rating', 'short-summary']);
});