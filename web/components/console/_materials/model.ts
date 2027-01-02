/**
 * 物资中心 · 冻结共享层（S1 独占）
 *
 * 只放类型与本地派生。跨域纯逻辑一律转发 `@njuredcross/shared/materials-model`，
 * 不在域内复制。字段名与服务端投影后的英文键逐字一致（服务端原始行是中文键）。
 *
 * 权威出处：web/CONSOLE_MATERIALS_SPEC.md §1.3 / §1.5、lib/materials/service.js:83-114,199-210。
 */
import { statusFor } from '@njuredcross/shared';
import type { IndicatorTone } from '@njuredcross/shared';
import type { BadgeTone } from '@/components/ui/badge';
import type { ReactElement } from 'react';

export type {
  MaterialApplicationLike,
  MaterialApplicationActions,
  MaterialFlowLike,
  InventoryLifecyclePayload,
  ReturnTotals,
  ReturnTotalsPreview,
} from '@njuredcross/shared/materials-model';

export type MaterialsTab = 'tasks' | 'inventory' | 'applications' | 'flows';
/** 库存写入操作。流水里另有 '归还'（见 FLOW_OPERATIONS）。 */
export type StockOperation = '入库' | '出库' | '盘点增加' | '盘点减少' | '报损';
export type FlowOperation = StockOperation | '归还';
export type Availability = 'active' | 'disabled';
export type ThresholdStatus = 'critical' | 'notice' | null;
export type ReturnProgressState = 'unverified' | 'not-borrowed' | 'completed' | 'partial' | 'not-returned';
export type ApplicationFilter = 'all' | 'pending' | 'checkout' | 'borrowed' | 'overdue' | 'abnormal';
export type InventoryHealthFilter = 'all' | 'low';
export type AvailabilityFilter = 'all' | 'active' | 'disabled';

export interface InventoryItem {
  id: string;
  code: string;
  name: string;
  center: string;
  unit: string;
  cabinet: string;
  level: string;
  initial: number;
  baselineQuantity: number;
  quantity: number;
  difference: number;
  baselineDifference: number;
  baselineBorrowed: number;
  baselineReturned: number;
  baselineOutstanding: number;
  untrackedDifference: number;
  threshold: number | null;
  thresholdEnabled: boolean;
  outbound: number;
  returned: number;
  inbound: number;
  loss: number;
  adjustment: number;
  destinations: {
    applicationId: string;
    applicant: string;
    purpose: string;
    label: string;
    quantity: number;
    date: string | null;
  }[];
  sourceStatuses: string[];
  lowStock: boolean;
  thresholdStatus: ThresholdStatus;
  availability?: Availability;
  availabilityReason?: string;
  availabilityHistory?: {
    key?: string;
    date: string;
    operator: string;
    action: 'create' | 'disable' | 'restore';
    reason: string;
  }[];
  initialization?: 'inbound-ledger';
}

export interface MaterialApplication {
  id: string;
  /** `REQ-${id}` */
  code: string;
  approvalMode: 'automatic' | 'manual';
  requestedAssetCode: string | null;
  needsVerification?: boolean;
  materialId: string;
  applicant: string;
  purpose: string;
  items: string;
  quantity: number;
  status: string;
  approval: string;
  returnStatus: string;
  plannedBorrowDate: string | null;
  plannedReturnDate: string | null;
  actualBorrowDate: string | null;
  actualReturnDate: string | null;
  returned: boolean;
  overdueDays: number;
  assetCode: string;
  checkoutQuantity: number;
  returnedQuantity: number;
  lossQuantity: number;
  outstandingQuantity: number | null;
  /** 服务端投影出的字符串状态，不是 returnProgress() 的四元组。 */
  returnProgress: ReturnProgressState;
  syncPending: boolean;
  verified: boolean;
  hasHistory: boolean;
}

export interface MaterialFlow {
  id: string;
  applicationId: string;
  operation: string;
  material: string;
  assetCode: string;
  quantity: number;
  loss: number;
  before: number;
  after: number;
  operator: string;
  date: string | null;
  note: string;
  destination: string;
  syncPending: boolean;
  resolution: { note: string; operator: string; date: string } | null;
}

export interface ReadMeta {
  total: number;
  truncated: boolean;
  maxRows: number | null;
}

export interface Capabilities {
  inventoryLifecycle?: { mode: 'local-demo' | 'production'; create: boolean; availability: boolean };
  stockMovements?: { mode: 'local-only' | 'production'; remoteWrites: boolean };
}

export interface MaterialsSnapshot {
  ok: true;
  policy: { thresholdRule: string; source: string };
  reads: Record<'applications' | 'inventory' | 'config' | 'flows', ReadMeta>;
  stats: {
    categoryCount: number;
    totalInventoryItems: number;
    totalInitialQuantity: number;
    totalCurrentQuantity: number;
    totalDifference: number;
    totalUntrackedDifference: number;
    totalLossQuantity: number;
    lowStockCount: number;
    thresholdNoticeCount: number;
    pendingCount: number;
    borrowedCount: number;
    overdueCount: number;
    abnormalReturnCount: number;
    flowCount: number;
    activeQuantity?: number;
    disabledQuantity?: number;
  };
  /** 14 天序列，原生 UI 未画（§8）。 */
  series: { labels: string[]; inbound: number[]; outbound: number[] };
  inventory: InventoryItem[];
  applications: MaterialApplication[];
  pending: MaterialApplication[];
  overdue: MaterialApplication[];
  abnormalReturns: MaterialApplication[];
  lowStock: InventoryItem[];
  thresholdNotices: InventoryItem[];
  recentFlows: MaterialFlow[];
  capabilities?: Capabilities;
}

/** §1.5 冻结的区域组件契约。 */
export interface MaterialsRegionProps {
  snapshot: MaterialsSnapshot;
  reload: () => Promise<void>;
  navigate: (tab: MaterialsTab, filter?: string) => void;
}

export type MaterialsRegion = (props: MaterialsRegionProps) => ReactElement;

/* --------------------------------------------------------------------------
   本地派生常量（逐字照抄原生出处）
   -------------------------------------------------------------------------- */

export interface OperationConfig {
  value: StockOperation;
  label: string;
  tone: 'success' | 'accent' | 'info' | 'warning' | 'error';
  needsDestination: boolean;
  hint: string;
}

/** materials-preview.js:34-40 */
export const OPERATIONS: readonly OperationConfig[] = [
  { value: '入库', label: '入库', tone: 'success', needsDestination: false, hint: '新采购、回收或补充的物资进入库存。' },
  { value: '出库', label: '出库', tone: 'accent', needsDestination: true, hint: '不经借用单的直接领用，必须写明流转去向。' },
  { value: '盘点增加', label: '盘点增加', tone: 'info', needsDestination: false, hint: '盘点发现实际数量多于台账。' },
  { value: '盘点减少', label: '盘点减少', tone: 'warning', needsDestination: false, hint: '盘点发现实际数量少于台账。' },
  { value: '报损', label: '报损', tone: 'error', needsDestination: false, hint: '确认损坏、失效或无法继续使用。' },
] as const;

/** lib/materials/service.js:8 —— 库存写入可用操作（不含归还）。 */
export const STOCK_OPERATIONS: readonly StockOperation[] = ['入库', '出库', '盘点增加', '盘点减少', '报损'] as const;
/** lib/materials/service.js:7 —— 流水筛选用的全量操作。 */
export const FLOW_OPERATIONS: readonly FlowOperation[] = ['入库', '出库', '归还', '盘点增加', '盘点减少', '报损'] as const;

/** materials-preview.js:650-655 */
export const TAB_ITEMS: { value: MaterialsTab; label: string }[] = [
  { value: 'tasks', label: '任务队列' },
  { value: 'inventory', label: '库存台账' },
  { value: 'applications', label: '借用申请' },
  { value: 'flows', label: '出入库流水' },
] as const;

/** materials-preview.js:992-994 */
export const APPLICATION_FILTERS: { value: ApplicationFilter; label: string }[] = [
  { value: 'all', label: '全部申请' },
  { value: 'pending', label: '待审批' },
  { value: 'checkout', label: '待出库' },
  { value: 'borrowed', label: '借出中' },
  { value: 'overdue', label: '逾期未还' },
  { value: 'abnormal', label: '归还异常' },
] as const;

/** materials-preview.js:945 */
export const INVENTORY_HEALTH_FILTERS: { value: InventoryHealthFilter; label: string }[] = [
  { value: 'all', label: '全部物资' },
  { value: 'low', label: '低库存预警' },
] as const;

/** materials-preview.js:977 */
export const AVAILABILITY_FILTERS: { value: AvailabilityFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'active', label: '启用' },
  { value: 'disabled', label: '停用' },
] as const;

/* --------------------------------------------------------------------------
   本地派生函数
   -------------------------------------------------------------------------- */

/** materials-preview.js:42-44（MP 抽屉用，随机段 slice(2,8)）。 */
export function newIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
}

/** materials-lifecycle.js:13（新增/停用/恢复用，随机段 slice(2,10)，不要与上面统一）。 */
export function newLifecycleKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`.toUpperCase();
}

/** materials-preview.js:65-67 */
export function thresholdText(item: Pick<InventoryItem, 'thresholdEnabled' | 'threshold' | 'unit'>): string {
  return item.thresholdEnabled === false || item.threshold === null ? '未启用' : `${item.threshold} ${item.unit}`;
}

export interface HealthDescriptor {
  label: string;
  tone: BadgeTone;
  icon?: string;
}

/** materials-preview.js:57-63 —— 判定顺序不可调换。 */
export function inventoryHealth(item: InventoryItem): HealthDescriptor {
  if (item.availability === 'disabled') return { label: '停用', tone: 'warning', icon: 'close' };
  if (item.thresholdEnabled === false) return { label: '预警未启用', tone: 'neutral' };
  if (item.thresholdStatus === 'critical') return { label: '低库存', tone: 'warning', icon: 'alert' };
  if (item.thresholdStatus === 'notice') return { label: '阈值待校准', tone: 'neutral', icon: 'info' };
  return { label: '正常', tone: 'success', icon: 'check' };
}

/** materials-preview.js:27-32 —— 待审批/待审核 一律 error + .material-pending-status。 */
export function applicationStatusTone(status: string): { tone: IndicatorTone; className: string | null } {
  const value = String(status ?? '');
  if (/待审批|待审核/.test(value)) return { tone: 'error', className: 'material-pending-status' };
  return { tone: statusFor(value).tone, className: null };
}

/**
 * 服务端符号表（lib/materials/service.js:24）。只用于核对与展示，
 * 客户端提交前的预览请用 previewDelta()。
 */
export function operationDelta(operation: string, quantity: number): number {
  if (['入库', '归还', '盘点增加'].includes(operation)) return quantity;
  if (['出库', '报损', '盘点减少'].includes(operation)) return -quantity;
  return 0;
}

/**
 * materials-preview.js:167-170 的客户端 delta()：没有 '归还' 分支，未知操作按 −q。
 * §6.2 允许的唯一客户端算术。
 */
export function previewDelta(operation: string, quantity: number): number {
  return ['入库', '盘点增加'].includes(operation) ? quantity : -quantity;
}

/** materials-preview.js:681-683 —— InventoryItem 自身没有 syncPending 字段。 */
export function assetSyncPending(item: InventoryItem, applications: MaterialApplication[] | undefined): boolean {
  return Boolean(
    (item as InventoryItem & { syncPending?: boolean }).syncPending
      || applications?.some((application) => application.syncPending && application.assetCode === item.code),
  );
}

/** D8：非 local-demo 模式不得出现「（本地演示）」字样。 */
export function lifecycleIsLocal(capabilities: Capabilities | undefined): boolean {
  return capabilities?.inventoryLifecycle?.mode === 'local-demo';
}

export function lifecycleLabel(capabilities: Capabilities | undefined, label: string): string {
  return lifecycleIsLocal(capabilities) ? `${label}（本地演示）` : label;
}

export function isMaterialsTab(value: string | null | undefined): value is MaterialsTab {
  return value === 'tasks' || value === 'inventory' || value === 'applications' || value === 'flows';
}

export function isApplicationFilter(value: string | null | undefined): value is ApplicationFilter {
  return APPLICATION_FILTERS.some((entry) => entry.value === value);
}

export function isInventoryHealthFilter(value: string | null | undefined): value is InventoryHealthFilter {
  return value === 'all' || value === 'low';
}

export function isAvailabilityFilter(value: string | null | undefined): value is AvailabilityFilter {
  return value === 'all' || value === 'active' || value === 'disabled';
}

/** 服务端排序，客户端不得重排；这里只做筛选。 */
export function filterInventory(
  snapshot: MaterialsSnapshot,
  health: InventoryHealthFilter,
  availability: AvailabilityFilter,
): InventoryItem[] {
  return snapshot.inventory.filter(
    (item) =>
      (health !== 'low' || item.lowStock)
      && (availability === 'all'
        || (availability === 'disabled' ? item.availability === 'disabled' : item.availability !== 'disabled')),
  );
}