/**
 * Data boundary for 物资归还 — the three calls native materials-return.js makes
 * through core/api.js publicApi (:707-709).
 *
 * `request()` already reports the single `api` telemetry phase and handles CSRF,
 * so nothing here wraps a fetch (NOTES §5). The POST is multipart: `form` carries
 * applicationId / quantity / note / idempotencyKey and the optional `photo` file,
 * exactly as native :103-105 builds it.
 *
 * Shapes come from the server:
 *  - loans   lib/materials/production-workflow.js:26-41
 *  - mine    lib/materials/production-workflow.js:42-46 (publicRecord strips
 *            owner/fingerprint/photo/kind/creation/actor/processingActor)
 *  - POST    lib/materials/production-workflow.js:70-74, served as 201 (200 on a
 *            duplicate) by lib/materials/public-api.js:22
 *
 * `registrationReady === false` on EITHER payload short-circuits the whole page
 * (native :79-81), so both reads stay in one atomic load and one error branch.
 */
import { request } from '@/lib/api';

export interface MaterialLoan {
  id: string;
  code: string;
  assetCode: string;
  name: string;
  unit: string;
  status: string;
  verified: boolean;
  outstanding: number;
  /** Present in the payload but never rendered by the native page. */
  plannedReturnDate: string | null;
  pendingReturn: boolean;
}

export interface ReturnRecord {
  id: string;
  code: string;
  applicationId: string;
  applicationCode: string;
  assetCode: string;
  name: string;
  unit: string;
  quantity: number;
  note: string;
  status: string;
  revision: number;
  createdAt: string;
  photoUrl: string | null;
  reviewNote?: string;
  syncPending?: boolean;
  flowId?: string | null;
  reviewedAt?: string;
}

export interface LoansPayload {
  ok?: boolean;
  loans?: MaterialLoan[];
  registrationReady?: boolean;
}

export interface ReturnsPayload {
  ok?: boolean;
  records?: ReturnRecord[];
  registrationReady?: boolean;
}

export interface ReturnSubmitResult {
  ok?: boolean;
  duplicate?: boolean;
  record: ReturnRecord;
}

export interface ReturnModel {
  ready: boolean;
  loans: MaterialLoan[];
  records: ReturnRecord[];
}

export const EMPTY_RETURN_MODEL: ReturnModel = { ready: true, loans: [], records: [] };

export async function loadReturnModel(): Promise<ReturnModel> {
  const [eligible, history] = await Promise.all([
    request<LoansPayload>('/api/public/materials/loans'),
    request<ReturnsPayload>('/api/public/materials/returns'),
  ]);
  if (eligible.registrationReady === false || history.registrationReady === false) {
    return { ready: false, loans: [], records: [] };
  }
  return { ready: true, loans: eligible.loans ?? [], records: history.records ?? [] };
}

export function submitReturn(form: FormData): Promise<ReturnSubmitResult> {
  return request<ReturnSubmitResult>('/api/public/materials/returns', { method: 'POST', form });
}