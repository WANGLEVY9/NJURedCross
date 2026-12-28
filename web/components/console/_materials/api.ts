/**
 * 物资中心 · API 动词（S1 独占，冻结）
 *
 * 逐字镜像 public/app/core/api.js:492-514 与 materials-return-review.js / materials-inbound-review.js。
 * 端点路径与 root 切换不许「统一」：只有 createInventory / movement / updateAvailability /
 * returns / reviewReturn / inbound / reviewInbound 走 managementRoot()，其余硬编码 ROOT。
 *
 * 一律走 web/lib/api.ts 的 request<T>()：CSRF 与 401 清理已在其中，
 * 且 request 自己上报一次 `api` phase —— 外面不要再包 timeBrowserPhase(route,'api',…)。
 */
import { getSessionState, request } from '@/lib/api';
import type { RequestOptions } from '@/lib/api';
import type {
  Capabilities,
  InventoryItem,
  MaterialApplication,
  MaterialFlow,
  MaterialsSnapshot,
  ReadMeta,
  StockOperation,
} from './model';

const ROOT = '/api/materials';

/** core/api.js:450 —— 本地预览会话走 /api/preview/materials。 */
export const managementRoot = (): string =>
  getSessionState().user?.localPreview === true ? '/api/preview/materials' : '/api/materials';

/* --------------------------------------------------------------------------
   载荷类型
   -------------------------------------------------------------------------- */

export interface SchemaFieldOption {
  value: string;
  label: string;
}

export interface SchemaFieldMeta {
  editable: boolean;
  type: string;
  options: (string | { value?: string; name?: string; label?: string })[];
  min?: number;
  integer?: boolean;
}

export type InventoryFieldKey = 'name' | 'unit' | 'center' | 'cabinet' | 'level' | 'threshold' | 'thresholdEnabled';
export type CreationFieldKey = InventoryFieldKey | 'initialQuantity';

export interface MaterialsSchema {
  ok: true;
  fields: Record<InventoryFieldKey, SchemaFieldMeta>;
  baselineEditable: boolean;
  capabilities?: Capabilities;
  creation?: {
    fields: Record<CreationFieldKey, SchemaFieldMeta>;
    required: string[];
    assetCode: string;
    stockInitialization: string;
  };
  preview?: unknown;
}

export interface FlowsFilters {
  page?: number | string;
  pageSize?: number | string;
  q?: string;
  assetCode?: string;
  operation?: string;
  operator?: string;
  from?: string;
  to?: string;
  errorOnly?: string;
}

export interface FlowsPayload {
  ok: true;
  flows: MaterialFlow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  reads?: Record<string, ReadMeta>;
  preview?: unknown;
}

export interface ScanPayload {
  ok: true;
  item: InventoryItem;
  preview?: unknown;
}

export interface TransactionBody {
  assetCode: string;
  operation: StockOperation;
  quantity: number;
  destination?: string;
  note?: string;
  idempotencyKey: string;
}

export interface TransactionPayload {
  ok: true;
  item?: InventoryItem;
  flow?: MaterialFlow;
  /** service.js:305,307 —— 幂等命中与新登记都带 flowId 与 message。 */
  flowId?: string;
  message?: string;
  duplicate?: boolean;
  syncPending?: boolean;
}

export interface InventoryPayload {
  ok: true;
  item?: InventoryItem;
  duplicate?: boolean;
  syncPending?: boolean;
}

export interface CreateInventoryBody {
  idempotencyKey: string;
  name?: string;
  unit?: string;
  center?: string;
  cabinet?: string;
  level?: string;
  initialQuantity?: number;
  threshold?: number;
  thresholdEnabled?: boolean;
}

export interface UpdateInventoryBody {
  name?: string;
  unit?: string;
  center?: string;
  cabinet?: string;
  level?: string;
  threshold?: number;
  thresholdEnabled?: boolean;
  revision?: number;
  physicalChecked?: boolean;
}

export interface AvailabilityBody {
  availability: 'active' | 'disabled';
  reason: string;
  idempotencyKey: string;
}

export interface ApplicationPayload {
  ok: true;
  application?: MaterialApplication;
  item?: InventoryItem;
  flow?: MaterialFlow;
  duplicate?: boolean;
  syncPending?: boolean;
}

export interface FlowPayload {
  ok: true;
  flow?: MaterialFlow;
  application?: MaterialApplication;
  /** service.js:326 reviewFlow / synchronize 的成功文案。 */
  message?: string;
  duplicate?: boolean;
  syncPending?: boolean;
}

/**
 * 归还 / 入库核对记录。两条权威路径的并集：
 * `lib/materials/local-returns.js:53-55`、`local-portal.js:80-81`（本地沙箱），
 * `production-workflow.js:45` 经 `:17 publicRecord` 剥掉 owner/fingerprint/photo/
 * kind/creation/actor/processingActor —— `processing` 不在剥离名单里，会下发。
 */
export interface MaterialsReviewRecord {
  id: string;
  code: string;
  assetCode: string;
  name: string;
  unit: string;
  quantity: number;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  revision: number;
  createdAt?: string;
  /** 只有归还登记带照片；入库登记没有这个字段。 */
  photoUrl?: string | null;
  applicationId?: string;
  applicationCode?: string;
  materialId?: string;
  /** 入库登记的来源与存放位置。 */
  source?: string;
  location?: string;
  /** local-portal.js:104 拒绝时写 null。 */
  flowId?: string | null;
  reviewer?: string;
  reviewNote?: string;
  reviewedAt?: string;
  /** 已入账但借用单状态待同步（materials-return-review.js:19,35,42,44）。 */
  syncPending?: boolean;
  /** production-workflow.js:90-94 —— 原核对未确认，退回按钮要禁用。 */
  processing?: boolean;
}

/** GET /returns 与 /inbound：local-returns.js:63、local-portal.js:87、production-workflow.js:45。 */
export interface ReviewQueuePayload {
  ok: true;
  local?: boolean;
  /** 只有生产路径下发；沙箱缺失即视为已开放（原生判的是 `=== false`）。 */
  registrationReady?: boolean;
  records?: MaterialsReviewRecord[];
  preview?: unknown;
}

/** POST /returns|/inbound/<id>/review：local-returns.js:94,98、local-portal.js:105。 */
export interface ReviewResultPayload {
  ok: true;
  local?: boolean;
  record?: MaterialsReviewRecord;
  flowId?: string | null;
  syncPending?: boolean;
  message?: string;
}

/* --------------------------------------------------------------------------
   动词
   -------------------------------------------------------------------------- */

/** GET /api/materials/overview —— options 原样透传给 request（例如 { signal }）。 */
export const overview = (options: RequestOptions = {}): Promise<MaterialsSnapshot> =>
  request<MaterialsSnapshot>(`${ROOT}/overview`, options);

/** GET /api/materials/schema */
export const schema = (options: RequestOptions = {}): Promise<MaterialsSchema> =>
  request<MaterialsSchema>(`${ROOT}/schema`, options);

/** GET /api/materials/scan?code=<enc> */
export const scan = (code: string): Promise<ScanPayload> =>
  request<ScanPayload>(`${ROOT}/scan?code=${encodeURIComponent(code)}`);

/** 返回字符串喂 <img src>（image/svg+xml），不是 request。 */
export const qrUrl = (id: string): string => `${ROOT}/inventory/${encodeURIComponent(id)}/qr`;

/** GET /api/materials/flows?<qs> —— 空串 / null / undefined 的键一律不发送。 */
export const flows = (filters: FlowsFilters = {}): Promise<FlowsPayload> => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== null && value !== undefined) query.set(key, String(value));
  }
  return request<FlowsPayload>(`${ROOT}/flows?${query}`);
};

export const approve = (id: string): Promise<ApplicationPayload> =>
  request<ApplicationPayload>(`${ROOT}/applications/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {} });

export const reject = (id: string, reason: string): Promise<ApplicationPayload> =>
  request<ApplicationPayload>(`${ROOT}/applications/${encodeURIComponent(id)}/reject`, { method: 'POST', body: { reason } });

export const checkout = (id: string, form: FormData): Promise<ApplicationPayload> =>
  request<ApplicationPayload>(`${ROOT}/applications/${encodeURIComponent(id)}/checkout`, { method: 'POST', form });

export const returnItems = (id: string, form: FormData): Promise<ApplicationPayload> =>
  request<ApplicationPayload>(`${ROOT}/applications/${encodeURIComponent(id)}/return`, { method: 'POST', form });

export const transaction = (body: TransactionBody): Promise<TransactionPayload> =>
  request<TransactionPayload>(`${ROOT}/transactions`, { method: 'POST', body });

export const updateInventory = (id: string, body: UpdateInventoryBody): Promise<InventoryPayload> =>
  request<InventoryPayload>(`${ROOT}/inventory/${encodeURIComponent(id)}`, { method: 'PATCH', body });

/** 原生名 createInventoryDemo。 */
export const createInventory = (body: CreateInventoryBody): Promise<InventoryPayload> =>
  request<InventoryPayload>(`${managementRoot()}/inventory`, { method: 'POST', body });

/** 原生名 movementDemo，FormData。 */
export const movement = (form: FormData): Promise<TransactionPayload> =>
  request<TransactionPayload>(`${managementRoot()}/movements`, { method: 'POST', form });

/** 原生名 updateAvailabilityDemo。 */
export const updateAvailability = (id: string, body: AvailabilityBody): Promise<InventoryPayload> =>
  request<InventoryPayload>(`${managementRoot()}/inventory/${encodeURIComponent(id)}/availability`, { method: 'PATCH', body });

export const retrySync = (id: string): Promise<FlowPayload> =>
  request<FlowPayload>(`${ROOT}/flows/${encodeURIComponent(id)}/retry-sync`, { method: 'POST', body: {} });

export const reviewFlow = (id: string, note: string): Promise<FlowPayload> =>
  request<FlowPayload>(`${ROOT}/flows/${encodeURIComponent(id)}/review`, { method: 'PATCH', body: { note } });

/** GET ${managementRoot()}/returns —— materials-return-review.js:25 */
export const returns = (): Promise<ReviewQueuePayload> => request<ReviewQueuePayload>(`${managementRoot()}/returns`);

/** POST ${managementRoot()}/returns/<enc>/review —— materials-return-review.js:52-54 */
export const reviewReturn = (id: string, body: Record<string, unknown>): Promise<ReviewResultPayload> =>
  request<ReviewResultPayload>(`${managementRoot()}/returns/${encodeURIComponent(id)}/review`, { method: 'POST', body });

/** GET ${managementRoot()}/inbound —— materials-inbound-review.js:25 */
export const inbound = (): Promise<ReviewQueuePayload> => request<ReviewQueuePayload>(`${managementRoot()}/inbound`);

/** POST ${managementRoot()}/inbound/<enc>/review —— materials-inbound-review.js:49-51 */
export const reviewInbound = (id: string, body: Record<string, unknown>): Promise<ReviewResultPayload> =>
  request<ReviewResultPayload>(`${managementRoot()}/inbound/${encodeURIComponent(id)}/review`, { method: 'POST', body });

/** 域内聚合，便于 `import { materialsApi } from '../api'` 的写法。 */
export const materialsApi = {
  managementRoot,
  overview,
  schema,
  scan,
  qrUrl,
  flows,
  approve,
  reject,
  checkout,
  returnItems,
  transaction,
  updateInventory,
  createInventory,
  movement,
  updateAvailability,
  retrySync,
  reviewFlow,
  returns,
  reviewReturn,
  inbound,
  reviewInbound,
};