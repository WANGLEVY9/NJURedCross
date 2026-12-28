'use client';

/**
 * Single console-side source for the reimbursement endpoints, mirroring
 * public/app/shared/reimbursements-api.js. Frozen by the main agent: the queue
 * and finance implementers import from here so the two workspaces cannot drift
 * on paths, payload shapes or the cents convention.
 */
import { request, requestBlob } from '@/lib/api';
import type { FinanceSelection } from '@njuredcross/shared/reimbursement-finance-contract';
import type { PageAnalysis } from '@njuredcross/shared/invoice-checks';
import type { MaterialBundleSource } from '@njuredcross/shared/reimbursement-files';

const ROOT = '/api/reimbursements';

export type ReimbursementStatus = 'pending' | 'final_pending' | 'initial_returned' | 'returned' | 'approved';
export type FinancePermission = 'initial' | 'final' | 'view' | 'payment';

export interface ReimbursementWorkflow {
  version: number;
  permissions: FinancePermission[];
  requireDistinctReviewers?: boolean;
  activityReview?: boolean;
  financeWorkspace?: boolean;
  requestEditing?: boolean;
  retainedMaterials?: boolean;
  paymentRegistration?: boolean;
  ledger?: boolean;
  exports?: boolean;
}

export interface ReimbursementConfig {
  ok: boolean;
  local?: boolean;
  persistent?: boolean;
  available?: boolean;
  message?: string;
  notice?: string;
  activityWarning?: string;
  bankAccount?: boolean;
  limits?: { files: number; fileMB: number; totalMB: number; pages: number };
  materialUploads?: { version: number; kinds: string[]; automaticNames: boolean; supportingFormats: string[] };
  workflow?: ReimbursementWorkflow;
}

export interface ReimbursementExpenseItem {
  id: string;
  category: string;
  label?: string;
  amountCents?: number;
  note?: string;
  railJourney?: { fromStation?: string; toStation?: string; journey?: string };
}

/** One entry per uploaded original, in bundle order; see local-service.js:89. */
export interface ReimbursementOriginalFile {
  name: string;
  originalName?: string;
  size?: number | null;
  kind?: string;
  expenseItemId?: string;
  materialType?: string;
  url?: string;
}

export interface ReimbursementBundle {
  id: string;
  pageCount?: number;
  sources?: MaterialBundleSource[];
  analyses?: PageAnalysis[];
  mergedName?: string;
  mergedUrl?: string;
  supportingDocxUrl?: string;
  supportingDocxName?: string;
  originalUrls?: ReimbursementOriginalFile[];
}

export interface ReimbursementHistoryEntry {
  action: string;
  actor?: string;
  at?: string;
  note?: string;
  bundleId?: string;
  revision?: number;
}

export interface ConsoleReimbursementRequest {
  id: string;
  code: string;
  owner?: string;
  name: string;
  purpose: string;
  amountCents: number;
  status: ReimbursementStatus;
  statusLabel?: string;
  revision: number;
  stateVersion?: number;
  workflowVersion?: number;
  activityId?: string;
  activityName?: string;
  activityNameSnapshot?: string;
  expenseDate?: string;
  voucherNote?: string;
  expenseItems: ReimbursementExpenseItem[];
  bundle: ReimbursementBundle;
  history: ReimbursementHistoryEntry[];
  paymentStatus?: string;
  paymentEligibility?: { eligible?: boolean; reason?: string };
  summaryEligibility?: unknown;
  initialReview?: unknown;
  finalReview?: unknown;
  [key: string]: unknown;
}

export interface ReimbursementListPayload {
  ok: boolean;
  requests: ConsoleReimbursementRequest[];
  truncated?: boolean;
}

export interface ReimbursementActivityRecord {
  id: string;
  name: string;
  date?: string;
  timeSlot?: string;
  location?: string;
  campus?: string;
  category?: string;
  participantCount?: number | null;
  description?: string;
  unitName?: string;
  fundAccount?: string;
  revision?: number;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface SummaryForm {
  handlerName: string;
  handlerPhone: string;
  fillDate: string;
}

export interface SummarySelection {
  requestId: string;
  revision: number;
  itemIds?: string[];
  stateVersion?: number;
}

/** `amount` is yuan text, at most two decimals; the server converts to cents. */
export interface SummarySettlement {
  requestId: string;
  itemId: string;
  amount: string;
  reason: string;
}

export interface SummaryCreateBody {
  itemOrder: { requestId: string; itemId: string }[];
  activityId: string;
  activityRevision?: number;
  selections: SummarySelection[];
  settlements?: SummarySettlement[];
  mergeSameItems?: boolean;
  form: SummaryForm;
  idempotencyKey: string;
  duplicateMaterialsConfirmed?: boolean;
}

export interface SummaryOutstanding {
  requestId: string;
  code: string;
  status: ReimbursementStatus;
  itemIds: string[];
}

export interface SummaryRecord {
  id: string;
  code: string;
  /** 2 only when the activity-review workflow generated it; 1 is the legacy form. */
  protocolVersion: number;
  status?: 'draft' | 'approved' | 'returned';
  stateVersion?: number;
  activity: ReimbursementActivityRecord;
  form: SummaryForm;
  selections: SummarySelection[];
  rows: Record<string, unknown>[];
  itemOrder: { requestId: string; itemId: string }[];
  outstanding: SummaryOutstanding[];
  mergeSameItems: boolean;
  totalCents: number;
  amountUpper: string;
  attachmentPages: number;
  duplicateMaterials: { sha256: string; requestCodes: string[] }[];
  duplicateMaterialsConfirmed?: boolean;
  unmergedAttachments?: { requestId: string; name: string; sha256?: string; url: string }[];
  formUrl: string;
  packetUrl: string;
  createdAt?: string;
  [key: string]: unknown;
}

export const reimbursementAmount = (cents: number): string => `¥${(cents / 100).toFixed(2)}`;

export const operationKey = (): string => crypto.randomUUID();

export const reimbursementsApi = {
  config: () => request<ReimbursementConfig>(`${ROOT}/config`),
  list: () => request<ReimbursementListPayload>(ROOT),
  finance: () => request<Record<string, unknown>>(`${ROOT}/finance`),
  ledger: (filters: Record<string, string>) => request<Record<string, unknown>>(`${ROOT}/ledger?${new URLSearchParams(filters)}`),
  activities: () => request<{ activities: ReimbursementActivityRecord[] }>(`${ROOT}/activities`),
  saveActivity: (body: Record<string, unknown>) =>
    request<{ activity: ReimbursementActivityRecord }>(`${ROOT}/activities`, { method: 'POST', body }),
  summaries: () => request<{ summaries: SummaryRecord[] }>(`${ROOT}/summaries`),
  summaryDetails: (id: string) => request<SummaryRecord>(`${ROOT}/summaries/${encodeURIComponent(id)}`),
  previewSummary: (body: SummaryCreateBody) =>
    request<{ summary: SummaryRecord }>(`${ROOT}/summaries/preview`, { method: 'POST', body }),
  createSummary: (body: SummaryCreateBody) =>
    request<{ summary: SummaryRecord; duplicate?: boolean }>(`${ROOT}/summaries`, { method: 'POST', body }),
  reviewSummary: (id: string, body: Record<string, unknown>) =>
    request<{ summary: SummaryRecord }>(`${ROOT}/summaries/${encodeURIComponent(id)}/review`, { method: 'POST', body }),
  analyze: (bundleId: string, page: number) =>
    request<{ analysis: PageAnalysis }>(`${ROOT}/bundles/${encodeURIComponent(bundleId)}/analyze`, { method: 'POST', body: { page } }),
  requestDetails: (id: string) => request<{ request: ConsoleReimbursementRequest }>(`${ROOT}/requests/${encodeURIComponent(id)}`),
  review: (id: string, body: Record<string, unknown>) =>
    request<{ request: ConsoleReimbursementRequest }>(`${ROOT}/requests/${encodeURIComponent(id)}/review`, { method: 'POST', body }),
  editRequest: (id: string, body: Record<string, unknown>) =>
    request<{ request: ConsoleReimbursementRequest }>(`${ROOT}/requests/${encodeURIComponent(id)}/edit`, { method: 'POST', body }),
  registerPayment: (id: string, body: Record<string, unknown>) =>
    request<{ request: ConsoleReimbursementRequest }>(`${ROOT}/requests/${encodeURIComponent(id)}/payment`, { method: 'POST', body }),
  moveItems: (body: { selections: FinanceSelection[]; activityId: string }) =>
    request<{ ok: boolean }>(`${ROOT}/finance/move`, { method: 'POST', body }),
  registerFunding: (id: string, body: Record<string, unknown>) =>
    request<{ ok: boolean }>(`${ROOT}/finance/summaries/${encodeURIComponent(id)}/funding`, { method: 'POST', body }),
  payItems: (body: Record<string, unknown>) =>
    request<{ ok: boolean }>(`${ROOT}/finance/payments`, { method: 'POST', body }),
  /** Excel export. POST so the column list and filters travel in the body. */
  ledgerExport: (body: { mode: 'requests' | 'items'; columns: string[]; filters: Record<string, string> }, signal?: AbortSignal) =>
    requestBlob(`${ROOT}/ledger/export`, { method: 'POST', body, signal }),
  ledgerArchive: (filters: { month: string; activityId?: string }, signal?: AbortSignal) =>
    requestBlob(`${ROOT}/ledger/archive?${new URLSearchParams(filters)}`, { method: 'GET', signal }),
};

/** The five v3 workflow states; `paid` is a payment status, not a workflow state. */
export const REVIEW_STATUS_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'pending', label: '待初审' },
  { value: 'initial_returned', label: '复审退回初审' },
  { value: 'final_pending', label: '待复审' },
  { value: 'returned', label: '待申请人补充' },
  { value: 'approved', label: '复审通过／待打款' },
  { value: 'paid', label: '已打款' },
  { value: '', label: '全部' },
];

export const may = (workflow: ReimbursementWorkflow | undefined, permission: FinancePermission): boolean =>
  workflow?.permissions?.includes(permission) ?? false;

export const initialStage = (item: ConsoleReimbursementRequest): boolean =>
  item.status === 'pending' || item.status === 'initial_returned';