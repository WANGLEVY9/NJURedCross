'use client';

/**
 * 登记总表（分支 1）与两个内嵌工作区的端点层（切片 E 独占）—— CONSOLE_ACTIVITY_SPEC §3.5
 *
 * 原生参照：`pages/special-registry-workspace.js`（84 行）、`pages/activity-service.js`
 * （399 行）、`pages/hours-workspace.js`（316 行）。服务端取证：
 * `lib/events/special-registry-api.js`、`lib/events/workflow-api.js:562-626,693`、
 * `lib/events/management-api.js:34-56`。
 *
 * 全部调用走 `lib/api` 的 `request` / `requestBlob`：它们各自已经发一条 `api` /
 * `binary` 遥测记录，**不得**再包 `timeBrowserPhase(…, 'api')`。
 *
 * 详情读取不在这里重复实现：§6.6 契约 10 裁定 `roster-api.ts:386`
 * `readActivityDetail(eventId,{fresh})` 是唯一权威详情读取器，本文件只 import 转发。
 *
 * ⚠️ 三处路径取证（不要「顺手补全」）：
 *  - `registry-certificate` **不在 `{base}` 下**，挂在 `registrations/{rowId}`（§3.5 第五端点）。
 *  - `attendance-batch` 的 body 白名单只有 `['items']`；`hours-approve`/`hours-edit`
 *    才允许 `['items','month']`（`workflow-api.js:613`）。多传 month 会被 400 拒绝。
 *  - `hours-export` 与 `blood-week-download` 是两个不同端点，按 `bloodWeekArchived(event)`
 *    二选一（`hours-workspace.js:145`）。
 */
import { request, requestBlob, type BlobPayload } from '@/lib/api';
import { eventBase, REGISTRATION_ROOT } from './roster-api';
import type { CatalogEvent } from './workspace-model';
import type { ServiceEvent, ServiceLedgerRow, ServiceRegistrationRow } from './service-state';

export { readActivityDetail } from './roster-api';

/* ------------------------------------------------------------------ *
 *  登记总表（§3.5 的五个端点）
 * ------------------------------------------------------------------ */

/** `registryMetadata(row)` — lib/events/special-registry.js:6-8 的 `备注2` JSON。 */
export interface RegistryMetadata {
  v: 1;
  kind: 'service-registry';
  type: 'province-service' | 'component-donation';
  digest: string;
  state: 'pending' | 'verified' | 'returned';
  revision: number;
  requestId: string;
  date: string;
  /** province-service */
  start?: string;
  end?: string;
  location?: string;
  /** component-donation */
  quantity?: string;
  duration?: string;
  photoId?: string;
  reason?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

/** `special-registry-api.js:32` 的投影行（英文键，与报名总表的中文键不同）。 */
export interface RegistryRow {
  _id: string;
  code: string;
  date: string;
  name: string;
  studentId: string;
  department: string;
  email: string;
  campus: string;
  status: string;
  time: string;
  position: string;
  /** 签到时代的老行没有 metadata：它们已入账，不需要再核验（`:57` 注释）。 */
  registry: RegistryMetadata | null;
  hasHours: boolean;
}

/** `publicEvent(event)` — special-registry-api.js:10。 */
export interface RegistryEventSummary {
  id: string;
  name: string;
  status: string;
  location?: string;
  notice?: string;
  type: 'province-service' | 'component-donation' | null;
}

export interface RegistryPayload {
  ok?: boolean;
  event: RegistryEventSummary;
  rows: RegistryRow[];
}

/** `decide` 的 items 闭集：`{id,revision}`，revision 是乐观锁（special-registry.js:47）。 */
export interface RegistryDecisionItem {
  id: string;
  revision: number;
}

export type RegistryDecision = 'verify' | 'return';

export interface RegistryDecisionPayload {
  ok?: boolean;
  result: { results: { id: string; ok: boolean }[] };
}

/** 服务端上限：1～100 条、id 不重复、reason 必填且 ≤400 字（special-registry.js:46）。 */
export const REGISTRY_DECISION_LIMIT = 100;
export const REGISTRY_REASON_MAX = 400;

export function readRegistry(eventId: string, options: { fresh?: boolean } = {}): Promise<RegistryPayload> {
  return request<RegistryPayload>(`${eventBase(eventId)}/registry${options.fresh ? '?fresh=true' : ''}`);
}

export function decideRegistry(
  eventId: string,
  body: { items: RegistryDecisionItem[]; decision: RegistryDecision; reason: string },
): Promise<RegistryDecisionPayload> {
  return request<RegistryDecisionPayload>(`${eventBase(eventId)}/registry-decisions`, { method: 'POST', body });
}

/** 归档＝停止接受新登记；记录、时长与 Excel 全部保留（special-registry-workspace.js:16,49）。 */
export function endRegistry(eventId: string, reason: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/registry-end`, { method: 'POST', body: { reason } });
}

export function downloadRegistryExport(eventId: string, signal?: AbortSignal): Promise<BlobPayload> {
  return requestBlob(`${eventBase(eventId)}/registry-export.xlsx`, { method: 'GET', signal });
}

/**
 * 第五个端点：登记凭证图片。原生 `:69` 直接把裸 URL 塞进 `<img src>`，
 * web 侧必须走 `requestBlob`（§3.5 补注），否则绕过会话与 `binary` 遥测。
 */
export function readRegistryCertificate(rowId: string): Promise<BlobPayload> {
  return requestBlob(`${REGISTRATION_ROOT}/${encodeURIComponent(rowId)}/registry-certificate`, { method: 'GET' });
}

/* ------------------------------------------------------------------ *
 *  签到与时长录入（activity-service.js）
 * ------------------------------------------------------------------ */

/** `memberContext` — lib/events/service-context.js:10-19。 */
export interface ServiceMember {
  id: string;
  center: string;
  department: string;
  membership: 'member' | 'volunteer' | 'unknown';
  certificate: string;
}

export interface ServiceMembersPayload {
  ok?: boolean;
  people: ServiceMember[];
  warning?: string;
}

export function readEventMembers(eventId: string, month?: string): Promise<ServiceMembersPayload> {
  const query = month ? `?month=${encodeURIComponent(month)}` : '';
  return request<ServiceMembersPayload>(`${eventBase(eventId)}/members${query}`);
}

/** `attendanceContext` — lib/events/service-context.js:21-53。`verified` 未核验时是 null。 */
export interface AttendanceLegacyRecord {
  time: string;
  submittedAt: string;
  note: string;
  status: string;
  photos: string[];
}

export interface ServiceAttendanceDetail {
  ok?: boolean;
  name: string;
  studentId: string;
  submittedAt: string;
  hasPhoto: boolean;
  verified: { by?: string; at?: string; note?: string } | null;
  legacy: AttendanceLegacyRecord[];
  warnings: string[];
}

export function readServiceAttendanceDetail(registrationId: string): Promise<ServiceAttendanceDetail> {
  return request<ServiceAttendanceDetail>(`${REGISTRATION_ROOT}/${encodeURIComponent(registrationId)}/attendance-detail`);
}

/** 本次签到照片。与登记凭证同样是二进制，不能裸 URL。 */
export function readAttendancePhoto(registrationId: string, retry?: number): Promise<BlobPayload> {
  const query = retry ? `?retry=${retry}` : '';
  return requestBlob(`${REGISTRATION_ROOT}/${encodeURIComponent(registrationId)}/photo${query}`, { method: 'GET' });
}

/** `attendance_requests` 私有状态（lib/events/attendance-request-store.js:43）。 */
export interface AttendanceRequest {
  id: string;
  registration_code: string;
  event_id: string;
  account_id: string;
  student_id: string;
  reason: string;
  status: string;
  created_at: string;
  decided_at: string;
  decided_by: string;
}

export function readAttendanceRequests(eventId: string): Promise<{ ok?: boolean; requests: AttendanceRequest[] }> {
  return request(`${eventBase(eventId)}/attendance-requests`);
}

/** `management-api.js:34-56`：`checked_in` 是 200 但不是「已发送」，必须区分色调。 */
export interface AttendanceReminderPayload {
  ok?: boolean;
  status: 'sent' | 'checked_in';
  message: string;
}

export function sendAttendanceReminder(eventId: string, registrationId: string): Promise<AttendanceReminderPayload> {
  return request<AttendanceReminderPayload>(`${eventBase(eventId)}/attendance-reminder`, {
    method: 'POST',
    body: { registrationId },
  });
}

/** `attendanceBatch` 的 item：hours 是 `reviewDetails` 的英文键闭集 + expectedDigest。 */
export interface AttendanceBatchItem {
  id: string;
  hours: Record<string, string>;
  attendanceConfirmation?: { confirmed: true; reason: string };
}

export interface BatchResultRow {
  id: string;
  ok: boolean;
  message?: string;
  status?: number;
  result?: ServiceLedgerRow;
}

export interface BatchOutcome {
  ok?: boolean;
  results: BatchResultRow[];
  succeeded: number;
  failed: number;
}

/** 服务端每批 1～200 条（lib/events/workflow.js:656）。 */
export const SERVICE_BATCH_LIMIT = 200;

export function submitAttendanceBatch(eventId: string, items: AttendanceBatchItem[]): Promise<BatchOutcome> {
  // body 白名单只有 items；month 会被 400 拒绝（workflow-api.js:613）。
  return request<BatchOutcome>(`${eventBase(eventId)}/attendance-batch`, { method: 'POST', body: { items } });
}

/** The attendance endpoint checks the image signature of the raw request body. */
export function uploadAttendanceSupplement(registrationId: string, file: Blob): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${REGISTRATION_ROOT}/${encodeURIComponent(registrationId)}/attendance-supplement`, {
    method: 'POST',
    form: file,
    headers: { 'Content-Type': file.type },
  });
}

/** `reason:null` 是取消标记，不是缺省（activity-service.js:292）。 */
export function markBloodAbsence(registrationId: string, reason: string | null): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${REGISTRATION_ROOT}/${encodeURIComponent(registrationId)}/blood-absence`, { method: 'POST', body: { reason } });
}

/* ------------------------------------------------------------------ *
 *  时长审核与导出（hours-workspace.js）
 * ------------------------------------------------------------------ */

/** 汇总行：十列工作簿契约（lib/events/hours-export.js:4），键序影响校方录入。 */
export interface HoursReviewRow {
  姓名: string;
  院系: string;
  学号: string;
  具体工作地点: string;
  正式工作日期: string;
  培训时长: number;
  交通时长: number;
  服务时长: number;
  志愿者具体工作内容: string;
  备注: string;
  [key: string]: unknown;
}

/** `reviewDraft` = `exportHours(id,true,month)`（workflow.js:1786,667-684）。 */
export interface HoursReviewPayload {
  ok?: boolean;
  columns: string[];
  rows: HoursReviewRow[];
  groups: { ids: string[] }[];
  grouping?: 'student' | 'registration';
  entries: ServiceLedgerRow[];
  registrations: ServiceRegistrationRow[];
  events: ServiceEvent[];
  pending: number;
  pendingManual: ManualHoursDraft[];
  month: string;
  eventName: string;
  archived?: boolean;
  warnings?: string[];
}

/** `manualHoursDraft(...)`：未完成补录的草稿，重开窗口时恢复填写。 */
export interface ManualHoursDraft {
  requestId?: string;
  eventId?: string;
  accountId?: string;
  name?: string;
  studentId?: string;
  department?: string;
  email?: string;
  reason?: string;
  evidenceChecked?: boolean;
  details?: Record<string, string>;
  submitted?: unknown;
  [key: string]: unknown;
}

/**
 * 原生 `{fresh:true}`（hours-workspace.js:138）绕过的是 `core/api.js:214-218` 的
 * **客户端读缓存**；`web/lib/api.ts` 没有读缓存，所以这里只沿用 roster-api.ts:33
 * `freshQuery` 的既有约定把标记带上查询串，服务端按路径匹配、忽略该参数。
 */
function hoursQuery(month?: string, fresh?: boolean): string {
  const params = new URLSearchParams();
  if (month) params.set('month', month);
  if (fresh) params.set('fresh', 'true');
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function readHoursReview(eventId: string, options: { month?: string; fresh?: boolean } = {}): Promise<HoursReviewPayload> {
  return request<HoursReviewPayload>(`${eventBase(eventId)}/hours-review${hoursQuery(options.month, options.fresh)}`);
}

export interface HoursEditItem {
  id: string;
  expectedDigest?: string;
  details: Record<string, string>;
}

export function editHours(eventId: string, body: { month: string; items: HoursEditItem[] }): Promise<BatchOutcome> {
  return request<BatchOutcome>(`${eventBase(eventId)}/hours-edit`, { method: 'POST', body });
}

export function approveHours(eventId: string, body: { month: string; items: { id: string; expectedDigest?: string }[] }): Promise<BatchOutcome> {
  return request<BatchOutcome>(`${eventBase(eventId)}/hours-approve`, { method: 'POST', body });
}

/** 在线预览的「已通过名单」范围＝实际导出内容（hours-workspace.js:267）。 */
export function readExportPreview(eventId: string, month?: string): Promise<HoursReviewPayload> {
  const query = month ? `?month=${encodeURIComponent(month)}` : '';
  return request<HoursReviewPayload>(`${eventBase(eventId)}/export-preview${query}`);
}

export function downloadHoursExport(eventId: string, month?: string, signal?: AbortSignal): Promise<BlobPayload> {
  const query = month ? `?month=${encodeURIComponent(month)}` : '';
  return requestBlob(`${eventBase(eventId)}/hours-export${query}`, { method: 'GET', signal });
}

export function downloadBloodWeek(eventId: string, month?: string, signal?: AbortSignal): Promise<BlobPayload> {
  const query = month ? `?month=${encodeURIComponent(month)}` : '';
  return requestBlob(`${eventBase(eventId)}/blood-week-download${query}`, { method: 'GET', signal });
}

export function archiveBloodWeek(eventId: string): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/blood-week-archive`, { method: 'POST', body: {} });
}

/** `manualHoursInput` 的键闭集见 roster-api.ts:282；这里只加 month。 */
export interface HoursParticipantInput {
  requestId: string;
  eventId: string;
  accountId?: string;
  name: string;
  studentId: string;
  department: string;
  email?: string;
  reason: string;
  evidenceChecked: boolean;
  details: Record<string, string>;
  token?: string;
  month?: string;
}

export function addHoursParticipant(eventId: string, body: HoursParticipantInput): Promise<{ ok?: boolean; result?: unknown }> {
  return request(`${eventBase(eventId)}/hours-participants`, { method: 'POST', body });
}

/**
 * 分支 1 的补录**不接人员目录**：`hours-workspace.js:304` 调 `manualHoursDialog` 时
 * 没有传 `searchPeople`，所以走 `manual-hours-dialog.js:39` 的手填身份降级
 * （姓名 / 学号 / 院系）。目录检索端点 `hours-supplement-directory` 属于
 * 进行中与最终时长工作区（B / D2），这里不重复实现，也不擅自给分支 1 加能力。
 */

/* ------------------------------------------------------------------ *
 *  共用小工具
 * ------------------------------------------------------------------ */

/**
 * 下载兜底文件名。服务端 `Content-Disposition` 才是权威
 * （workflow-api.js:569 `-最终时长表.xlsx` / :608 `-志愿时长录入表.xlsx`），
 * 由 `dispositionFilename` 优先解析；这里复刻原生 hours-workspace.js:146 的兜底。
 */
export function hoursExportFilename(event: CatalogEvent, month: string): string {
  return `${month ? `${month}献血车` : event['活动名称'] || '活动'}-志愿时长录入表.xlsx`;
}