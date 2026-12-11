/**
 * Synthetic rows for the second (volunteer) SeaTable base, shaped exactly like
 * `volunteerRows()` returns them so the *real* projection logic in
 * `lib/events/volunteer-workflow.js` derives the overview — the fixture supplies
 * rows, never pre-computed counts.
 *
 * Covers all six readiness states plus an orphan check-in, so the console board
 * is exercised in its data state rather than only its empty/error faces.
 * In-memory only: no .env, no SeaTable, no writes to real business tables.
 */
import { registrationReadiness, summarizeVolunteerWorkflow } from '../../lib/events/volunteer-workflow.js';

const DAY = 86_400_000;

function dateAt(now, offsetDays) {
  return new Date(now - offsetDays * DAY).toISOString().slice(0, 10);
}

function link(...ids) {
  return ids.map((row_id) => ({ row_id }));
}

/** `maskedApplicant` — server.js:3043-3046. */
export function maskedApplicant(value) {
  const name = String(value || '').trim();
  return name ? `${name.slice(0, 1)}${name.length > 1 ? '＊'.repeat(Math.min(name.length - 1, 3)) : ''}` : '未填写';
}

/** `readMeta` — server.js:1678-1680. Synthetic reads are never truncated. */
export function readMeta(rows) {
  return rows?.readMeta || { total: Array.isArray(rows) ? rows.length : 0, truncated: false, maxRows: null };
}

export function seedVolunteerBase(now = Date.now()) {
  const registrations = [
    // 源表已录入：confirmed + verified + positive hours + entered.
    { _id: 'reg-01', 活动类别: '献血车专项', 活动名称: '仙林献血车志愿服务', 报名日期: dateAt(now, 6), 姓名: '陈嘉禾', 学号: '20240001', 报名时段: '上午 09:00–12:00', 岗位: '引导岗', 是否报名成功: true, 录入状态: '已录入', 志愿时长: 3, 签到表: link('chk-01') },
    { _id: 'reg-02', 活动类别: '献血车专项', 活动名称: '仙林献血车志愿服务', 报名日期: dateAt(now, 6), 姓名: '林知远', 学号: '20240002', 报名时段: '下午 14:00–17:00', 岗位: '登记岗', 是否报名成功: true, 录入状态: '已录入', 志愿时长: 3, 签到表: link('chk-02') },
    // 待录入：everything verified, hours known, but the source row is not entered yet.
    { _id: 'reg-03', 活动类别: '献血车专项', 活动名称: '仙林献血车志愿服务', 报名日期: dateAt(now, 6), 姓名: '苏念禾', 学号: '20240003', 报名时段: '上午 09:00–12:00', 岗位: '引导岗', 是否报名成功: true, 录入状态: '待录入', 志愿时长: 3, 签到表: link('chk-03') },
    // 待核定时长：verified check-in but no usable number.
    { _id: 'reg-04', 活动类别: '社区服务', 活动名称: '鼓楼社区急救宣讲', 报名日期: dateAt(now, 4), 姓名: '周砚清', 学号: '20240004', 报名时段: '晚间 18:30–20:30', 岗位: '讲师助理', 是否报名成功: true, 录入状态: '待录入', 志愿时长: '', 签到表: link('chk-04') },
    { _id: 'reg-05', 活动类别: '社区服务', 活动名称: '鼓楼社区急救宣讲', 报名日期: dateAt(now, 4), 姓名: '何听澜', 学号: '20240005', 报名时段: '晚间 18:30–20:30', 岗位: '签到岗', 是否报名成功: true, 录入状态: '待录入', 志愿时长: null, 签到表: link('chk-05') },
    // 待签到核验：confirmed, but no check-in evidence at all.
    { _id: 'reg-06', 活动类别: '社区服务', 活动名称: '鼓楼社区急救宣讲', 报名日期: dateAt(now, 4), 姓名: '沈砚舟', 学号: '20240006', 报名时段: '晚间 18:30–20:30', 岗位: '物料岗', 是否报名成功: true, 录入状态: '待录入', 志愿时长: 2, 签到表: [] },
    // 待名单确认：not yet marked as successfully registered.
    { _id: 'reg-07', 活动类别: '应急救护', 活动名称: '校运会急救值守', 报名日期: dateAt(now, 2), 姓名: '吴星阑', 学号: '20240007', 报名时段: '全天 08:00–17:00', 岗位: '急救值守', 是否报名成功: false, 录入状态: '', 志愿时长: '', 签到表: [] },
    { _id: 'reg-08', 活动类别: '应急救护', 活动名称: '校运会急救值守', 报名日期: dateAt(now, 2), 姓名: '郑云舒', 学号: '20240008', 报名时段: '全天 08:00–17:00', 岗位: '急救值守', 是否报名成功: false, 录入状态: '', 志愿时长: '', 签到表: [] },
    // 需核验：check-in exists but the student number does not match the registration.
    { _id: 'reg-09', 活动类别: '应急救护', 活动名称: '校运会急救值守', 报名日期: dateAt(now, 2), 姓名: '冯既白', 学号: '20240009', 报名时段: '全天 08:00–17:00', 岗位: '担架组', 是否报名成功: true, 录入状态: '待录入', 志愿时长: 4, 签到表: link('chk-09') },
    // 需核验：marked entered without the confirmed flag.
    { _id: 'reg-10', 活动类别: '同伴教育', 活动名称: '防艾同伴教育工作坊', 报名日期: dateAt(now, 9), 姓名: '许南舟', 学号: '20240010', 报名时段: '下午 15:00–17:00', 岗位: '主持', 是否报名成功: false, 录入状态: '已录入', 志愿时长: 2, 签到表: link('chk-10') },
    // 需核验：hours present but not a usable number.
    { _id: 'reg-11', 活动类别: '同伴教育', 活动名称: '防艾同伴教育工作坊', 报名日期: dateAt(now, 9), 姓名: '柳听雪', 学号: '20240011', 报名时段: '下午 15:00–17:00', 岗位: '助教', 是否报名成功: true, 录入状态: '已录入', 志愿时长: '两小时', 签到表: link('chk-11') },
    { _id: 'reg-12', 活动类别: '献血车专项', 活动名称: '苏州校区献血车值守', 报名日期: dateAt(now, 12), 姓名: '孟星辞', 学号: '20240012', 报名时段: '上午 09:00–12:00', 岗位: '引导岗', 是否报名成功: true, 录入状态: '已录入', 志愿时长: 3, 签到表: link('chk-12') },
    { _id: 'reg-13', 活动类别: '献血车专项', 活动名称: '苏州校区献血车值守', 报名日期: dateAt(now, 12), 姓名: '施砚秋', 学号: '20240013', 报名时段: '下午 14:00–17:00', 岗位: '登记岗', 是否报名成功: true, 录入状态: '待录入', 志愿时长: 3, 签到表: link('chk-13') },
    { _id: 'reg-14', 活动类别: '社区服务', 活动名称: '敬老院陪伴计划', 报名日期: dateAt(now, 15), 姓名: '柯望舒', 学号: '20240014', 报名时段: '上午 09:30–11:30', 岗位: '陪伴', 是否报名成功: true, 录入状态: '已录入', 志愿时长: 2, 签到表: link('chk-14') },
  ];

  const checkins = [
    { _id: 'chk-01', 姓名: '陈嘉禾', 学号: '20240001', 活动名称: link('reg-01'), 活动时间: `${dateAt(now, 6)}T09:05:00+08:00`, 已核对并录入: '已核对并录入' },
    { _id: 'chk-02', 姓名: '林知远', 学号: '20240002', 活动名称: link('reg-02'), 活动时间: `${dateAt(now, 6)}T14:02:00+08:00`, 已核对并录入: '已核对并录入' },
    { _id: 'chk-03', 姓名: '苏念禾', 学号: '20240003', 活动名称: link('reg-03'), 活动时间: `${dateAt(now, 6)}T09:11:00+08:00`, 已核对并录入: '' },
    { _id: 'chk-04', 姓名: '周砚清', 学号: '20240004', 活动名称: link('reg-04'), 活动时间: `${dateAt(now, 4)}T18:34:00+08:00`, 已核对并录入: '' },
    { _id: 'chk-05', 姓名: '何听澜', 学号: '20240005', 活动名称: link('reg-05'), 活动时间: `${dateAt(now, 4)}T18:31:00+08:00`, 已核对并录入: '' },
    // Identity mismatch → reg-09 lands in 需核验.
    { _id: 'chk-09', 姓名: '冯既白', 学号: '20249999', 活动名称: link('reg-09'), 活动时间: `${dateAt(now, 2)}T08:02:00+08:00`, 已核对并录入: '' },
    { _id: 'chk-10', 姓名: '许南舟', 学号: '20240010', 活动名称: link('reg-10'), 活动时间: `${dateAt(now, 9)}T15:03:00+08:00`, 已核对并录入: '已核对并录入' },
    { _id: 'chk-11', 姓名: '柳听雪', 学号: '20240011', 活动名称: link('reg-11'), 活动时间: `${dateAt(now, 9)}T15:06:00+08:00`, 已核对并录入: '已核对并录入' },
    { _id: 'chk-12', 姓名: '孟星辞', 学号: '20240012', 活动名称: link('reg-12'), 活动时间: `${dateAt(now, 12)}T09:01:00+08:00`, 已核对并录入: '已核对并录入' },
    { _id: 'chk-13', 姓名: '施砚秋', 学号: '20240013', 活动名称: link('reg-13'), 活动时间: `${dateAt(now, 12)}T14:08:00+08:00`, 已核对并录入: '' },
    { _id: 'chk-14', 姓名: '柯望舒', 学号: '20240014', 活动名称: link('reg-14'), 活动时间: `${dateAt(now, 15)}T09:33:00+08:00`, 已核对并录入: '已核对并录入' },
    // Orphan: points at a registration that does not exist.
    { _id: 'chk-orphan', 姓名: '待核验', 学号: '20240099', 活动名称: link('reg-missing'), 活动时间: `${dateAt(now, 3)}T10:00:00+08:00`, 已核对并录入: '' },
  ];

  const approvals = [
    { _id: 'apr-01', 活动名称: '仙林献血车志愿服务', 活动类别: '献血车专项', 活动日期: dateAt(now, 6), 负责人: '顾清和', 审批通过: true, 进程: '已完成' },
    { _id: 'apr-02', 活动名称: '鼓楼社区急救宣讲', 活动类别: '社区服务', 活动日期: dateAt(now, 4), 负责人: '白砚川', 审批通过: true, 进程: '已完成' },
    { _id: 'apr-03', 活动名称: '校运会急救值守', 活动类别: '应急救护', 活动日期: dateAt(now, 2), 负责人: '温辞', 审批通过: false, 进程: '待秘书处复核' },
    { _id: 'apr-04', 活动名称: '防艾同伴教育工作坊', 活动类别: '同伴教育', 活动日期: dateAt(now, 9), 负责人: '邵听雨', 审批通过: false, 进程: '待指导老师确认' },
    { _id: 'apr-05', 活动名称: '苏州校区献血车值守', 活动类别: '献血车专项', 活动日期: dateAt(now, 12), 负责人: '祁望', 审批通过: true, 进程: '已完成' },
    { _id: 'apr-06', 活动名称: '敬老院陪伴计划', 活动类别: '社区服务', 活动日期: dateAt(now, 15), 负责人: '路遥', 审批通过: false, 进程: '' },
  ];

  const profiles = registrations.map((row) => ({ _id: `profile-${row.学号}`, 学号: row.学号, 姓名: row.姓名 }));
  const hours = registrations.filter((row) => row.录入状态 === '已录入').map((row) => ({ _id: `hours-${row._id}`, 学号: row.学号, 志愿时长: row.志愿时长 }));

  return { registrations, checkins, approvals, profiles, hours };
}

/** server.js:3063-3075 — fixture cells are plain strings, so this is the scalar path. */
function cellText(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  return String(value).trim() || fallback;
}

/** server.js:3054-3058 — fixture flags are real booleans. */
function isFlagOn(value) {
  if (value === true) return true;
  if (value === false || value === null || value === undefined) return false;
  return /^(true|是|yes|y|1|开启|成功|通过|已报名|已核对|已录入)$/i.test(String(value).trim());
}

/**
 * Assembly transcribed from `getVolunteerOverview` (server.js:3169-3213). The
 * readiness/aggregate logic itself is the real lib module, not a re-derivation.
 */
export function volunteerOverviewPayload({ registrations, checkins, approvals, profiles, hours }) {
  const workflow = summarizeVolunteerWorkflow(registrations, checkins);
  const registrationsById = new Map(registrations.map((row) => [row._id, row]));
  const checkinsById = new Map(checkins.map((row) => [row._id, row]));
  const approvalQueue = approvals.slice(-8).reverse().map((row) => ({
    activity: cellText(row['活动名称'], '未命名活动'),
    type: cellText(row['活动类别'], '活动'),
    date: row['活动日期'] || null,
    owner: maskedApplicant(cellText(row['负责人'])),
    status: isFlagOn(row['审批通过']) ? '已通过' : cellText(row['进程'], '待处理'),
    progress: cellText(row['进程']),
  }));
  const recentCheckins = checkins.slice(-8).reverse().map((row) => ({
    activity: cellText((Array.isArray(row['活动名称']) ? row['活动名称'] : [])
      .map((link) => registrationsById.get(link?.row_id || link)?.['活动名称']).filter(Boolean), '关联待核验'),
    name: maskedApplicant(cellText(row['姓名'])),
    time: row['活动时间'] || row['创建时间'] || null,
    verified: row['已核对并录入'] === '已核对并录入',
  }));
  const pendingHours = registrations.map((row) => ({ row, readiness: registrationReadiness(row, checkinsById) }))
    .filter((item) => ['待录入', '待核定时长', '需核验'].includes(item.readiness.state));
  const hoursQueue = pendingHours.slice(-50).reverse().map(({ row, readiness }) => ({
    id: row._id,
    activity: cellText(row['活动名称'], '未命名活动'),
    date: row['报名日期'] || null,
    slot: cellText(row['报名时段']),
    position: cellText(row['岗位']),
    name: maskedApplicant(cellText(row['姓名'])),
    hours: readiness.hours == null ? '待核定' : String(readiness.hours),
    status: readiness.state,
    entryStatus: cellText(row['录入状态'], '未填写'),
    statusSource: 'derived',
    problems: readiness.problems,
  }));
  return {
    ok: true,
    source: {
      baseUuid: 'synthetic-volunteer-base',
      readOnly: true,
      tables: ['活动报名总表', '活动签到', '登记审批', '个人主页（编辑版）', '活动及时长汇总表'],
      reads: { registrations: readMeta(registrations), checkins: readMeta(checkins), approvals: readMeta(approvals), profiles: readMeta(profiles), hours: readMeta(hours) },
    },
    stats: { memberProfiles: profiles.length, registrations: registrations.length, checkins: checkins.length, approvals: approvals.length, eventCount: workflow.groups.length, hoursQueue: pendingHours.length },
    workflow: { states: workflow.states, orphanCheckins: workflow.orphanCheckins, complete: ![registrations, checkins].some((rows) => readMeta(rows).truncated), evidence: '报名记录ID与签到关联双向核验；录入状态来自活动报名总表', queueShown: hoursQueue.length, verifiedCheckins: workflow.registrationsWithVerifiedCheckin },
    events: workflow.groups.sort((a, b) => b.registrations - a.registrations).slice(0, 12),
    approvalQueue,
    recentCheckins,
    hoursQueue,
  };
}