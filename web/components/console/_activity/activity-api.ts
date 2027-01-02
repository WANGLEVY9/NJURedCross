/**
 * Activity-domain reads (first wave: the calendar and the service-record chain).
 *
 * Every call goes through `lib/api` (client trace, CSRF, ApiError), which reports
 * exactly one `api` timing record per call with the real status and outcome
 * classification. Nothing here wraps it in another `timeBrowserPhase(..., 'api')`:
 * that would double the record and, because the wrapper labels any throw as
 * `network`, would hide 4xx/5xx and turn the 503 below into a false success.
 *
 * Payload shapes are transcribed from the server projections:
 *   /api/volunteer/workflow/calendar  → server.js workflow calendar read
 *   /api/volunteer/overview           → server.js:3169 getVolunteerOverview
 *   /api/volunteer/hours-preview      → lib/events/volunteer-workflow.js:68
 */
import { ApiError, getSessionState, request } from '@/lib/api';
import type { CalendarEvent } from '@njuredcross/shared/activity-calendar';
import type { WorkspaceDraft } from '@njuredcross/shared/activity-workspace';
import type { CatalogEvent, DraftRecord } from './workspace-model';

export const CALENDAR_ROUTE = '/console/calendar';
export const VOLUNTEERS_ROUTE = '/console/volunteers';
/** Both routes are the same native handler (main.js:195/197 → activity-management-entry.js). */
export const EVENTS_ROUTE = '/console/events';
export const WORKFLOW_ROUTE = '/console/workflow';

/** `fresh=true` bypasses the server-side projection cache (native load()). */
export const CALENDAR_ENDPOINT = '/api/volunteer/workflow/calendar?fresh=true';
export const VOLUNTEER_OVERVIEW_ENDPOINT = '/api/volunteer/overview';
export const HOURS_PREVIEW_ENDPOINT = '/api/volunteer/hours-preview';

export interface CalendarPayload {
  events?: CalendarEvent[];
}

export function readActivityCalendar(): Promise<CalendarPayload> {
  return request<CalendarPayload>(CALENDAR_ENDPOINT);
}

/** One aggregated activity in the registration → check-in → hours chain. */
export interface VolunteerEventGroup {
  category: string;
  name: string;
  date: string;
  registrations: number;
  confirmed: number;
  checkedIn: number;
  entered: number;
  pendingHours: number;
  issues: number;
}

export interface VolunteerHoursRow {
  id: string;
  activity: string;
  date: string | null;
  slot: string;
  position: string;
  name: string;
  /** `'待核定'` when the source row carries no usable number. */
  hours: string;
  status: string;
  entryStatus: string;
  statusSource: string;
  problems: string[];
}

export interface VolunteerApprovalItem {
  activity: string;
  type: string;
  date: string | null;
  owner: string;
  status: string;
  progress: string;
}

export interface VolunteerCheckinItem {
  activity: string;
  name: string;
  time: string | null;
  verified: boolean;
}

export interface VolunteerOverviewPayload {
  ok: true;
  source: { baseUuid: string; readOnly: boolean; tables: string[]; reads: Record<string, unknown> };
  stats: {
    memberProfiles: number;
    registrations: number;
    checkins: number;
    approvals: number;
    eventCount: number;
    hoursQueue: number;
  };
  workflow: {
    states: Record<string, number>;
    orphanCheckins: number;
    complete: boolean;
    evidence: string;
    queueShown: number;
    verifiedCheckins: number;
  };
  events: VolunteerEventGroup[];
  approvalQueue: VolunteerApprovalItem[];
  recentCheckins: VolunteerCheckinItem[];
  hoursQueue: VolunteerHoursRow[];
}

/** The second SeaTable base is optional; 503 + this code is a state, not a failure. */
export interface VolunteerUnconfigured {
  unconfigured: true;
}

export type VolunteerOverviewResult = VolunteerOverviewPayload | VolunteerUnconfigured;

export function isVolunteerUnconfigured(value: VolunteerOverviewResult): value is VolunteerUnconfigured {
  return (value as VolunteerUnconfigured).unconfigured === true;
}

export async function readVolunteerOverview(): Promise<VolunteerOverviewResult> {
  try {
    return await request<VolunteerOverviewPayload>(VOLUNTEER_OVERVIEW_ENDPOINT);
  } catch (error) {
    // `code` lives on ApiError only — ErrorLike does not carry it (SPEC §12).
    if (error instanceof ApiError && error.status === 503 && error.code === 'volunteer_not_configured') {
      return { unconfigured: true };
    }
    throw error;
  }
}

export interface HoursPreviewItem {
  registrationId: string;
  ready: boolean;
  state?: string;
  reason: string;
  studentId?: string;
  name?: string;
  activity?: string;
  date?: string;
  slot?: string;
  position?: string;
  hours?: number | null;
}

export interface HoursPreviewPayload {
  ok: true;
  mode: 'preview';
  writes: false;
  source: string;
  ready: boolean;
  selected: number;
  items: HoursPreviewItem[];
  requiresManualReview: boolean;
  incrementsProfileTotals: boolean;
}

/** Read-only: the server re-reads source rows and never increments profile totals. */
export function readHoursPreview(registrationIds: string[]): Promise<HoursPreviewPayload> {
  return request<HoursPreviewPayload>(HOURS_PREVIEW_ENDPOINT, { method: 'POST', body: { registrationIds } });
}

/* ==========================================================================
   Activity workspace first screen — CONSOLE_ACTIVITY_SPEC §3.1 (D1–D4).
   Slice A owns this file; B/C/D/E put their own endpoints in draft-api.ts /
   roster-api.ts / legacy-api.ts / registry-api.ts (§6.4).
   ========================================================================== */

export const WORKFLOW_PREFIX = '/api/volunteer/workflow';
export const ACTIVITY_CATALOG_ENDPOINT = `${WORKFLOW_PREFIX}/catalog`;
export const WORKSPACE_DRAFTS_ENDPOINT = `${WORKFLOW_PREFIX}/workspace-drafts`;
export const DRAFT_CAPABILITIES_ENDPOINT = `${WORKSPACE_DRAFTS_ENDPOINT}/capabilities`;
export const MANAGEMENT_TOOLS_ENDPOINT = `${WORKFLOW_PREFIX}/management-tools`;

/** `{base}` in §3 — every per-activity endpoint hangs off this prefix. */
export function activityEventBase(id: string): string {
  return `${WORKFLOW_PREFIX}/events/${encodeURIComponent(id)}`;
}

/**
 * Native `request(path, { fresh })` bypasses the *client* read cache
 * (core/api.js:214-218). `lib/api.ts` keeps no read cache, so every call already
 * goes to the server and the flag is a no-op here. It is accepted for signature
 * parity only: no `?fresh=` query parameter is invented, because the workflow
 * catalog/draft projections do not define one.
 */
export interface WorkspaceReadOptions {
  fresh?: boolean;
}

export interface CatalogPayload {
  ok?: true;
  lazyDetails?: boolean;
  /**
   * Absent on the synthetic backend (§3.6): the preview ctx has no
   * getEventAuthority, so workflow-api.js skips the whole authority block.
   * Consumers must test `!== false`, never `=== true`.
   */
  canManageActivities?: boolean;
  events?: CatalogEvent[];
}

/** `creationScopes` element (§3.1): region + category double match. */
export interface CreationScope {
  region: string;
  category: string;
}

/**
 * The server `Draft` (§3.2). `DraftRecord` in the frozen workspace-model carries
 * only what a directory row needs; version/ownerId/access are required by the
 * draft branch's optimistic concurrency and are added here, not redeclared there.
 */
export interface WorkspaceDraftRecord extends DraftRecord {
  version: number;
  ownerId?: string;
  access?: { canEdit?: boolean; canReconcile?: boolean; canRestore?: boolean };
  content: WorkspaceDraft;
}

export interface DraftListPayload {
  ok?: true;
  drafts?: WorkspaceDraftRecord[];
  capabilities?: { canSubmit?: boolean };
}

export interface DraftCapabilities {
  enabled?: boolean;
  canCreate?: boolean;
  creationScopes?: CreationScope[];
  /** False both when the roster is unconfigured and when its read threw (§3.1). */
  rosterAvailable?: boolean;
  canSubmit?: boolean;
}

export interface DraftCapabilitiesPayload {
  ok?: true;
  capabilities?: DraftCapabilities;
}

export interface ManagementToolsPayload {
  ok?: true;
  capabilities?: {
    enableRegistry?: boolean;
    bloodSchedule?: boolean;
    /** Only present when the authority has statisticsRegions (§3.6). */
    activityStatistics?: boolean;
  };
}

/** D1 — the directory projection. Occupancy is deliberately not part of it. */
const navigationReads = new Map<string, { at: number; promise: Promise<unknown> }>();

/** 跨页往返的短窗口复用：写后 runLoad({fresh:true}) 仍直读权威源；按账号隔离。 */
function cachedNavigationRead<T>(key: string, ttlMs: number, load: () => Promise<T>, fresh = false): Promise<T> {
  const actor = getSessionState().user?.username || 'anonymous';
  const cacheKey = `${actor}|${key}`;
  const hit = navigationReads.get(cacheKey);
  if (!fresh && hit && Date.now() - hit.at < ttlMs) return hit.promise as Promise<T>;
  const promise = load().catch((error) => {
    // A superseded read must never evict the post-write refresh.
    if (navigationReads.get(cacheKey)?.promise === promise) navigationReads.delete(cacheKey);
    throw error;
  });
  navigationReads.set(cacheKey, { at: Date.now(), promise });
  return promise as Promise<T>;
}

export function readActivityCatalog(_options: WorkspaceReadOptions = {}): Promise<CatalogPayload> {
  return cachedNavigationRead('catalog', 8_000, () => request<CatalogPayload>(ACTIVITY_CATALOG_ENDPOINT), _options.fresh === true);
}

/** D2 — drafts plus the `canSubmit` half of the capability merge. */
export function readWorkspaceDrafts(_options: WorkspaceReadOptions = {}): Promise<DraftListPayload> {
  return cachedNavigationRead('workspace-drafts', 8_000, () => request<DraftListPayload>(WORKSPACE_DRAFTS_ENDPOINT), _options.fresh === true);
}

/** D3 — 503 `{code:'workspace_not_enabled'}` when the draft service is closed. */
export function readDraftCapabilities(_options: WorkspaceReadOptions = {}): Promise<DraftCapabilitiesPayload> {
  return request<DraftCapabilitiesPayload>(DRAFT_CAPABILITIES_ENDPOINT);
}

/** D4 — gates the 分类统计 entry; failures stay silent (native `.catch(() => {})`). */
export function readManagementTools(): Promise<ManagementToolsPayload> {
  return request<ManagementToolsPayload>(MANAGEMENT_TOOLS_ENDPOINT);
}