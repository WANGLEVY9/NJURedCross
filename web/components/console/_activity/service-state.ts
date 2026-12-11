/**
 * 服务记录链的纯语义（切片 E）—— 原生 `pages/activity-service-state.js`（54 行）、
 * `pages/attendance-evidence-state.js`（10 行）、`pages/service-date-state.js`（1 行）、
 * `pages/hours-fields.js:31-36` 的 `entryValues`，以及 `pages/activity-approval.js:29`
 * 的 `canReviewHours`。
 *
 * 为什么在这里重写而不是 import shared：§7.4 维持「禁止转发 `console/pages/` 纯导出」
 * 的禁令（pages 是页面层，转发会把 DOM 依赖悄悄拖进 shared）。这几个函数本身是纯的，
 * 但它们的原生宿主是页面模块，所以按规格在域内重写，语义逐字保留。
 *
 * ⚠️ 两处已取证的转发缺口（见交接报告）：
 *  - §6.6 契约 12 批准了 `special-activity` → `registryHours`，但
 *    `packages/shared/src/special-activity.js:11-16` 目前只导出
 *    `DUTY_CAPACITY/DUTY_NAME/dutyPerSessionCapacity/registryOpenStatus`，
 *    `registryHours` 与 `REGISTRY_HOURS` 尚未落地。shared 是本切片只读区，
 *    所以这里按 `public/app/shared/special-activity.js:44-52` 原样复刻。
 *  - `canReviewHours` 的原生宿主 `pages/activity-approval.js` 不可转发，同上。
 */
import { generatedBlood as nativeGeneratedBlood } from '@njuredcross/shared/blood-lifecycle';
import { supportsHoursSubmission } from '@njuredcross/shared/hours-submission';
import { normalizeTimeRange } from '@njuredcross/shared/activity-running';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import type { CatalogEvent } from './workspace-model';
import type { LedgerRow, RegistrationRow } from './roster-api';

/* ------------------------------------------------------------------ *
 *  行形状：只追加原生/服务端确实读到的键，不新造业务字段
 * ------------------------------------------------------------------ */

export interface HoursSubmissionState {
  phase?: string;
  absences?: Record<string, unknown>;
}

/** `CatalogEvent` 的中文键来自服务端投影；这里补齐服务链读到的那几个。 */
export interface ServiceEvent extends CatalogEvent {
  活动名称?: string;
  地点?: string;
  岗位?: string;
  报名时段?: string;
  服务时长?: string | number;
  培训时长?: string | number;
  交通时长?: string | number;
  工作内容?: string;
  负责人账号ID?: string;
  hoursSubmission?: HoursSubmissionState;
  bloodAbsences?: Record<string, unknown>;
  hoursAccess?: { canReview?: boolean };
}

/** 台账行：`LedgerRow` 已有 报名行ID/活动ID/三个时长，这里补审核链读到的键。 */
export interface ServiceLedgerRow extends LedgerRow {
  _id?: string;
  状态?: string;
  姓名?: string;
  学号?: string;
  账号ID?: string;
  核对人?: string;
  核对摘要?: string;
  工作内容?: string;
  具体工作地点?: string;
  正式工作日期?: string;
  备注?: string;
  修订人?: string;
  修订时间?: string;
}

export interface ServiceRegistrationRow extends RegistrationRow {
  院系?: string;
  邮箱?: string;
}

/** `hoursFields` / `bulkHoursFields` / `attendance-batch` 的 details 键闭集。 */
export interface HoursValues {
  location: string;
  dates: string;
  trainingHours: string;
  travelHours: string;
  serviceHours: string;
  work: string;
  remark: string;
}

export type HoursValueKey = keyof HoursValues;

export const HOUR_VALUE_KEYS: HoursValueKey[] = [
  'location',
  'dates',
  'trainingHours',
  'travelHours',
  'serviceHours',
  'work',
  'remark',
];

/** 服务端 `reviewDetails`（lib/events/hours-review.js:11-31）的字段上限。 */
export const HOURS_FIELD_LIMITS: Record<HoursValueKey, number> = {
  location: 1000,
  dates: 4000,
  trainingHours: 0,
  travelHours: 0,
  serviceHours: 0,
  work: 500,
  remark: 1000,
};

export interface ServiceContext {
  id: string;
  date: string;
  slot: string;
  position: string;
  location: string;
  blood: boolean;
}

export interface ServiceContextFilters {
  date?: string;
  position?: string;
  session?: string;
  registrationStatus?: string;
}

export function parseConfig(event: Partial<ServiceEvent> | null | undefined): Record<string, unknown> {
  try {
    const parsed = JSON.parse(event?.['报名页配置'] || '{}') as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    // 原生同款：配置无效时按普通活动处理，服务端仍会校验。
    return {};
  }
}

type RegistryPreset = Pick<HoursValues, 'serviceHours' | 'trainingHours' | 'travelHours'>;

/** `REGISTRY_HOURS` — public/app/shared/special-activity.js:44-47，逐字。 */
export const REGISTRY_HOURS: Readonly<Record<string, Readonly<RegistryPreset>>> = Object.freeze({
  'province-service': Object.freeze({ travelHours: '2', trainingHours: '2', serviceHours: '4' }),
  'component-donation': Object.freeze({ travelHours: '1', trainingHours: '1', serviceHours: '4' }),
});

/**
 * `registryHours(event)` — public/app/shared/special-activity.js:49-52。
 * 只读三个时长键，所以返回类型收窄成 Pick，避免谎称它带 location/dates/work。
 */
export function registryHours(event: ServiceEvent | null | undefined): RegistryPreset | null {
  const config = parseConfig(event) as { registryHours?: RegistryPreset; special?: { type?: string } };
  const preset = config.special?.type ? REGISTRY_HOURS[config.special.type] : undefined;
  const source = config.registryHours ?? preset;
  if (!source) return null;
  return { serviceHours: text(source.serviceHours), trainingHours: text(source.trainingHours), travelHours: text(source.travelHours) };
}

/** DOM input 的 value 永远是字符串；null/undefined 落空串，0 必须留 '0'。 */
export function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

const approved = (entry: ServiceLedgerRow | null | undefined): boolean => ['已批准', '已入账'].includes(text(entry?.['状态']));

export function isApproved(entry: ServiceLedgerRow | null | undefined): boolean {
  return approved(entry);
}

/** activity-service-state.js:3-11，逐字。 */
export function serviceStatus(
  entry: ServiceLedgerRow | null | undefined,
  isReview: boolean,
  registration: Partial<ServiceRegistrationRow> = {},
  blood = false,
): string {
  const status = registration['报名状态'];
  if (status && !['已确认', '已签到'].includes(status)) return status === '待筛选' ? '待审批，不能签到' : `${status}，不能签到`;
  if (approved(entry)) return '已通过';
  if (entry?.['状态'] === '已退回') return '待录入';
  if (entry?.['状态'] === '待批准') return isReview ? '待审核' : '已提交';
  if (status === '已签到') return '已核验待录入';
  if (registration['签到照片ID']) return '待管理员核验';
  return blood ? '待签到' : '待现场核验';
}

/** activity-service-state.js:13-19，逐字。 */
export function matchesServiceFilter(
  filter: string,
  entry: ServiceLedgerRow | null | undefined,
  isReview: boolean,
  { returnedSheet = false }: { returnedSheet?: boolean } = {},
): boolean {
  if (filter === 'all') return true;
  if (filter === 'approved') return approved(entry);
  if (filter === 'returned') return entry?.['状态'] === '已退回';
  if (filter === 'submitted') return entry?.['状态'] === '待批准' || approved(entry);
  return isReview ? entry?.['状态'] === '待批准' : !entry || entry['状态'] === '已退回' || (returnedSheet && entry['状态'] === '待批准');
}

/** activity-service-state.js:21-29，逐字。 */
export function attendanceBlockReason(
  registration: ServiceRegistrationRow,
  entry: ServiceLedgerRow | null | undefined,
  blood: boolean,
  { draft = false }: { draft?: boolean } = {},
): string {
  if (approved(entry)) return '已通过审核，可到⑤导出。';
  if (entry?.['状态'] === '待批准' && !draft) return '已提交到⑤，等待审核。';
  if (!['已确认', '已签到'].includes(text(registration['报名状态']))) return '报名尚未获批或已失效，不能签到；请先在志愿者报名中处理。';
  if (registration['请假状态'] === '已批准') return '请假已批准，无需核验到场或录入时长。';
  if (registration['请假状态'] === '待审批') return '请先在报名环节处理请假。';
  if (blood && registration['报名状态'] !== '已签到' && !registration['签到照片ID']) return '等待参与者提交签到照片。';
  return '';
}

/** activity-service-state.js:31-37，逐字。 */
export function serviceSession(
  registration: ServiceRegistrationRow,
  events: readonly ServiceEvent[],
  fallback: Partial<ServiceEvent> = {},
): ServiceContext {
  const event = events.find((row) => row['活动ID'] === registration['活动ID']) || fallback;
  const config = parseConfig(event) as { blood?: unknown; special?: { week?: unknown; type?: string } };
  const blood = Boolean(config.blood || config.special?.week || config.special?.type === 'province-service');
  return {
    id: text(registration['活动ID'] || event['活动ID']),
    date: text(registration['报名日期'] || event['报名日期']),
    slot: text(registration['报名时段'] || event['报名时段']),
    position: text(registration['岗位'] || event['岗位']),
    location: text(event['地点']),
    blood,
  };
}

/** activity-service-state.js:39-46，逐字。 */
export function matchesServiceContext(filters: ServiceContextFilters, context: ServiceContext, registration: ServiceRegistrationRow): boolean {
  const status = registration['报名状态'];
  const registrationStatus = filters.registrationStatus ?? 'ready';
  const matchesStatus =
    registrationStatus === 'ready'
      ? ['已确认', '已签到'].includes(text(status)) && registration['请假状态'] !== '已批准'
      : !registrationStatus || registrationStatus === 'all' || registrationStatus === status;
  return (
    (!filters.date || filters.date === context.date) &&
    (!filters.position || filters.position === context.position) &&
    (!filters.session || filters.session === context.id) &&
    matchesStatus
  );
}

/** activity-service-state.js:48-54，逐字。 */
export function reviewBlockReason(entry: ServiceLedgerRow, actor: string, superAdmin: boolean): string {
  if (approved(entry)) return '已通过，可直接导出。';
  if (entry['状态'] === '已退回') return '请回④修改后重新提交。';
  if (entry['状态'] !== '待批准') return '请先在④确认签到并录入。';
  if (!superAdmin && (entry['核对人'] === actor || entry['账号ID'] === actor)) return '需由另一位管理员审核，不能审核自己录入或参与的记录。';
  return '';
}

/** attendance-evidence-state.js:2-10，逐字。缺失凭证永远不算文字签到。 */
export function attendanceEvidenceState(
  registration: ServiceRegistrationRow,
  detail?: { hasPhoto?: boolean; verified?: { note?: string } | false; legacy?: { note?: string; photos?: string[] }[] } | null,
  blood = false,
): { label: string; text: string; hasPhoto: boolean } {
  if (registration['签到照片ID'] || detail?.hasPhoto || detail?.legacy?.some((record) => record.photos?.length)) {
    return { label: '图片签到', text: '', hasPhoto: true };
  }
  const notes = [...new Set((detail?.legacy || []).map((record) => record.note).filter(Boolean))] as string[];
  if (notes.length) return { label: '旧表文字签到', text: notes.join('\n'), hasPhoto: false };
  if (detail?.verified) return { label: '现场核验', text: detail.verified.note || '已核验到场', hasPhoto: false };
  return { label: blood ? '未签到' : '待现场签到', text: '', hasPhoto: false };
}

/**
 * `canReviewHours` — pages/activity-approval.js:29-34，逐字。
 * 原生宿主是页面模块（§7.4 禁止转发），所以在域内重写。
 */
export function canReviewHours(event: ServiceEvent, actor: string, superAdmin: boolean): boolean {
  if (superAdmin) return true;
  if (event.hoursAccess) return event.hoursAccess.canReview === true;
  if (!supportsHoursSubmission(event)) return false;
  const config = parseConfig(event) as { approval?: { reviewerIds?: string[]; reviewerId?: string } };
  const ids = config.approval?.reviewerIds || [config.approval?.reviewerId];
  return ids.filter(Boolean).includes(actor);
}

/**
 * activity-service.js:20 的本地复合判定：生成献血车班次、排班场次，
 * 以及省血液献血车（province-service）都走献血车到场语义。
 */
export function generatedBloodOf(event: ServiceEvent | null | undefined): boolean {
  if (!event) return false;
  if (nativeGeneratedBlood(event) || scheduledSession(event)) return true;
  return (parseConfig(event) as { special?: { type?: string } }).special?.type === 'province-service';
}

/** service-date-state.js:1，逐字。 */
export function dateLines(value: unknown): string[] {
  return String(value ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * hours-fields.js:31-36 的 `entryValues`，逐字保留 ?? 回落链。
 * 原生把值直接塞进 DOM input（因此隐式转字符串），这里显式 `text()`。
 */
export function entryValues(
  entry: ServiceLedgerRow | null | undefined,
  registration: ServiceRegistrationRow | null | undefined,
  event: ServiceEvent | null | undefined,
): HoursValues {
  const defaults = registryHours(event);
  return {
    serviceHours: text(entry?.['服务时长'] ?? (defaults?.serviceHours ?? event?.['服务时长'])),
    trainingHours: text(entry?.['培训时长'] ?? defaults?.trainingHours ?? event?.['培训时长']),
    travelHours: text(entry?.['交通时长'] ?? defaults?.travelHours ?? event?.['交通时长']),
    work: text(entry?.['工作内容'] ?? event?.['工作内容']),
    location: text(entry?.['具体工作地点'] ?? registration?.['地点'] ?? event?.['地点']),
    dates: text(
      entry?.['正式工作日期'] ??
        [registration?.['报名日期'], registration?.['报名时段']]
          .filter(Boolean)
          .map((part) => normalizeTimeRange(part))
          .join(' '),
    ),
    remark: text(entry?.['备注'] ?? ''),
  };
}

/**
 * 服务端 `reviewDetails`（lib/events/hours-review.js:11-31）的客户端前置校验。
 * 返回单条阻断错误；原生只靠 input.reportValidity()，这里补上服务端的字数与
 * 非负上限判定，避免提交后才拿到 400。
 */
export function hoursValuesError(values: HoursValues): string | null {
  for (const key of ['serviceHours', 'trainingHours', 'travelHours'] as const) {
    const raw = values[key].trim();
    const numeric = Number(raw);
    if (!raw || !Number.isFinite(numeric) || numeric < 0 || numeric > 100000) {
      const label = key === 'serviceHours' ? '服务时长' : key === 'trainingHours' ? '培训时长' : '交通时长';
      return `${label}须为有效非负数`;
    }
  }
  const work = values.work.trim();
  if (!work || work.length > 500) return '工作内容须为 1～500 字';
  if (!values.location.trim() || values.location.length > 1000) return '具体工作地点须填写且不超过1000字';
  if (!values.dates.trim() || values.dates.length > 4000) return '正式工作日期须填写且不超过4000字';
  if (values.remark.length > 1000) return '备注须填写且不超过1000字';
  return null;
}

/** 台账行的徽标色调 — activity-service.js:22，逐字。 */
export function ledgerTone(entry: ServiceLedgerRow | null | undefined): 'success' | 'error' {
  return approved(entry) ? 'success' : 'error';
}