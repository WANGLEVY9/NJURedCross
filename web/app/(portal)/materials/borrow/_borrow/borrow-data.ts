/**
 * Data boundary for 物资借用 — the six calls native materials-borrow.js makes
 * through core/api.js publicApi (:694, :705-706).
 *
 * `request()` in lib/api.ts already reports exactly one `api` telemetry phase in
 * its `finally`, mints X-Client-Trace-ID and retries a 403 csrf_failed once, so
 * nothing here wraps a fetch in timeBrowserPhase (NOTES §5).
 *
 * Response shapes are taken from the server, not inferred from the native UI:
 *  - catalog          lib/materials/public-portal.js:62-66 (a bare array)
 *  - eligibility      lib/materials/public-portal.js:37-54 + membership-policy.js
 *  - requests POST    lib/materials/public-portal.js:155-160, wrapped by
 *                     lib/materials/public-api.js:48 as { ok:true, ...result }
 * `statusLabel` only exists on the unwired local preview fixture
 * (lib/materials/local-portal.js:72); production omits it, which is why native
 * reads `statusLabel || status`.
 */
import { request } from '@/lib/api';

export interface CatalogItem {
  id: string;
  assetCode: string;
  name: string;
  unit: string;
  remaining: number;
  location: string;
  approvalMode: 'automatic' | 'manual';
}

export interface BorrowEligibility {
  eligible: boolean;
  status: string;
  department?: string;
  message?: string;
  source?: string;
}

export interface BorrowRequest {
  code: string;
  status: string;
  statusLabel?: string;
  approvalMode?: 'automatic' | 'manual';
  items: string;
  plannedBorrowDate: string;
  plannedReturnDate: string;
}

export interface BorrowResult {
  ok?: boolean;
  message?: string;
  request: BorrowRequest;
  replayed?: boolean;
}

export interface BorrowSubmission {
  name: string;
  studentId: string;
  email: string;
  items: string;
  materialId: string;
  assetCode: string;
  idempotencyKey: string;
  quantity: number;
  purpose: string;
  plannedBorrowDate: string;
  plannedReturnDate: string;
  consent: true;
}

export const EMPTY_CATALOG: CatalogItem[] = [];

export function loadCatalog(): Promise<CatalogItem[]> {
  return request<CatalogItem[]>('/api/public/materials/catalog');
}

export function loadEligibility(): Promise<BorrowEligibility> {
  return request<BorrowEligibility>('/api/public/materials/borrow-eligibility');
}

export function submitBorrow(body: BorrowSubmission): Promise<BorrowResult> {
  return request<BorrowResult>('/api/public/materials/requests', { method: 'POST', body });
}