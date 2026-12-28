/**
 * Slice B endpoint module — drafts, change requests, role settings, source intake
 * and the removal/restoration reads that the §5.3 idempotent confirms need.
 *
 * CONSOLE_ACTIVITY_SPEC §3.2 (W1–W11), §3.3 (E2–E10, E15–E18, E30–E36), §3.1 (D5–D9).
 * Exclusive to slice B (§6.4): A's `activity-api.ts`, C's `roster-api.ts`,
 * D's `legacy-api.ts` and E's `registry-api.ts` are never touched from here.
 *
 * Every call goes through `lib/api`, which already reports exactly one `api`
 * timing record with the real status/outcome. Nothing here wraps it in
 * `timeBrowserPhase(..., 'api')` — that would double the record and mislabel
 * 4xx/5xx as `network`.
 *
 * Body key sets are the server's closed whitelists (`workspace-draft-api.js:4`
 * `exact()`): one extra key is a 400. `reconcile` must be exactly `{}`.
 */
import { request } from '@/lib/api';
import type { WorkspaceDraft } from '@njuredcross/shared/activity-workspace';
import type { CatalogEvent } from './workspace-model';

export const WORKFLOW_ROOT = '/api/volunteer/workflow';
export const DRAFT_ROOT = `${WORKFLOW_ROOT}/workspace-drafts`;

/** `{id}` is always encodeURIComponent'd (SPEC §3 convention). */
export function eventBase(id: string): string {
  return `${WORKFLOW_ROOT}/events/${encodeURIComponent(id)}`;
}

/**
 * `报名页配置` is a JSON *string* on the wire; a parse failure is `{}`, never a
 * throw (activity-workspace-page.js:31). Accepts an already-parsed object too,
 * because the information projection hands back objects in some paths.
 */
export function activityConfig(event: unknown): Record<string, unknown> {
  const raw = (event as CatalogEvent | null | undefined)?.['报名页配置'];
  if (!raw) return {};
  if (typeof raw === 'object') return raw as Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/* --------------------------------------------------------------------------
   Draft lifecycle — W1…W11
   -------------------------------------------------------------------------- */

export interface DraftAccess {
  canEdit?: boolean;
  canReconcile?: boolean;
  canRestore?: boolean;
}

/** Server `Draft` (SPEC §3.2): the frozen `DraftRecord` plus version/owner/access. */
export interface DraftPayload {
  id: string;
  version: number;
  ownerId?: string;
  stage: string;
  activityId?: string;
  submissionStatus?: string;
  content: WorkspaceDraft;
  access?: DraftAccess;
}

export interface DraftListPayload {
  ok: true;
  drafts: DraftPayload[];
  capabilities?: { canSubmit?: boolean };
}

/**
 * D2 — `GET {root}/capabilities` (`workspace-draft-api.js:17-23`). Distinct from
 * the list payload's `capabilities`: this one carries `creationScopes`, which
 * disables the region options a account may not create in (native :564, :626).
 */
export interface DraftCapabilitiesPayload {
  ok: true;
  capabilities?: DraftCapabilities;
}

export function readDraftCapabilities(): Promise<DraftCapabilities> {
  return request<DraftCapabilitiesPayload>(`${DRAFT_ROOT}/capabilities?fresh=true`).then((payload) => payload.capabilities ?? {});
}

export interface CreationScope {
  region: string;
  category: string;
}

export interface DraftCapabilities {
  enabled?: boolean;
  canCreate?: boolean;
  creationScopes?: CreationScope[];
  rosterAvailable?: boolean;
  canSubmit?: boolean;
}

export interface ResponsibleOption {
  id: string;
  name: string;
  [key: string]: unknown;
}

export interface DraftPreview {
  content: WorkspaceDraft;
  errors: string[];
  digest: string;
}

export function createDraft(body: { requestId: string; content: WorkspaceDraft }): Promise<DraftPayload> {
  return request<{ result: DraftPayload }>(DRAFT_ROOT, { method: 'POST', body }).then((payload) => payload.result);
}

export function readDraft(id: string): Promise<DraftPayload> {
  return request<{ result: DraftPayload }>(`${DRAFT_ROOT}/${encodeURIComponent(id)}`).then((payload) => payload.result);
}

export function saveDraft(id: string, body: { expectedVersion: number; content: WorkspaceDraft }): Promise<DraftPayload> {
  return request<{ result: DraftPayload }>(`${DRAFT_ROOT}/${encodeURIComponent(id)}`, { method: 'PATCH', body }).then((payload) => payload.result);
}

export function previewDraft(id: string, expectedVersion: number): Promise<DraftPreview> {
  return request<{ result: DraftPreview }>(`${DRAFT_ROOT}/${encodeURIComponent(id)}/preview`, {
    method: 'POST',
    body: { expectedVersion },
  }).then((payload) => payload.result);
}

export function confirmDraftPreview(id: string, body: { expectedVersion: number; digest: string }): Promise<unknown> {
  return request(`${DRAFT_ROOT}/${encodeURIComponent(id)}/confirm-preview`, { method: 'POST', body });
}

export function submitDraft(id: string, body: { expectedVersion: number; digest: string }): Promise<unknown> {
  return request(`${DRAFT_ROOT}/${encodeURIComponent(id)}/submit`, { method: 'POST', body });
}

/** W7 — the body must be *exactly* `{}` (`exact(body, [])`). */
export function reconcileDraft(id: string): Promise<unknown> {
  return request(`${DRAFT_ROOT}/${encodeURIComponent(id)}/reconcile`, { method: 'POST', body: {} });
}

export function restoreDraft(id: string, expectedVersion: number): Promise<{ restored?: boolean }> {
  return request<{ result: { restored?: boolean } }>(`${DRAFT_ROOT}/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
    body: { expectedVersion },
  }).then((payload) => payload.result);
}

export function copyDraft(id: string, body: { requestId: string; expectedVersion: number | string }): Promise<DraftPayload> {
  return request<{ result: DraftPayload }>(`${DRAFT_ROOT}/${encodeURIComponent(id)}/copy`, { method: 'POST', body }).then((payload) => payload.result);
}

export function copyDraftFromEvent(id: string, body: { requestId: string; expectedVersion: number | string }): Promise<DraftPayload> {
  return request<{ result: DraftPayload }>(`${DRAFT_ROOT}/from-event/${encodeURIComponent(id)}/copy`, { method: 'POST', body }).then(
    (payload) => payload.result,
  );
}

/** W11 — `exact()` rejects a missing/undefined `expectedVersion`, so it is required. */
export function removeDraft(id: string, body: { requestId: string; expectedVersion: number }): Promise<unknown> {
  return request(`${DRAFT_ROOT}/${encodeURIComponent(id)}/remove`, { method: 'POST', body });
}

/* --------------------------------------------------------------------------
   Roster-backed pickers — D5…D7 (503 when the roster is not wired up)
   -------------------------------------------------------------------------- */

/** `fresh:true` is a query flag in web (lib/api has no `fresh` option). */
function pickerQuery(params: Record<string, string>): string {
  return `${new URLSearchParams(params).toString()}&fresh=true`;
}

export function loadResponsibleOptions(params: { region: string; category: string }): Promise<ResponsibleOption[]> {
  return request<{ options: ResponsibleOption[] }>(`${DRAFT_ROOT}/responsible-options?${pickerQuery(params)}`).then((payload) => payload.options ?? []);
}

export function loadResponsibleProfile(params: { region: string; category: string; accountId: string }): Promise<Record<string, unknown>> {
  return request<{ profile: Record<string, unknown> }>(`${DRAFT_ROOT}/responsible-profile?${pickerQuery(params)}`).then((payload) => payload.profile);
}

/**
 * D7 — one scoped request supplies the collaboration choices *and* the verified
 * approval defaults (`workspace-responsible.js:27-36`). It is an object, not a
 * flat list: `self` is always the acting account.
 */
export interface ProjectPeopleOptions {
  self: ResponsibleOption;
  collaborators: ResponsibleOption[];
  reviewers: ResponsibleOption[];
  defaultReviewerIds: string[];
  unavailableDefaults: string[];
}

export function loadProjectPeopleOptions(params: { region: string; category: string }): Promise<ProjectPeopleOptions> {
  return request<{ options: ProjectPeopleOptions }>(`${DRAFT_ROOT}/project-people-options?${pickerQuery(params)}`).then((payload) => payload.options);
}

/* --------------------------------------------------------------------------
   Event detail / information / workspace content — E1…E10
   -------------------------------------------------------------------------- */

export interface InformationPayload {
  ok: true;
  events?: CatalogEvent[];
}

/** E2 — the read-only projection used by branch 0c. */
export function readActivityInformation(id: string): Promise<InformationPayload> {
  return request<InformationPayload>(`${eventBase(id)}/information`);
}

export interface ActivityDetailPayload {
  ok: true;
  events: CatalogEvent[];
  registrations?: Record<string, unknown>[];
  displayNames?: Record<string, string>;
  [key: string]: unknown;
}

export function readActivityDetail(id: string): Promise<ActivityDetailPayload> {
  return request<ActivityDetailPayload>(`${eventBase(id)}/detail`);
}

/**
 * E4 — `workspace-workflow-bridge.js:42-48` also returns the resolved people
 * names when the draft is project-bound, plus the approval hash used as the
 * optimistic-lock `token`. The approval editor reuses them verbatim.
 */
export interface WorkspaceContent {
  id: string;
  content: WorkspaceDraft;
  version: number;
  token: string;
  canEdit?: boolean;
  ownerId?: string;
  responsibleName?: string;
  projectOwnerName?: string;
  collaboratorNames?: string[];
  reviewerNames?: string[];
  pendingEdit?: unknown;
  lastEdit?: unknown;
}

export function readWorkspaceContent(id: string): Promise<WorkspaceContent> {
  return request<{ result: WorkspaceContent }>(`${eventBase(id)}/workspace-content`).then((payload) => payload.result);
}

export function saveWorkspaceContent(id: string, body: { expectedVersion: number; content: WorkspaceDraft; token: string }): Promise<unknown> {
  return request(`${eventBase(id)}/workspace-content`, { method: 'PATCH', body });
}

/** E5–E10 share one `mutate(action, body)` shape in native. */
export type ApprovalAction = 'workspace-preview' | 'workspace-resubmit' | 'approve' | 'return-approval' | 'publish' | 'schedule';

export function mutateApproval(id: string, action: ApprovalAction, body: Record<string, unknown>): Promise<unknown> {
  return request(`${eventBase(id)}/${action}`, { method: 'POST', body });
}

/* --------------------------------------------------------------------------
   Removal / restoration — E15…E18 (the §5.3 pending payloads)
   -------------------------------------------------------------------------- */

export interface PurgeCounts {
  registrations: number;
  checkins: number;
  ledger: number;
}

export interface RemovalState {
  token: string;
  action?: 'recycle' | 'end' | 'delete' | string;
  canRemove: boolean;
  canRecycle?: boolean;
  reason?: string;
  sourceManaged?: boolean;
  purgeCounts?: PurgeCounts | null;
}

export interface RestorationState {
  token: string;
  canRestore: boolean;
  phase?: string;
  reason?: string;
}

export type RemovalMode = 'delete' | 'end' | 'recycle';

export function readRemovalState(id: string): Promise<RemovalState> {
  return request<{ result: RemovalState }>(`${eventBase(id)}/workspace-removal?fresh=true`).then((payload) => payload.result);
}

export function readRestorationState(id: string): Promise<RestorationState> {
  return request<{ result: RestorationState }>(`${eventBase(id)}/workspace-restoration?fresh=true`).then((payload) => payload.result);
}

export function applyRemoval(id: string, body: { token: string; mode: RemovalMode; requestId: string; reason: string }): Promise<unknown> {
  return request(`${eventBase(id)}/workspace-removal`, { method: 'POST', body });
}

export function applyRestoration(id: string, body: { token: string; requestId: string }): Promise<unknown> {
  return request(`${eventBase(id)}/workspace-restoration`, { method: 'POST', body });
}

/** `running-reopen` is a PATCH, not a POST (E24/R6). */
export function reopenRunningReview(id: string, reason: string): Promise<unknown> {
  return request(`${eventBase(id)}/running-reopen`, { method: 'PATCH', body: { reason } });
}

/* --------------------------------------------------------------------------
   Change requests — E33…E36 (503 when the service is not enabled)
   -------------------------------------------------------------------------- */

export interface ChangeComparison {
  field: string;
  before: unknown;
  after: unknown;
}

export interface ChangeProposal {
  id: string;
  actor?: string;
  changes: ChangeComparison[];
  patch?: Record<string, string>;
  [key: string]: unknown;
}

export interface ChangeEntry {
  status: 'pending' | 'applying' | 'approved' | 'returned' | string;
  version: number;
  proposal: ChangeProposal;
  reason?: string;
  decision?: 'approve' | 'return';
  canReview?: boolean;
  reviewer?: string;
  updatedAt?: string;
}

export interface ChangeRequestPayload {
  ok: true;
  result?: ChangeEntry;
  event?: CatalogEvent;
  canSubmit?: boolean;
  expectedDigest?: string;
  history?: { proposal: ChangeProposal; reviewer?: string; updatedAt?: string }[];
}

export const CHANGE_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: '待审核',
  applying: '应用结果待核实',
  approved: '变更已通过',
  returned: '已退回',
};

export function changeRequestPath(event: CatalogEvent): string {
  return `${eventBase(String(event._id || event['活动ID'] || ''))}/change-request`;
}

export function readChangeRequest(event: CatalogEvent, requestId?: string): Promise<ChangeRequestPayload> {
  const suffix = requestId ? `?request=${encodeURIComponent(requestId)}&fresh=true` : '?fresh=true';
  return request<ChangeRequestPayload>(changeRequestPath(event) + suffix);
}

export function previewChangeRequest(event: CatalogEvent, body: { patch: Record<string, string>; expectedDigest: string }): Promise<{ patch: Record<string, string>; changes: ChangeComparison[] }> {
  return request<{ result: { patch: Record<string, string>; changes: ChangeComparison[] } }>(`${changeRequestPath(event)}/preview`, {
    method: 'POST',
    body,
  }).then((payload) => payload.result);
}

export function submitChangeRequest(event: CatalogEvent, body: { requestId: string; patch: Record<string, string>; expectedDigest: string }): Promise<unknown> {
  return request(changeRequestPath(event), { method: 'POST', body });
}

/** `decision` is `approve` / `return` — never `reject` (SPEC §3.3 note). */
export function reviewChangeRequest(
  event: CatalogEvent,
  proposalId: string,
  body: { version: number; decision: 'approve' | 'return'; reason: string },
): Promise<ChangeEntry> {
  return request<{ result: ChangeEntry }>(`${changeRequestPath(event)}/${encodeURIComponent(proposalId)}/review`, {
    method: 'POST',
    body,
  }).then((payload) => payload.result);
}

/* --------------------------------------------------------------------------
   Role settings — D8/D9
   -------------------------------------------------------------------------- */

export interface RoleAccount {
  id: string;
  name?: string;
  globalAdmin?: boolean;
  hasEventsScope?: boolean;
}

export interface RoleAssignment {
  accountId: string;
  roles?: string[];
  finalCategories?: string[];
  initialCategories?: string[];
}

export interface RoleSettings {
  version: number;
  accounts: RoleAccount[];
  assignments: RoleAssignment[];
  legacyRows?: number;
}

export const ROLE_SETTINGS_PATH = `${DRAFT_ROOT}/role-settings`;

export function readRoleSettings(): Promise<RoleSettings> {
  return request<{ result: RoleSettings }>(`${ROLE_SETTINGS_PATH}?fresh=true`).then((payload) => payload.result);
}

export function saveRoleSettings(body: { version: number; assignments: RoleAssignment[] }): Promise<unknown> {
  return request(ROLE_SETTINGS_PATH, { method: 'PUT', body });
}

/* --------------------------------------------------------------------------
   Source intake — E30/E31
   -------------------------------------------------------------------------- */

export interface SourceRow {
  key: string;
  name?: string;
  table?: string;
  date?: string;
  slot?: string;
  position?: string;
  location?: string;
  category?: string;
  capacity?: string | number;
  serviceHours?: string | number;
  trainingHours?: string | number;
  travelHours?: string | number;
  work?: string;
}

export interface SourcesPayload {
  ok: true;
  sources?: SourceRow[];
  warnings?: string[];
}

export function readSources(): Promise<SourcesPayload> {
  return request<SourcesPayload>(`${WORKFLOW_ROOT}/sources?fresh=true`);
}

export interface AdoptConfig {
  name: string;
  region: string;
  category: string;
  center: string;
  date: string;
  slot: string;
  position: string;
  capacity: string;
  serviceHours: string;
  trainingHours: string;
  travelHours: string;
  location: string;
  work: string;
  bookingMode: 'unified';
  submit: false;
}

/** E31 — 201 `{ok:true,result}`; `result` is the created legacy draft event row. */
export function adoptSource(body: { key: string; config: AdoptConfig }): Promise<CatalogEvent> {
  return request<{ result: CatalogEvent }>(`${WORKFLOW_ROOT}/adopt`, { method: 'POST', body }).then((payload) => payload.result);
}