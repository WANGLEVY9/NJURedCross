'use client';

/**
 * Operations-domain reads — the endpoints native `consoleApi` exposes for
 * overview.js, admin.js, settings.js and audit.js (core/api.js:485-545).
 *
 * Every read goes through `lib/api.request` (trace id, CSRF, error boundary),
 * which reports the single `api` timing record per call — nothing here wraps it
 * in another `timeBrowserPhase(..., 'api')`. `fresh` is a *client* cache
 * flag in native (core/api.js:214-218); only the notification projection turns it
 * into `?fresh=1`, so no other path here invents a query parameter.
 *
 * The 12s read deadline mirrors native `timedRead` (core/api.js:179-201): a
 * stalled read is reported as `timeout` by telemetry and surfaced with native's
 * 408 read-timeout vocabulary instead of a generic offline failure.
 */
import { ApiError, request } from '@/lib/api';
import { readNotifications, type TodoPayload } from '../todos';

const READ_DEADLINE_MS = 12_000;

/**
 * Native `timedRead` (core/api.js:179-201) turns its 12s budget into
 * `ApiError('数据加载超时，请重试。', { status: 408, code: 'read_timeout' })`.
 * `AbortSignal.timeout` rejects with a TimeoutError DOMException, which the
 * shared boundary would otherwise report as an offline failure, so the deadline
 * is mapped to the same vocabulary here. Telemetry still records `timeout`
 * because lib/api inspects the signal reason before this catch runs.
 */
async function read<T>(path: string): Promise<T> {
  const signal = AbortSignal.timeout(READ_DEADLINE_MS);
  try {
    return await request<T>(path, { signal });
  } catch (error) {
    if (signal.aborted && (signal.reason as Error | undefined)?.name === 'TimeoutError') {
      throw new ApiError('数据加载超时，请重试。', { status: 408, path, code: 'read_timeout' });
    }
    throw error;
  }
}

/** overview.js:33-37 — the shared notification projection, never a bare request. */
export function readOverviewTodos({ fresh }: { fresh: boolean }): Promise<TodoPayload> {
  return readNotifications({ fresh });
}

/* ---- Activity health (overview.js:122-163) ------------------------------ */

export interface ActivityOverviewResult {
  events?: number;
  open?: number;
  running?: number;
  pendingApproval?: number;
  registrations?: number;
  recentRegistrations?: number;
  confirmed?: number;
  checkins?: number;
  pendingRoster?: number;
  pendingHours?: number;
}

/** The server nests the projection under `result`; older payloads are flat. */
export type ActivityOverviewPayload = ActivityOverviewResult & { result?: ActivityOverviewResult };

export function readActivityOverview(): Promise<ActivityOverviewPayload> {
  return read<ActivityOverviewPayload>('/api/volunteer/workflow/overview-activity');
}

/* ---- Inventory (overview.js:166-199) ------------------------------------ */

export interface MaterialsOverviewStats {
  categoryCount?: number;
  totalCurrentQuantity?: number;
  overdueCount?: number;
  lowStockCount?: number;
}

export interface MaterialsOverdueItem {
  purpose?: string;
  overdueDays?: number;
}

export interface MaterialsLowStockItem {
  name?: string;
  code?: string;
  currentQuantity?: number;
  initialQuantity?: number;
}

export interface MaterialsOverviewPayload {
  stats?: MaterialsOverviewStats;
  overdue?: MaterialsOverdueItem[];
  lowStock?: MaterialsLowStockItem[];
}

export function readMaterialsOverview(): Promise<MaterialsOverviewPayload> {
  return read<MaterialsOverviewPayload>('/api/materials/overview');
}

/* ---- Audit -------------------------------------------------------------- */

export interface AuditEntry {
  id?: string;
  at?: string;
  actor: string;
  actorName?: string;
  actorEmail?: string;
  actorAccount?: string;
  role?: string;
  board?: string;
  action: string;
  target?: string;
  result?: string;
  ip?: string;
  metadata?: Record<string, unknown>;
}

export interface AuditRecentPayload {
  entries: AuditEntry[];
}

export interface AuditBoard {
  key: string;
  label: string;
}

export interface AuditLogsPayload {
  entries?: AuditEntry[];
  boards?: AuditBoard[];
  scanned?: number;
  hasMore?: boolean;
}

/** overview.js:206 uses 8 entries, settings.js:52 uses 120. */
export function readRecentAudit(limit: number): Promise<AuditRecentPayload> {
  return read<AuditRecentPayload>(`/api/audit/recent?limit=${encodeURIComponent(limit)}`);
}

export interface AuditLogQuery {
  limit: number;
  after?: string;
  before?: string;
  actor?: string;
  board?: string;
  result?: string;
}

/** audit.js:103-111 — the server pages backwards by timestamp, never a full read. */
export function readAuditLogs(query: AuditLogQuery): Promise<AuditLogsPayload> {
  const params = new URLSearchParams({ limit: String(query.limit) });
  if (query.after) params.set('after', query.after);
  if (query.before) params.set('before', query.before);
  if (query.actor?.trim()) params.set('actor', query.actor.trim());
  if (query.board) params.set('board', query.board);
  if (query.result) params.set('result', query.result);
  return read<AuditLogsPayload>(`/api/audit/logs?${params.toString()}`);
}

/* ---- System status (settings.js:38-45) ---------------------------------- */

export interface HealthPayload {
  server?: string;
  tables?: unknown[];
  tableCount?: number;
}

export function readHealth(): Promise<HealthPayload> {
  return read<HealthPayload>('/api/health');
}

/* ---- Privileged activity tools (admin.js:133-140) ----------------------- */

export interface ManagementToolsPayload {
  capabilities?: {
    enableRegistry?: boolean;
    bloodSchedule?: boolean;
  };
}

export function readManagementTools(): Promise<ManagementToolsPayload> {
  return read<ManagementToolsPayload>('/api/volunteer/workflow/management-tools');
}