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
 * GETs carry native's read budget inside `lib/api.request` itself — 12s outer,
 * 6s inactivity, one retry on a transient failure — so no read here needs a
 * deadline of its own.
 */
import { auditLogQuery, type AuditFilters, type AuditPage } from '@njuredcross/shared/audit-pagination';
import { request } from '@/lib/api';
import { readNotifications, type TodoPayload } from '../todos';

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
  return request<ActivityOverviewPayload>('/api/volunteer/workflow/overview-activity');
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
  return request<MaterialsOverviewPayload>('/api/materials/overview');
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

export interface AuditLogsPayload extends AuditPage {
  entries?: AuditEntry[];
  boards?: AuditBoard[];
}

/** overview.js:206 uses 8 entries, settings.js:52 uses 120. */
export function readRecentAudit(limit: number): Promise<AuditRecentPayload> {
  return request<AuditRecentPayload>(`/api/audit/recent?limit=${encodeURIComponent(limit)}`);
}

export function readAuditLogs(filters: AuditFilters): Promise<AuditLogsPayload> {
  return request<AuditLogsPayload>(`/api/audit/logs?${auditLogQuery(filters)}`);
}

/* ---- System status (settings.js:38-45) ---------------------------------- */

export interface HealthPayload {
  server?: string;
  tables?: unknown[];
  tableCount?: number;
}

export function readHealth(): Promise<HealthPayload> {
  return request<HealthPayload>('/api/health');
}

/* ---- Privileged activity tools (admin.js:133-140) ----------------------- */

export interface ManagementToolsPayload {
  capabilities?: {
    enableRegistry?: boolean;
    bloodSchedule?: boolean;
  };
}

export function readManagementTools(): Promise<ManagementToolsPayload> {
  return request<ManagementToolsPayload>('/api/volunteer/workflow/management-tools');
}