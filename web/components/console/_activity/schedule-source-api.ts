'use client';

/**
 * 献血车排班来源与周次自动化的端点层 —— D1-aux 独占（`schedule-source-drawer.tsx` 的唯一网络出口）。
 *
 * 原生出处 `public/app/console/pages/activity-schedule-source.js`，逐条取证：
 *  - `:11`  `GET  {WORKFLOW_ROOT}/blood-schedule-source` `{fresh:true}` → `{result}`
 *  - `:14`  `GET  {WORKFLOW_ROOT}/blood-week`            `{fresh:true}` → `{result}`（**catch 后 automation=null**）
 *  - `:46`  `POST {WORKFLOW_ROOT}/blood-week/generate`   `{monday}`
 *  - `:80`  `POST {WORKFLOW_ROOT}/blood-week/publish`    `{monday, publishAt}`（定时）
 *  - `:84`  同上，`publishAt:null`（立即开放）
 *  - `:110` `PATCH{WORKFLOW_ROOT}/blood-week/settings`   八个字段一次性提交
 *
 * 服务端对照：`lib/events/workflow-api.js:640-668`（路径与字段白名单）、
 * `lib/events/workflow.js:1015-1032`（bloodWeekStatus）、`:1450-1462`（bloodScheduleSource）。
 *
 * 全部走 `lib/api` 的 `request`：它自己已经发一条 `api` 遥测，**不得**再包
 * `timeBrowserPhase(…, 'api')`。`WORKFLOW_ROOT` 复用 `roster-api.ts:21`，不写第四份根路径。
 */
import { request } from '@/lib/api';
import { WORKFLOW_ROOT } from './roster-api';

/* ------------------------------------------------------------------ *
 *  payload shapes
 * ------------------------------------------------------------------ */

/** 模板表行：服务端只投影这三列（workflow.js:1455），空串由 UI 落 '—'。 */
export interface BloodTemplateRow {
  序号?: string;
  点位?: string;
  活动时间?: string;
  [key: string]: string | undefined;
}

/** `GET blood-schedule-source` 的 result（workflow.js:1461）。 */
export interface BloodScheduleSource {
  mode?: string;
  sourceTable: string;
  templateTable: string;
  templateAvailable: boolean;
  templateRows: BloodTemplateRow[];
  bookingReady: boolean;
  missingBookingColumns: string[];
  sessionCount: number;
  capacity: number;
  writes?: boolean;
}

/** 周次自动化规则；原生 `settings||{}`，所以每个字段都可能缺省。 */
export interface BloodWeekSettings {
  autoGenerate?: boolean;
  generateWeekday?: number;
  generateHour?: number;
  generateMinute?: number;
  autoPublish?: boolean;
  publishWeekday?: number;
  publishHour?: number;
  publishMinute?: number;
}

/** PATCH 的 body：原生 :110-113 一次写全八个字段，服务端白名单也只收这八个。 */
export interface BloodWeekSettingsInput {
  autoGenerate: boolean;
  generateWeekday: number;
  generateHour: number;
  generateMinute: number;
  autoPublish: boolean;
  publishWeekday: number;
  publishHour: number;
  publishMinute: number;
}

/** 已生成的周次（workflow.js:1027）。`publishAt:null` 表示立即开放。 */
export interface BloodWeekRow {
  key: string;
  monday: string;
  sunday: string;
  label: string;
  name?: string;
  sessions: number;
  capacity: number;
  openSessions?: number;
  publishAt: string | null;
}

/** 下一周次计划；底表不可用时服务端只回 `{error}`（workflow.js:1031）。 */
export interface BloodWeekNext {
  monday?: string;
  sunday?: string;
  label?: string;
  name?: string;
  week?: number;
  templateMonday?: string;
  templateLabel?: string;
  templateWeek?: number;
  positionCount?: number;
  exists?: boolean;
  error?: string;
}

/** `GET blood-week` 的 result（workflow.js:1032）。 */
export interface BloodWeekStatus {
  sourceTable?: string;
  settings?: BloodWeekSettings;
  weeks?: BloodWeekRow[];
  next?: BloodWeekNext;
  recentRuns?: unknown[];
  availableWeeks?: { monday: string; label: string; week: number; rows: number }[];
  generatedAt?: string;
}

/** `POST blood-week/generate` 的 result（workflow.js:1013）。 */
export interface BloodWeekGenerateResult {
  monday: string;
  sunday?: string;
  label: string;
  name?: string;
  week?: number;
  key?: string;
  templateMonday?: string;
  templateLabel?: string;
  templateWeek?: number;
  rows: number;
  sessionCount?: number;
  publishAt: string | null;
}

/** `POST blood-week/publish` 的 result（workflow.js:1447）。 */
export interface BloodWeekPublishResult {
  monday: string;
  label: string;
  publishAt: string | null;
}

export interface BloodScheduleSourcePayload {
  ok?: boolean;
  result: BloodScheduleSource;
}

export interface BloodWeekStatusPayload {
  ok?: boolean;
  result: BloodWeekStatus;
}

export interface BloodWeekGeneratePayload {
  ok?: boolean;
  result: BloodWeekGenerateResult;
}

export interface BloodWeekPublishPayload {
  ok?: boolean;
  result: BloodWeekPublishResult;
}

export interface BloodWeekSettingsPayload {
  ok?: boolean;
  result: { settings: BloodWeekSettings };
}

/* ------------------------------------------------------------------ *
 *  reads
 * ------------------------------------------------------------------ */

export function readBloodScheduleSource(): Promise<BloodScheduleSourcePayload> {
  return request<BloodScheduleSourcePayload>(`${WORKFLOW_ROOT}/blood-schedule-source?fresh=true`);
}

/**
 * 自动化总览需要活动全局权限；原生 :14 把失败**吞掉**并只保留只读说明。
 * 吞掉的动作留在调用方（抽屉），这里只负责发请求。
 */
export function readBloodWeek(): Promise<BloodWeekStatusPayload> {
  return request<BloodWeekStatusPayload>(`${WORKFLOW_ROOT}/blood-week?fresh=true`);
}

/* ------------------------------------------------------------------ *
 *  writes
 * ------------------------------------------------------------------ */

export function generateBloodWeek(monday: string): Promise<BloodWeekGeneratePayload> {
  return request<BloodWeekGeneratePayload>(`${WORKFLOW_ROOT}/blood-week/generate`, {
    method: 'POST',
    body: { monday },
  });
}

/** `publishAt:null` 是「取消定时、立即开放」（原生 :84），不是缺省。 */
export function publishBloodWeek(monday: string, publishAt: string | null): Promise<BloodWeekPublishPayload> {
  return request<BloodWeekPublishPayload>(`${WORKFLOW_ROOT}/blood-week/publish`, {
    method: 'POST',
    body: { monday, publishAt },
  });
}

export function saveBloodWeekSettings(settings: BloodWeekSettingsInput): Promise<BloodWeekSettingsPayload> {
  return request<BloodWeekSettingsPayload>(`${WORKFLOW_ROOT}/blood-week/settings`, {
    method: 'PATCH',
    body: settings,
  });
}