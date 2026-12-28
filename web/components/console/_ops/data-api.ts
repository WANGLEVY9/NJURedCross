'use client';

/**
 * SeaTable data centre — the endpoints native `console/pages/data.js` uses:
 * `consoleApi.health()` (core/api.js:485) for the table dictionary and
 * `consoleApi.data.*` (core/api.js:637-642) for the row preview and the raw
 * writes. Paths, verbs and query parameters are copied verbatim; the browser
 * never holds a data token.
 *
 * Every call goes through `lib/api.request`, which already reports exactly one
 * `api` timing record in its finally block — nothing here wraps it in another
 * `timeBrowserPhase(..., 'api')`.
 *
 * Reads carry native's read budget inside `lib/api.request` itself; writes do
 * not, exactly like native, where only GETs are deadline-bound.
 */
import { request } from '@/lib/api';

/* ---- Table dictionary (server.js:7347-7405) ------------------------------ */

export interface DataColumn {
  key: string;
  name: string;
  type: string;
}

export interface DataView {
  _id?: string;
  name: string;
}

/** `genericDataAccess` (server.js:2933) — `write:false` carries a reason. */
export interface DataAccess {
  read?: boolean;
  write?: boolean;
  mode?: string;
  reason?: string;
}

export interface DataSchemaTable {
  _id: string;
  name: string;
  columns: DataColumn[];
  views: DataView[];
  dataAccess?: DataAccess;
}

export interface DataHealthPayload {
  ok?: boolean;
  server?: string;
  configuredTable?: string | null;
  tableCount?: number;
  metadataVisible?: boolean;
  tables?: DataSchemaTable[];
  volunteerSourceConfigured?: boolean;
}

/** data.js:49 — the whole dictionary comes from the health projection. */
export function readDataHealth(): Promise<DataHealthPayload> {
  return request<DataHealthPayload>('/api/health');
}

/* ---- Row preview and raw writes (core/api.js:637-642) -------------------- */

export type DataRow = Record<string, unknown> & { _id: string };

export interface DataRowsPayload {
  ok?: boolean;
  table?: string;
  rows?: DataRow[];
  readMeta?: Record<string, unknown>;
  previewOnly?: boolean;
}

/** The drawer only ever submits trimmed strings keyed by column *name*. */
export type DataRowInput = Record<string, string>;

/** data.js:199 — the server caps the preview at 100 rows (`previewOnly`). */
export function readTableRows(table: string): Promise<DataRowsPayload> {
  return request<DataRowsPayload>(`/api/rows?table=${encodeURIComponent(table)}`);
}

export function appendTableRow(table: string, row: DataRowInput): Promise<unknown> {
  return request('/api/rows', { method: 'POST', body: { table, row } });
}

export function updateTableRow(table: string, rowId: string, row: DataRowInput): Promise<unknown> {
  return request(`/api/rows/${encodeURIComponent(rowId)}`, { method: 'PUT', body: { table, row } });
}

export function deleteTableRow(table: string, rowId: string): Promise<unknown> {
  return request(`/api/rows/${encodeURIComponent(rowId)}?table=${encodeURIComponent(table)}`, { method: 'DELETE' });
}