import { missingProfileFields } from '../../public/app/shared/profile-completeness.js';
import { registrationLeavePolicy } from '../../public/app/shared/registration-leave.js';
import { projectEventGroups, projectEventsFrom } from '../../public/app/shared/activity-projects.js';
import { publishedRosterRow } from '../../public/app/shared/roster-review.js';
import { registryType } from './special-registry.js';
import { registrationResult, workflowConfig } from './blood-roster.js';
import { ordinaryConfig } from './ordinary-groups.js';
import { isRunningLedgerRow, isWorkspaceHoursRow } from './running-review.js';
import { attendanceWindowOpen } from './attendance-window.js';

function belongsTo(row, account) {
  return row['账号ID'] === account.accountId ||
    (account.emailVerified === true && row['账号ID'] === `manual:${account.studentId}` &&
     row['学号'] === account.studentId && row['姓名'] === account.realName);
}

function profileHours(profile) {
  if (!profile) return null;
  const totalHours = Number(profile['志愿时长']);
  const serviceHours = String(profile['明细摘要'] || '').startsWith('hours-v2:')
    ? Math.max(0, totalHours - Number(profile['培训时长'] || 0) - Number(profile['交通时长'] || 0))
    : totalHours;
  return { serviceHours, totalHours, trainingHours: Number(profile['培训时长']), travelHours: Number(profile['交通时长']) };
}

// hoursProgress looks up rows both by registration ID and by posting key.
// Keep mismatched and duplicate evidence in table order so conflicts remain visible.
function indexEvidence(own, ledger) {
  const byRegistration = new Map();
  const byPostingKey = new Map();
  for (const row of own) {
    const bucket = { rows: [], recorded: false, running: false };
    byRegistration.set(row._id, bucket);
    byPostingKey.set(`FINAL:${row._id}`, bucket);
    byPostingKey.set(`SERVICE:${row._id}`, bucket);
  }
  for (const line of ledger) {
    const direct = byRegistration.get(line['报名行ID']);
    if (direct) {
      direct.rows.push(line);
      direct.recorded = true;
      if (isRunningLedgerRow(line)) direct.running = true;
    }
    const keyed = byPostingKey.get(line['幂等键']);
    if (keyed && keyed !== direct) keyed.rows.push(line);
  }
  return byRegistration;
}

// These indexes live only for this response. First matches retain the original table order.
function registrationViews(own, account, workflow, { events, ledger }, byActivity) {
  if (!own.length) return [];
  const sources = new Map();
  for (const event of events) {
    const ids = workflowConfig(event)?.sourceActivityIds;
    if (Array.isArray(ids)) {
      for (const id of ids) if (!sources.has(id)) sources.set(id, event._id);
    }
  }
  const projects = projectEventGroups(events);
  const submitted = new Map();
  const evidence = indexEvidence(own, ledger);
  return own.map(row => {
    const id = row['活动ID'];
    const event = byActivity.get(id);
    const history = evidence.get(row._id);
    const config = workflowConfig(event || {});
    const group = projectEventsFrom(projects, event || {});
    if (!submitted.has(group)) {
      submitted.set(group, group.some(item => workflowConfig(item).runningReview?.status === 'submitted'));
    }
    const direct = row['账号ID'] === account.accountId;
    const absence = event?.bloodAbsences?.[row._id];
    return {
      eventId: sources.get(id) || event?._id || '',
      code: row['报名ID'], date: row['报名日期'], slot: row['报名时段'], position: row['岗位'],
      status: row['报名状态'], entryStatus: row['录入状态'],
      ...(workflow.hoursProgress ? { hours: workflow.hoursProgress(row, history.rows, events) } : {}),
      category: row['活动类型'] ? row['活动类别'] : '', region: row['地区'] || '',
      tableHours: row['志愿时长'] === '' || row['志愿时长'] == null ? null : Number(row['志愿时长']),
      remark: row['备注'] || '', notes: row['注意事项'] || '',
      result: row['报名状态'] === '待筛选' ? '名单确认中' : registrationResult(row),
      leaveStatus: row['请假状态'] || '',
      leaveAllowed: direct && registrationLeavePolicy(event, row, {
        hasRecordedEvidence: history.recorded,
        reviewLocked: submitted.get(group) || history.running,
      }).allowed,
      reason: row['处理说明'] || '', leaveReason: row['请假原因'] || '',
      absence: absence?.reason || '', weekArchived: Boolean(config.bloodWeekArchive),
      attendanceOpen: direct && !absence &&
        (workflow.attendanceOpen?.(event, events, row, group) ?? attendanceWindowOpen(event, events, Date.now())),
      attendanceSubmitted: Boolean(row['签到照片ID']),
      eventName: row['活动名称'] || event?.['活动名称'] || '', location: row['地点'] || event?.['地点'] || '',
      eventStatus: event?.['状态'] || '', stopReason: event?.['停点说明'] || '',
      blood: Boolean(config.blood), ordinary: ordinaryConfig(event || {}),
    };
  });
}

export function memberOverview(account, workflow, data, requests, { platformHours, hoursUnavailable }) {
  const byActivity = new Map();
  for (const event of data.events) {
    const id = event['活动ID'];
    if (!byActivity.has(id)) byActivity.set(id, event);
  }
  const own = [];
  for (const row of data.registrations) {
    if (!belongsTo(row, account)) continue;
    const event = byActivity.get(row['活动ID']);
    if (registryType(event) !== 'component-donation') own.push(publishedRosterRow(event, row));
  }
  const ownEvents = new Set(own.map(row => row['活动ID']));
  const sync = workflow.memberHoursSync?.(own);
  return {
    ok: true,
    attendanceRequests: requests,
    sync: {
      lastRunAt: sync?.lastRunAt || null, nextAt: sync?.nextAt || null,
      mode: 'table_automation', label: '由 NJUTable 自动化更新',
    },
    participant: {
      missing: missingProfileFields(account),
      ...(account.qualificationState ? { qualificationState: account.qualificationState } : {}),
      realName: account.realName || '', email: account.email || '', campus: account.campus || '',
      studentId: account.studentId || '', department: account.department || '', grade: account.grade || '',
    },
    registrations: registrationViews(own, account, workflow, data, byActivity),
    ledger: data.ledger.filter(row => row['账号ID'] === account.accountId && !isWorkspaceHoursRow(row))
      .map(row => ({
        status: row['状态'], serviceHours: Number(row['服务时长']),
        trainingHours: Number(row['培训时长']), travelHours: Number(row['交通时长']),
      })),
    profile: profileHours(data.profiles.find(row => row['账号ID'] === account.accountId)),
    platformHours, hoursUnavailable,
    events: data.events.filter(row => ownEvents.has(row['活动ID']))
      .map(row => ({ activityId: row['活动ID'], name: row['活动名称'] })),
  };
}
