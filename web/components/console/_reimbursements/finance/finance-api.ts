import { request } from '@/lib/api';
import { reimbursementsApi } from '../api';
import type { FinanceActivity, FinanceBatch, FinancePayload, FinanceRequest } from './model';

/**
 * The finance projections carry their own row shapes, so the reads stay typed
 * here; the verbs whose payloads are shared with the summary and ledger screens
 * come from the frozen `../api` so the three workspaces cannot drift on paths.
 * Every call goes through `request()`, which owns the single `api` telemetry phase.
 */
const ROOT = '/api/reimbursements';

export const financeApi = {
  workspace: () => request<FinancePayload>(`${ROOT}/finance`),
  requestDetails: (id: string) => request<{ request: FinanceRequest }>(`${ROOT}/requests/${encodeURIComponent(id)}`),
  moveItems: reimbursementsApi.moveItems,
  registerFunding: reimbursementsApi.registerFunding,
  payItems: reimbursementsApi.payItems,
  saveActivity: (body: Record<string, unknown>) => request<{ activity: FinanceActivity }>(`${ROOT}/activities`, { method: 'POST', body }),
  editRequest: (id: string, body: Record<string, unknown>) =>
    request<{ request: FinanceRequest }>(`${ROOT}/requests/${encodeURIComponent(id)}/edit`, { method: 'POST', body }),
  activities: () => request<{ activities: FinanceActivity[] }>(`${ROOT}/activities`),
};

export { operationKey } from '../api';

export const batchLabel = (batch: FinanceBatch): string =>
  batch.status === 'approved' ? '终审通过' : batch.status === 'returned' ? '已退回' : '待终审草稿';