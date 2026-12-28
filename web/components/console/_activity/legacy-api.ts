'use client';

/**
 * 历史 / 献血工作区（分支 7）与登记总表（分支 1）的端点 —— 主代理独占，第二波各片只读。
 *
 * 只承载 `roster-api.ts` / `registry-api.ts` / `draft-api.ts` 里**没有**的读写；
 * 已有的读者一律复用，不在此重复声明（§6.6 #10：`readActivityDetail` 是唯一权威详情读取器）。
 *
 * 全部走 `lib/api` 的 `request`：它自己已经发一条 `api` 遥测，**不得**再包
 * `timeBrowserPhase(…, 'api')`。
 *
 * 路径逐条取证自原生（见 /tmp/native-legacy-map.md §2.5 / §3.1）：
 *  - `directory?event=`            legacy-activity-workspace.js:298（`{fresh:true}`）
 *  - `events/{id}/mail-status`     activity-management.js:119（**per-event**，不是全局 /mail-status）
 *  - `events/{id}/{action}`        activity-management.js:161（finalize-roster | notify-results）
 *  - `events/{id}/notify-results`  activity-management.js:165（空 body 续投，直到 !remaining）
 *  - `events/{id}/reopen-roster`   activity-management.js:173
 *  - `events/{id}/batch-decide`    activity-management.js:376（`decision:'reset'`）
 *  - `registrations/{id}/confirm`  legacy-activity-workspace.js:242
 *  - `events/{id}/stop`            legacy-activity-workspace.js:170
 *  - `events/{id}/source-registration` legacy-activity-workspace.js:331
 *  - `PATCH events/{id}`           legacy-activity-workspace.js:136
 *  - `events/{id}/schedule-total`  special-schedule-total.js:10（`{fresh:true}`）
 *  - `events/{id}/hours-absence|submit-hours|return-hours` hours-submission-panel.js:22
 */
import { request } from '@/lib/api';
import {
  EVENT_ROOT,
  REGISTRATION_ROOT,
  WORKFLOW_ROOT,
  eventBase,
  type MailStatusItem,
  type ParticipantRow,
} from './roster-api';

/* ------------------------------------------------------------------ *
 *  payload shapes
 * ------------------------------------------------------------------ */

/** `GET {WORKFLOW_ROOT}/directory?event={id}` —— 原生只读 participants 与 profileWarning。 */
export interface ActivityDirectoryPayload {
  ok?: boolean;
  participants?: ParticipantRow[];
  profileWarning?: unknown;
  [key: string]: unknown;
}

export interface EventMailStatusPayload {
  ok?: boolean;
  items?: MailStatusItem[];
  [key: string]: unknown;
}

/**
 * `deliver()` 的循环回执（activity-management.js:162-167）。
 * `unknown` 是**状态待核对**的收件人，原生绝不把它推断成失败。
 */
export interface RosterDeliveryResult {
  delivered: number;
  total: number;
  failedCount: number;
  remaining: boolean;
  unknown: string[];
  [key: string]: unknown;
}

export interface RosterDeliveryPayload {
  ok?: boolean;
  result: RosterDeliveryResult;
  [key: string]: unknown;
}

/** `special-schedule-total.js:12` 的九列投影。 */
export interface ScheduleTotalRow {
  date?: string;
  slot?: string;
  location?: string;
  name?: string;
  studentId?: string;
  status?: string;
  hoursStatus?: string;
  serviceHours?: string | number | null;
  archived?: boolean;
}

export interface ScheduleTotalPayload {
  ok?: boolean;
  sessionCount: number;
  participantCount: number;
  rows: ScheduleTotalRow[];
}

/** `hours-submission-panel.js:12` 的整份时长表状态。 */
export interface HoursSheetState {
  revision?: number;
  phase?: string;
  returnReason?: string;
  absences?: Record<string, { reason?: string } | undefined>;
}

/* ------------------------------------------------------------------ *
 *  reads
 * ------------------------------------------------------------------ */

export function readActivityDirectory(eventId: string): Promise<ActivityDirectoryPayload> {
  return request<ActivityDirectoryPayload>(
    `${WORKFLOW_ROOT}/directory?event=${encodeURIComponent(eventId)}&fresh=true`,
  );
}

/** per-event 邮件状态；调用方自己维护 `++sequence` 竞态守卫（原生 :118-120）。 */
export function readEventMailStatus(eventId: string): Promise<EventMailStatusPayload> {
  return request<EventMailStatusPayload>(`${eventBase(eventId)}/mail-status`);
}

export function readScheduleTotal(eventId: string): Promise<ScheduleTotalPayload> {
  return request<ScheduleTotalPayload>(`${eventBase(eventId)}/schedule-total?fresh=true`);
}

/* ------------------------------------------------------------------ *
 *  roster writes（分支 7 的 rosterPanel）
 * ------------------------------------------------------------------ */

export type RosterDeliveryAction = 'finalize-roster' | 'notify-results';

/** `{token, retry}` —— 与 `sendNotifyResults` 的 `{repeat,requestId,ids}` 是**不同**的调用。 */
export function deliverRoster(
  eventId: string,
  action: RosterDeliveryAction,
  body: { token?: string; retry?: boolean },
): Promise<RosterDeliveryPayload> {
  return request<RosterDeliveryPayload>(`${eventBase(eventId)}/${action}`, { method: 'POST', body });
}

/** 空 body 续投，原生 :165 的 `while(!result.remaining)` 循环用它。 */
export function drainRosterNotifications(eventId: string): Promise<RosterDeliveryPayload> {
  return request<RosterDeliveryPayload>(`${eventBase(eventId)}/notify-results`, { method: 'POST', body: {} });
}

export function reopenRoster(eventId: string, token?: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/reopen-roster`, { method: 'POST', body: { token } });
}

/**
 * `decision:'reset'`（activity-management.js:376）不在 `decideRegistrations` 的
 * `'confirm'|'reject'` union 里。刻意独立成读者，不去放宽切片 C 的冻结签名。
 */
export function resetRegistrationDecision(
  eventId: string,
  ids: readonly string[],
  token?: string,
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/batch-decide`, {
    method: 'POST',
    body: { ids: [...ids], decision: 'reset', token },
  });
}

/* ------------------------------------------------------------------ *
 *  registration writes（分支 7 的看板 / 名单）
 * ------------------------------------------------------------------ */

export function confirmRegistration(registrationId: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${REGISTRATION_ROOT}/${encodeURIComponent(registrationId)}/confirm`, { method: 'POST', body: {} });
}

/**
 * 原生 `reasonAction(label, path)`：path 是相对 `/api/volunteer/workflow` 的后缀，
 * 由调用方拼（`/registrations/{id}/reject`、`/registrations/{id}/leave-approve` …）。
 * `reopen` 只在 generatedBlood 的 reject 上出现（legacy-activity-workspace.js:245）。
 */
export function postRegistrationReason(
  path: string,
  body: { reason: string; reopen?: boolean },
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${WORKFLOW_ROOT}${path}`, { method: 'POST', body });
}

/* ------------------------------------------------------------------ *
 *  event writes（分支 7 的工具条）
 * ------------------------------------------------------------------ */

export function stopBloodSession(
  eventId: string,
  reason: string,
  ids?: string[],
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/stop`, { method: 'POST', body: ids ? { reason, ids } : { reason } });
}

/** 恢复停点：清除所选班次的平台停点决策，报名与签到窗口随之恢复。 */
export function resumeBloodSession(eventId: string, ids?: string[]): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/resume-stop`, { method: 'POST', body: ids ? { ids } : {} });
}

export type SourceRegistrationScope = 'event' | 'project' | 'selection';

/**
 * `revision` 是乐观并发号：批量选择时原生写 0（legacy-activity-workspace.js:330）。
 * 失败分支原生**先** `onChanged().catch(()=>{})` **再**报错（:333），顺序保留。
 */
export function setSourceRegistration(
  eventId: string,
  body: { enabled: boolean; scope: SourceRegistrationScope; revision: number; ids?: string[] },
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/source-registration`, { method: 'POST', body });
}

/** 场次信息编辑（legacy-activity-workspace.js:136-142）。 */
export interface SessionInformationValues {
  name: string;
  date: string;
  slot: string;
  location: string;
  capacity: string;
  serviceHours: string;
  trainingHours: string;
  travelHours: string;
  work: string;
  position: string;
  region: string;
}

export function patchSessionInformation(
  eventId: string,
  body: SessionInformationValues,
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${EVENT_ROOT}/${encodeURIComponent(eventId)}`, { method: 'PATCH', body });
}

/* ------------------------------------------------------------------ *
 *  整份时长表（hours-submission-panel.js:22，三个 action 共用 revision）
 * ------------------------------------------------------------------ */

export function markHoursAbsence(
  eventId: string,
  body: { revision?: number; registrationId: string; reason: string | null },
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/hours-absence`, { method: 'POST', body });
}

export function submitHoursSheet(
  eventId: string,
  body: { revision?: number },
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/submit-hours`, { method: 'POST', body });
}

export function returnHoursSheet(
  eventId: string,
  body: { revision?: number; reason: string },
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/return-hours`, { method: 'POST', body });
}