/**
 * Frozen view ↔ form contract for `/reimbursements` (REIMBURSEMENTS_SPEC §1).
 *
 * The form agent imports these types and never redefines them. Everything here
 * is either a wire shape taken from the live payload (spec §2) or a pure
 * derivation; the shared semantic modules are import-only forwarders and are
 * never re-implemented (spec §7).
 *
 * Money is **cents** on the wire (`amountCents`). Yuan strings only ever appear
 * at the display boundary (`reimbursementAmount`) or in a form input.
 */
import {
  recentReimbursementActivities,
  type ReimbursementActivity as SharedReimbursementActivity,
} from '@njuredcross/shared/reimbursement-activities';
import type {
  MaterialBundleSource,
  MaterialKind,
  ReimbursementExpenseItem,
} from '@njuredcross/shared/reimbursement-files';
import type { ReimbursementUploadLimits } from '@njuredcross/shared/reimbursement-limits';
import type { BadgeTone } from '@/components/ui/badge';

/* --------------------------------------------------------------------------
   Wire shapes
   -------------------------------------------------------------------------- */

/**
 * The activity axis is owned by the frozen forwarder, so this is an alias, not a
 * second definition: `campus` / `category` / `date` / `timeSlot` stay optional
 * exactly as the shared contract declares them.
 */
export type ReimbursementActivity = SharedReimbursementActivity;

export type { ReimbursementExpenseItem, MaterialKind, MaterialBundleSource };

/** v3 workflow enum (lib/reimbursements/workflow.js:4-5). Logic branches on this. */
export type ReimbursementStatus = 'pending' | 'final_pending' | 'initial_returned' | 'returned' | 'approved';

export interface ReimbursementReview {
  revision?: number;
  bundleId?: string;
  actor?: string;
  at?: string;
  note?: string;
  summaryId?: string;
  [key: string]: unknown;
}

export interface ReimbursementHistoryEntry {
  action: string;
  actor?: string;
  at?: string;
  bundleId?: string;
  revision?: number;
  stateVersion?: number;
  /** Present on return entries; drives the 补充要求 line and the supplement hint. */
  note?: string;
  changes?: { before: Record<string, unknown>; after: Record<string, unknown> } | null;
}

export interface ReimbursementOriginalFile {
  name: string;
  originalName?: string;
  kind: MaterialKind | string;
  url: string;
  size?: number;
  expenseItemId?: string;
  materialType?: string;
}

export interface ReimbursementBundle {
  id: string;
  pageCount?: number;
  createdAt?: string;
  sources?: MaterialBundleSource[];
  analyses?: unknown[];
  mergedName?: string | null;
  mergedUrl?: string | null;
  supportingDocxUrl?: string | null;
  supportingDocxName?: string | null;
  originalUrls: ReimbursementOriginalFile[];
}

export interface ReimbursementPaymentRecord {
  paidDate?: string;
  amountCents?: number;
  actor?: string;
  reference?: string;
}

/** One row of `GET /api/reimbursements/mine`. Keys verified against the live API. */
export interface ReimbursementRequest {
  id: string;
  code: string;
  owner?: string;
  name: string;
  purpose: string;
  amountCents: number;
  status: ReimbursementStatus;
  /** Chinese display string. Badges show this; never branch on it. */
  statusLabel: string;
  revision: number;
  stateVersion?: number;
  workflowVersion?: number;
  createdAt?: string;
  updatedAt?: string;
  bundleId?: string;
  bundle: ReimbursementBundle | null;
  activityId?: string | null;
  activityName?: string | null;
  activityNameSnapshot?: string | null;
  expenseDate?: string | null;
  voucherNote?: string | null;
  expenseItems?: ReimbursementExpenseItem[];
  history?: ReimbursementHistoryEntry[];
  initialAssignment?: { key?: string; name?: string; campus?: string } | null;
  initialReview?: ReimbursementReview | null;
  finalReview?: ReimbursementReview | null;
  paymentStatus?: string;
  paymentRecord?: ReimbursementPaymentRecord | null;
  financeItems?: unknown[];
  /** Legacy claims keep the rules version they were filed under (spec §6.5). */
  materialRulesVersion?: number;
  meetingRelated?: boolean;
  singleOrderConfirmed?: boolean;
  sharedPaymentCents?: number;
  [key: string]: unknown;
}

export interface ReimbursementMaterialUploads {
  version?: number;
  kinds?: readonly string[];
  automaticNames?: boolean;
  supportingFormats?: readonly string[];
}

export interface ReimbursementWorkflow {
  version?: number;
  permissions?: readonly string[];
  requireDistinctReviewers?: boolean;
  activityReview?: unknown;
  financeWorkspace?: unknown;
  requestEditing?: unknown;
  retainedMaterials?: boolean;
  paymentRegistration?: unknown;
  ledger?: unknown;
  exports?: unknown;
  [key: string]: unknown;
}

/**
 * Raw `GET /api/reimbursements/config` payload. `available` / `message` /
 * `activityWarning` are absent locally but production returns them, so both
 * branches are part of the contract (spec §2/§3).
 */
export interface ReimbursementConfig {
  ok?: boolean;
  local?: boolean;
  persistent?: boolean;
  available?: boolean;
  message?: string;
  activityWarning?: string;
  notice?: string;
  limits?: ReimbursementUploadLimits;
  materialUploads?: ReimbursementMaterialUploads;
  bankAccount?: unknown;
  workflow?: ReimbursementWorkflow;
  [key: string]: unknown;
}

/* --------------------------------------------------------------------------
   Frozen props contract (spec §1) — the form agent drops a component in here
   -------------------------------------------------------------------------- */

export interface ReimbursementFormProps {
  /** GET /api/reimbursements/config 的原始 payload。 */
  config: ReimbursementConfig;
  /** GET /api/reimbursements/activities 的 activities，未过滤。 */
  activities: ReimbursementActivity[];
  /** null = 新建申请；非 null = 补充重提，用这条已存申请预填。 */
  supplement: ReimbursementRequest | null;
  /** 提交成功。view 负责展示 receipt、刷新我的报销、清掉 supplement。 */
  onSubmitted: (request: ReimbursementRequest) => void;
  /** 用户点「取消补充」。view 把 supplement 置回 null。 */
  onCancelSupplement: () => void;
}

/* --------------------------------------------------------------------------
   Boot gating (spec §3) — pure, so the legacy branch is unit-testable
   -------------------------------------------------------------------------- */

/** Native reimbursements.js:396 whitelist; anything else is dropped. */
export const SUPPORTING_FORMAT_WHITELIST: readonly string[] = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'];

export const REIMBURSEMENT_UNAVAILABLE = '财务报销尚未正式开放，请联系财务负责人。';
export const REIMBURSEMENT_NO_ACTIVITIES =
  '近 30 天暂无可选活动，或活动尚未登记校区。请联系管理员核对活动资料；已有申请仍可查看或补充。';
export const REIMBURSEMENT_NOT_ENABLED = '当前环境尚未启用报销申请，请稍后再试。';
export const REIMBURSEMENT_LINK_MISSING = '未找到邮件对应的申请，请确认当前登录的是申请人账号。';

export interface ReimbursementBoot {
  retainOnServer: boolean;
  typedUploads: boolean;
  supportingFormats: string[];
  /** False only when the backend predates grouping metadata; never hard-coded. */
  activityGrouping: boolean;
  /** Warning strings in native append order: activityWarning, then empty window. */
  warnings: string[];
}

/** The association window, with native's `requireCampus: activityGrouping` option. */
export function recentActivities(
  activities: readonly ReimbursementActivity[],
  activityGrouping: boolean,
  now?: Date,
): ReimbursementActivity[] {
  return recentReimbursementActivities(activities, now ?? new Date(), { requireCampus: activityGrouping });
}

/** Steps 3-7 of the boot chain, in order. Step 1/2/8/9 live in the view. */
export function deriveBoot(config: ReimbursementConfig, activities: readonly ReimbursementActivity[]): ReimbursementBoot {
  const retainOnServer = config.workflow?.retainedMaterials === true;
  const typedUploads = (config.materialUploads?.version ?? 0) >= 2;
  let supportingFormats: string[] = ['pdf'];
  if (typedUploads && Array.isArray(config.materialUploads?.supportingFormats)) {
    supportingFormats = config.materialUploads.supportingFormats.filter((extension) =>
      SUPPORTING_FORMAT_WHITELIST.includes(extension),
    );
  }
  const activityGrouping = activities.some((activity) => Object.hasOwn(activity, 'campus'));
  const warnings: string[] = [];
  if (config.activityWarning) warnings.push(config.activityWarning);
  if (!recentActivities(activities, activityGrouping).length) warnings.push(REIMBURSEMENT_NO_ACTIVITIES);
  return { retainOnServer, typedUploads, supportingFormats, activityGrouping, warnings };
}

/** Step 9: a 404 anywhere in the boot chain means the module is not enabled here. */
export function bootFailureMessage(error: { status?: number; message?: string } | null | undefined): string {
  return error?.status === 404 ? REIMBURSEMENT_NOT_ENABLED : error?.message || '请稍后重试。';
}

/* --------------------------------------------------------------------------
   Display derivations (spec §4)
   -------------------------------------------------------------------------- */

/**
 * `¥128.50`. Native shared/reimbursements-api.js:28 is `¥${(cents / 100).toFixed(2)}`;
 * that module is DOM-bound and has no forwarder, so the formatter is reproduced
 * here from integer cents (no float accumulation) and parity-tested against the
 * native expression.
 */
export function reimbursementAmount(cents: number | null | undefined): string {
  const value = Number.isSafeInteger(cents) ? (cents as number) : 0;
  const sign = value < 0 ? '-' : '';
  const whole = Math.floor(Math.abs(value) / 100);
  const fraction = String(Math.abs(value) % 100).padStart(2, '0');
  return `¥${sign}${whole}.${fraction}`;
}

/** native material-ui.js:17 — tone from the English enum, label from statusLabel. */
export function statusTone(status: string): BadgeTone {
  if (status === 'approved') return 'success';
  if (status === 'returned' || status === 'initial_returned') return 'warning';
  return 'info';
}

/** Row header: joined expense labels, else purpose, else the generic noun. */
export function requestTitle(request: ReimbursementRequest): string {
  return (
    request.expenseItems
      ?.map((row) => row.label)
      .filter(Boolean)
      .join('、') ||
    request.purpose ||
    '报销材料'
  );
}

export function requestActivityName(request: ReimbursementRequest, activities: readonly ReimbursementActivity[]): string {
  return (
    request.activityName ||
    activities.find((activity) => activity.id === request.activityId)?.name ||
    '未关联活动'
  );
}

/** Only `returned` rows carry a supplement requirement (native :361). */
export function supplementRequirement(request: ReimbursementRequest): string | null {
  if (request.status !== 'returned') return null;
  return `补充要求：${request.history?.at(-1)?.note || '请查看审核记录'}`;
}

/** Drawer title (native :367). */
export function detailTitle(request: ReimbursementRequest): string {
  return request.activityName || '报销申请详情';
}

/** Supplement banner text (native :356), owned by the view so the form stays dumb. */
export function supplementHint(request: ReimbursementRequest): string {
  return `正在补充 ${request.code}：${request.history?.at(-1)?.note || ''}。已保留原附件，可替换、移除或追加。`;
}