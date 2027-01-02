'use client';

/**
 * 名单 / 初审 / 终审 / 补录 / 导出端点（切片 C 独占）—— CONSOLE_ACTIVITY_SPEC §3.3–3.4
 *
 * A 的 `activity-api.ts` 与 B 的 `draft-api.ts` 不在这里改动；本文件只承载
 * 报名名单（分支 4）、进行中（分支 5）、终审（分支 6）与两个信息抽屉的读写。
 *
 * 全部调用走 `lib/api` 的 `request` / `requestBlob`：它们各自已经发一条 `api` /
 * `binary` 遥测记录，**不得**再包 `timeBrowserPhase(…, 'api')`（会双记并把 4xx/5xx
 * 伪装成 network）。
 *
 * 路径取证：`final-hours` 的 action 名是隐式的（`workflow-api.js:461` 的正则
 * `final-hours(?:-(export|download|mail|participants))?`，无后缀即 `review`），
 * 所以不存在 `final-hours-review` 这个路径，不要「补全」后缀。
 */
import { useCallback, useEffect, useRef } from 'react';
import { request, requestBlob, type BlobPayload } from '@/lib/api';
import type { CatalogEvent } from './workspace-model';
import type { ManualHoursDraft } from './registry-api';

export const WORKFLOW_ROOT = '/api/volunteer/workflow';
export const EVENT_ROOT = `${WORKFLOW_ROOT}/events`;
export const REGISTRATION_ROOT = `${WORKFLOW_ROOT}/registrations`;
export const ACTIVITY_STATISTICS_ENDPOINT = `${WORKFLOW_ROOT}/activity-statistics`;
export const MAIL_STATUS_ENDPOINT = `${WORKFLOW_ROOT}/mail-status`;
export const HOURS_SUPPLEMENT_DIRECTORY_ENDPOINT = `${WORKFLOW_ROOT}/hours-supplement-directory`;

/** `fresh=true` 绕过服务端投影缓存（原生 load({fresh:true})）。 */
export function eventBase(eventId: string): string {
  return `${EVENT_ROOT}/${encodeURIComponent(eventId)}`;
}

function freshQuery(fresh?: boolean): string {
  return fresh ? '?fresh=true' : '';
}

/* ------------------------------------------------------------------ *
 *  payload shapes
 * ------------------------------------------------------------------ */

/** 报名行：中文键来自服务端投影，`_id` 是增量更新的 key（§5.1）。 */
export interface RegistrationRow {
  _id: string;
  报名ID?: string;
  活动ID?: string;
  账号ID?: string;
  姓名?: string;
  学号?: string;
  部门?: string;
  校区?: string;
  岗位?: string;
  报名日期?: string;
  报名时段?: string;
  报名状态?: string;
  请假状态?: string;
  请假原因?: string;
  处理说明?: string;
  签到照片ID?: string;
  签到行ID?: string;
  地点?: string;
  创建时间?: string;
  [key: string]: unknown;
}

export interface ParticipantRow {
  accountId?: string;
  organizationDepartment?: string;
  [key: string]: unknown;
}

export interface LedgerRow {
  报名行ID?: string;
  活动ID?: string;
  服务时长?: string | number;
  培训时长?: string | number;
  交通时长?: string | number;
  [key: string]: unknown;
}

/** E1 `GET {base}/detail`。 */
export interface ActivityDetailPayload {
  ok?: boolean;
  events: CatalogEvent[];
  registrations: RegistrationRow[];
  participants?: ParticipantRow[];
  ledger?: LedgerRow[];
  displayNames?: Record<string, string>;
  [key: string]: unknown;
}

/** E3 `GET {base}/workspace-content`。 */
export interface WorkspaceContentPayload {
  ok?: boolean;
  result: {
    content: Record<string, unknown>;
    version?: number;
    token?: string;
    canEdit?: boolean;
    pendingEdit?: unknown;
    lastEdit?: unknown;
  };
}

/** E22 邮件状态：读失败**不推断**发送结果（§5.2 保留不推断语义）。 */
export type MailStatus = 'sent' | 'failed' | 'not_sent' | 'unknown';

export interface MailStatusItem {
  id: string;
  status: MailStatus;
  sentAt?: string;
  reason?: string;
}

export interface MailStatusPayload {
  ok?: boolean;
  items: MailStatusItem[];
  missing?: string[];
}

/** E20 批量判定结果里可能带回邮件投递状态。 */
export interface BatchDecidePayload {
  ok?: boolean;
  result?: Record<string, unknown>;
  mailPending?: boolean;
  mail?: MailStatusItem[];
}

/** E24 逐条部分成功：必须按条显示 message（§4.5）。 */
export interface BatchRegistrationResult {
  id: string;
  ok: boolean;
  result?: unknown;
  message?: string;
}

export interface BatchRegistrationPayload {
  ok?: boolean;
  results: BatchRegistrationResult[];
  mailPending?: boolean;
}

/** E21 收件核验预览 / 发送回执。 */
export interface NotifyPreviewItem {
  id: string;
  name?: string;
  email?: string;
  reason?: string;
  information?: string;
}

export interface NotifyPreviewPayload {
  ok?: boolean;
  items: NotifyPreviewItem[];
}

export interface NotifySendResult {
  id: string;
  status: 'sent' | 'failed' | 'unknown';
  reason?: string;
}

export interface NotifySendPayload {
  ok?: boolean;
  results: NotifySendResult[];
}

/** R1 负责人初审台账。 */
export interface RunningReviewEntry {
  id: string;
  serviceHours?: string | number;
  trainingHours?: string | number;
  travelHours?: string | number;
  decision?: string;
  reason?: string;
  evidenceChecked?: boolean;
  attendanceUrl?: string;
  [key: string]: unknown;
}

export interface SupplementRow {
  id: string;
  name?: string;
  studentId?: string;
  department?: string;
  position?: string;
  positionLabel?: string;
  serviceHours?: string | number;
  trainingHours?: string | number;
  travelHours?: string | number;
  approval?: string;
  canRevoke?: boolean;
  [key: string]: unknown;
}

export interface RunningReviewPayload {
  ok?: boolean;
  result: {
    entries: RunningReviewEntry[];
    canRecord: boolean;
    canRecordReason?: string;
    status?: string;
    token?: string;
    supplements?: SupplementRow[];
  };
}

/** F1 终审时长表。 */
export interface FinalHoursRow {
  id: string;
  index?: number;
  name?: string;
  department?: string;
  studentId?: string;
  location?: string;
  dates?: string;
  trainingHours?: string | number;
  travelHours?: string | number;
  serviceHours?: string | number;
  work?: string;
  remark?: string;
  decision?: string;
  reason?: string;
  evidenceChecked?: boolean;
  memberIds?: string[];
  manual?: boolean;
  manualApproval?: string;
  [key: string]: unknown;
}

export interface HoursProgressRow {
  sourceKey?: string;
  name?: string;
  studentId?: string;
  date?: string;
  slot?: string;
  label?: string;
  reason?: string;
  code?: string;
  summarySynced?: boolean;
  needsPostingReview?: boolean;
  hours?: { serviceHours?: string | number; trainingHours?: string | number; travelHours?: string | number };
  [key: string]: unknown;
}

export interface FinalHoursPosition {
  id: string;
  name: string;
  event?: CatalogEvent;
  [key: string]: unknown;
}

export interface FinalHoursPayload {
  ok?: boolean;
  result: {
    rows: FinalHoursRow[];
    canEdit: boolean;
    status?: string;
    token?: string;
    positions?: FinalHoursPosition[];
    hoursProgress?: HoursProgressRow[];
    mailStatus?: string;
    sourceDrift?: boolean;
    pendingManual?: unknown;
    pendingRequests?: ManualHoursDraft[];
  };
}

export interface HoursPostingPayload {
  ok?: boolean;
  result: { posted?: number; total?: number; message?: string; [key: string]: unknown };
}

/** `manualHoursInput`（lib/events/manual-hours.js:11-21）的键闭集。 */
export interface ManualHoursDetails {
  serviceHours: string;
  trainingHours: string;
  travelHours: string;
  work: string;
  location: string;
  dates: string;
}

export interface ManualHoursInput {
  requestId: string;
  eventId: string;
  token?: string;
  month?: string;
  accountId?: string;
  name: string;
  studentId: string;
  department: string;
  email?: string;
  reason: string;
  evidenceChecked: true;
  details: ManualHoursDetails;
}

export interface SupplementDirectoryItem {
  accountId: string;
  name?: string;
  studentId?: string;
  department?: string;
}

export interface SupplementDirectoryPayload {
  ok?: boolean;
  items: SupplementDirectoryItem[];
}

export interface HoursSupplementPayload {
  ok?: boolean;
  result: { canSupplement?: boolean; [key: string]: unknown };
}

/** E25 签到核验明细。 */
export interface AttendanceDetailPayload {
  ok?: boolean;
  name?: string;
  studentId?: string;
  submittedAt?: string;
  verified?: { at?: string } | false;
  hasPhoto?: boolean;
  warnings?: string[];
  legacy?: { time?: string; note?: string; status?: string; photos?: string[] }[];
}

/** E11/E12 通知信息。 */
export interface RegistrationContactPayload {
  ok?: boolean;
  result: {
    contact: { qqGroup?: string; invitation?: string; notes?: string };
    canEdit: boolean;
    token?: string;
  };
}

/** E13/E14 活动信息修改：**服务端展开返回**，values/token 在顶层。 */
export interface AdminInformationValues {
  name?: string;
  description?: string;
  notice?: string;
  qqGroup?: string;
  invitation?: string;
  notes?: string;
  serviceHours?: string | number;
  trainingHours?: string | number;
  travelHours?: string | number;
}

export interface AdminInformationPayload {
  ok?: boolean;
  values: AdminInformationValues;
  token?: string;
}

/** E32 分类统计。 */
export interface StatisticsMetricRow {
  name?: string;
  held?: number;
  applicants?: number;
  participations?: number;
}

export interface StatisticsGroup extends StatisticsMetricRow {
  items: StatisticsMetricRow[];
}

export interface StatisticsDetailRow extends StatisticsMetricRow {
  id: string;
  date?: string;
}

export interface ActivityStatisticsPayload {
  ok?: boolean;
  result: {
    criterion: string;
    groups: StatisticsGroup[];
    totals: StatisticsMetricRow;
    details?: StatisticsDetailRow[];
  };
}

/* ------------------------------------------------------------------ *
 *  reads
 * ------------------------------------------------------------------ */

export function readActivityDetail(eventId: string, options: { fresh?: boolean } = {}): Promise<ActivityDetailPayload> {
  return request<ActivityDetailPayload>(`${eventBase(eventId)}/detail${freshQuery(options.fresh)}`);
}

export function readActivityInformation(eventId: string): Promise<{ ok?: boolean; events: CatalogEvent[] }> {
  return request(`${eventBase(eventId)}/information`);
}

export function readWorkspaceContent(eventId: string, options: { fresh?: boolean } = {}): Promise<WorkspaceContentPayload> {
  return request<WorkspaceContentPayload>(`${eventBase(eventId)}/workspace-content${freshQuery(options.fresh)}`);
}

export function readRunningReview(eventId: string): Promise<RunningReviewPayload> {
  return request<RunningReviewPayload>(`${eventBase(eventId)}/running-review`);
}

export function readFinalHours(eventId: string, options: { fresh?: boolean } = {}): Promise<FinalHoursPayload> {
  return request<FinalHoursPayload>(`${eventBase(eventId)}/final-hours${freshQuery(options.fresh)}`);
}

export function readHoursPosting(eventId: string): Promise<HoursPostingPayload> {
  return request<HoursPostingPayload>(`${eventBase(eventId)}/hours-posting`);
}

export function readHoursSupplement(eventId: string): Promise<HoursSupplementPayload> {
  return request<HoursSupplementPayload>(`${eventBase(eventId)}/hours-supplement`);
}

/** E29：`q.trim().length < 2` 时服务端直接返回空数组，不必额外请求。 */
export function readSupplementDirectory(eventId: string, q: string): Promise<SupplementDirectoryPayload> {
  const query = new URLSearchParams({ event: eventId, q });
  return request<SupplementDirectoryPayload>(`${HOURS_SUPPLEMENT_DIRECTORY_ENDPOINT}?${query}`);
}

export function readAttendanceDetail(registrationId: string): Promise<AttendanceDetailPayload> {
  return request<AttendanceDetailPayload>(`${REGISTRATION_ROOT}/${encodeURIComponent(registrationId)}/attendance-detail`);
}

export function registrationPhotoUrl(registrationId: string): string {
  return `${REGISTRATION_ROOT}/${encodeURIComponent(registrationId)}/photo`;
}

/**
 * E22：去重后 1–50 个 id。空集合不发请求（服务端 400「缺少活动标识」），
 * 超过 50 由调用方分片，这里只负责单片。
 */
export const MAIL_STATUS_LIMIT = 50;

export function readMailStatus(ids: readonly string[]): Promise<MailStatusPayload> {
  const unique = [...new Set(ids.filter(Boolean))];
  return request<MailStatusPayload>(`${MAIL_STATUS_ENDPOINT}?ids=${encodeURIComponent(unique.join(','))}`);
}

/**
 * 原生 host（activity-workspace-page.js:382-386）一次取回整个项目全部场次的
 * 邮件状态：`ids` 是**场次 id**，返回的 `items[].id` 才是报名行 id。
 * 服务端上限 50（workflow-api.js:395），所以这里分片后合并。
 */
export async function readMailStatusForEvents(eventIds: readonly string[]): Promise<MailStatusItem[]> {
  const unique = [...new Set(eventIds.filter(Boolean))];
  const items: MailStatusItem[] = [];
  for (let index = 0; index < unique.length; index += MAIL_STATUS_LIMIT) {
    const payload = await readMailStatus(unique.slice(index, index + MAIL_STATUS_LIMIT));
    items.push(...(payload.items ?? []));
  }
  return items;
}

/** 原生 activity-workspace-page.js:31 的 config()，逐字保留（解析失败回落 {}）。 */
export interface RosterConfig {
  bookingMode?: string;
  workspaceSubmission?: boolean;
  approval?: { mode?: string };
  sourceActivityIds?: string[];
  [key: string]: unknown;
}

export function rosterConfig(event: { 报名页配置?: string } | null | undefined): RosterConfig {
  try {
    return JSON.parse(event?.['报名页配置'] || '{}') as RosterConfig;
  } catch {
    return {};
  }
}

/** `approvalAccess` 在 CatalogEvent 上是 unknown（中文键服务端投影），这里收口。 */
export interface ApprovalAccess {
  required?: boolean;
  canReview?: boolean;
  canManageRegistration?: boolean;
  canEditInformation?: boolean;
  canEditReason?: string;
  canPublish?: boolean;
  canReopenRegistration?: boolean;
}

// `object` rather than a weak `{ approvalAccess?: unknown }`: CatalogEvent is an
// interface, so it has no implicit index signature and shares no property with
// an all-optional target (TS2559).
export function approvalAccessOf(event: object | null | undefined): ApprovalAccess {
  return ((event as { approvalAccess?: unknown } | null | undefined)?.approvalAccess ?? {}) as ApprovalAccess;
}

export function rosterTokenOf(event: object | null | undefined): string | undefined {
  const token = (event as { rosterToken?: unknown } | null | undefined)?.rosterToken;
  return typeof token === 'string' ? token : undefined;
}

/** 中文键投影的值是 unknown；渲染与拼接前收口成字符串，0 保留 '0'。 */
export function textOf(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

export function readRegistrationContact(eventId: string): Promise<RegistrationContactPayload> {
  return request<RegistrationContactPayload>(`${eventBase(eventId)}/registration-contact${freshQuery(true)}`);
}

export function readAdminInformation(eventId: string): Promise<AdminInformationPayload> {
  return request<AdminInformationPayload>(`${eventBase(eventId)}/admin-information${freshQuery(true)}`);
}

export function readActivityStatistics(tag?: string): Promise<ActivityStatisticsPayload> {
  const query = tag ? `?tag=${encodeURIComponent(tag)}` : '';
  return request<ActivityStatisticsPayload>(`${ACTIVITY_STATISTICS_ENDPOINT}${query}`);
}

/* ------------------------------------------------------------------ *
 *  writes
 * ------------------------------------------------------------------ */

/** E20：`immediate` 省略即 true，只有显式 false 才留草稿。 */
export function decideRegistrations(
  eventId: string,
  body: { ids: string[]; decision: 'confirm' | 'reject' | 'reset'; reason?: string; token?: string; immediate?: boolean },
): Promise<BatchDecidePayload> {
  return request<BatchDecidePayload>(`${eventBase(eventId)}/batch-decide`, { method: 'POST', body });
}

/** E19：scope 是闭集，多键 400。 */
export function closeRegistration(eventId: string, scope: 'project' | 'event'): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/close`, { method: 'POST', body: { scope } });
}

export function previewNotifyResults(eventId: string, ids: string[]): Promise<NotifyPreviewPayload> {
  return request<NotifyPreviewPayload>(`${eventBase(eventId)}/notify-results`, { method: 'POST', body: { preview: true, ids } });
}

/** 同一 requestId 复用整批：重发是核对，不是第二次发送（§5.3 语义）。 */
export function sendNotifyResults(eventId: string, body: { requestId: string; ids: string[] }): Promise<NotifySendPayload> {
  return request<NotifySendPayload>(`${eventBase(eventId)}/notify-results`, { method: 'POST', body: { repeat: true, ...body } });
}

/** E23 单条请假审批。 */
export function decideLeave(registrationId: string, approved: boolean, reason: string): Promise<{ ok?: boolean; result?: unknown }> {
  const action = approved ? 'leave-approve' : 'leave-reject';
  return request(`${REGISTRATION_ROOT}/${encodeURIComponent(registrationId)}/${action}`, { method: 'POST', body: { reason } });
}

export const REGISTRATION_BATCH_LIMIT = 100;
export const NOTIFY_BATCH_LIMIT = 10;

export type RegistrationBatchAction = 'confirm' | 'leave-approve' | 'leave-reject' | 'checkin' | 'checkin-review';

/** E24：单批 ≤100、去重、同一活动项目；逐条部分成功。 */
export function batchRegistrations(body: {
  ids: string[];
  action: RegistrationBatchAction;
  reason?: string;
}): Promise<BatchRegistrationPayload> {
  return request<BatchRegistrationPayload>(`${REGISTRATION_ROOT}/batch`, { method: 'POST', body });
}

/** R2 初审保存：整份名单一次提交（服务端特意放大了 body 上限）。 */
export function saveRunningReview(eventId: string, body: { token?: string; items: RunningReviewEntry[] }): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/running-review`, { method: 'PATCH', body });
}

/** R4：预览**没有** previewToken 入参，它由响应给出。 */
export function previewRunningReview(
  eventId: string,
  body: { token?: string; items: RunningReviewEntry[] },
): Promise<{ ok?: boolean; result?: { items?: RunningReviewEntry[]; rows?: unknown[]; token?: string; previewToken?: string } }> {
  return request(`${eventBase(eventId)}/running-preview`, { method: 'POST', body });
}

/** R5：提交必须带预览返回的 previewToken。 */
export function submitRunningReview(
  eventId: string,
  body: { token?: string; items: RunningReviewEntry[]; previewToken?: string },
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/running-submit`, { method: 'POST', body });
}

/** R3：base64，≤40KB，走默认 body 上限。 */
export const RUNNING_IMPORT_MAX_BYTES = 40 * 1024;

export function importRunningFile(
  eventId: string,
  body: { name: string; bytes: string },
): Promise<{ ok?: boolean; result?: { items?: RunningReviewEntry[]; token?: string } }> {
  return request(`${eventBase(eventId)}/running-import`, { method: 'POST', body });
}

export function reopenRegistration(eventId: string, reason: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/reopen-registration`, { method: 'POST', body: { reason } });
}

export function reopenRunningReview(eventId: string, reason: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/running-reopen`, { method: 'PATCH', body: { reason } });
}

export function addHoursSupplement(eventId: string, body: ManualHoursInput): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/hours-supplement`, { method: 'POST', body });
}

/** R11：body **只允许 rowId 这一个键**。 */
export function confirmHoursSupplement(eventId: string, rowId: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/hours-supplement-confirm`, { method: 'POST', body: { rowId } });
}

export function revokeHoursSupplement(eventId: string, rowId: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/hours-supplement-revoke`, { method: 'POST', body: { rowId } });
}

/** F2 终审明细保存。 */
export function saveFinalHours(eventId: string, body: { token?: string; items: Partial<FinalHoursRow>[] }): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/final-hours`, { method: 'PATCH', body });
}

/** F3：body **只允许 token**；服务端触发 queueHoursSync + queueFinalHoursMail。 */
export function exportFinalHours(eventId: string, token?: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/final-hours-export`, { method: 'POST', body: { token } });
}

/** F5：空 body。 */
export function retryFinalHoursMail(eventId: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/final-hours-mail`, { method: 'POST', body: {} });
}

export function addFinalHoursParticipant(eventId: string, body: ManualHoursInput): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/final-hours-participants`, { method: 'POST', body });
}

export const HOURS_POSTING_LIMIT = 100;

/** F8：仅启用且已验证的超管；admit 另需 5–300 字 reason。 */
export function postHours(
  eventId: string,
  body: { action: 'admit' | 'skip'; keys: string[]; reason?: string },
): Promise<HoursPostingPayload> {
  return request<HoursPostingPayload>(`${eventBase(eventId)}/hours-posting`, { method: 'POST', body });
}

export function saveRegistrationContact(
  eventId: string,
  body: { token?: string; qqGroup: string; invitation: string; notes: string },
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/registration-contact`, { method: 'PATCH', body });
}

/** E14：values 只含实际渲染出的字段。 */
export function saveAdminInformation(
  eventId: string,
  body: { token?: string; values: AdminInformationValues },
): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/admin-information`, { method: 'PATCH', body });
}

/* ------------------------------------------------------------------ *
 *  binary exports — requestBlob is the only download boundary
 * ------------------------------------------------------------------ */

export function downloadRunningTemplate(eventId: string, signal?: AbortSignal): Promise<BlobPayload> {
  return requestBlob(`${eventBase(eventId)}/running-template`, { method: 'GET', signal });
}

export function downloadFinalHours(eventId: string, signal?: AbortSignal): Promise<BlobPayload> {
  return requestBlob(`${eventBase(eventId)}/final-hours-download`, { method: 'GET', signal });
}

/** E27：排班场次先选周；本切片只处理非排班分支，weeks 留空。 */
export function downloadRegistrationExport(eventId: string, weeks?: readonly string[], signal?: AbortSignal): Promise<BlobPayload> {
  const query = weeks?.length ? `?weeks=${encodeURIComponent(weeks.join(','))}` : '';
  return requestBlob(`${eventBase(eventId)}/registration-export${query}`, { method: 'GET', signal });
}

/** `filename*=UTF-8''…` 优先；头部异常时保留可读兜底名（原生同款 try/catch）。 */
export function dispositionFilename(disposition: string, fallback: string): string {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition || '');
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      /* Keep a readable fallback for malformed headers. */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition || '');
  return plain?.[1] || fallback;
}

const REVOKE_DELAY_MS = 60_000;

export type RosterDownload = (blob: Blob, filename: string) => boolean;

/**
 * 只拥有 object URL 生命周期；blob 一律来自 `requestBlob`，所以 CSRF / 401 /
 * `binary` 遥测保持单源。卸载时撤销全部未过期 URL，disposed 页面不会泄漏。
 */
export function useRosterDownload(): RosterDownload {
  const alive = useRef(true);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    alive.current = true;
    const pending = urls.current;
    return () => {
      alive.current = false;
      for (const url of pending) URL.revokeObjectURL(url);
      pending.clear();
    };
  }, []);

  return useCallback((blob: Blob, filename: string): boolean => {
    if (!alive.current) return false;
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }, REVOKE_DELAY_MS);
    return true;
  }, []);
}