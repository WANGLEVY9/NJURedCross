'use client';

/**
 * Activity workspace orchestration — port of activity-workspace-page.js:62,
 * :129-162 (records), :540-622 (runLoad / resolveSelection / load / syncDirectory).
 *
 * Three guarantees the native page makes and this hook keeps:
 *  1. Stale responses never paint. Both server regions run through
 *     `useAsyncRegion`, whose sequence guard drops out-of-order results; the
 *     detail layer has its own `sequence` counter that only advances when the
 *     resolved selection actually changes (or on an explicit refresh).
 *  2. A directory refresh never rebuilds the open workspace (§5.1). The detail
 *     pane is keyed by the selected id, so re-reading the catalog alone cannot
 *     remount it — that is the React equivalent of native's `shownDetail`
 *     snapshot test at :557/:576.
 *  3. Concurrent refreshes coalesce into one round (§4.2.4). Each region keeps an
 *     in-flight promise; `fresh` forces a new round, exactly like `pendingLoad`.
 *
 * No module-level mutable state (§5.5): the native `directoryStates` Map is gone.
 * Filters live in the URL (§2.6), the directory width in sessionStorage, and
 * scroll/expand state in the components that own it.
 */
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { activityStage, stageLabel } from '@njuredcross/shared/activity-stage';
import { activityProjects, activitySourceRow, weekRowContainingDate, type ProjectEvent, type WeekGroupRow } from '@njuredcross/shared/activity-projects';
import { activitySourceKey } from '@njuredcross/shared/task-route';
import { canonicalActivityCategory } from '@njuredcross/shared/activity-taxonomy';
import { isManagedDutyContent } from '@njuredcross/shared/special-activity';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import { WORKSPACE_STAGES, workspaceCategories, workspaceDraftSessionCount, workspaceStage } from '@njuredcross/shared/activity-workspace';
import { getSessionState, onSessionChange, type ErrorLike } from '@/lib/api';
import { useFlash } from '@/components/console/flash';
import { useConsoleChrome, useConsoleLeaveGuard } from '@/components/console/chrome';
import { useMediaQuery } from '@/components/console/use-media';
import { useAsyncRegion } from '@/components/ui/async-region';
import {
  readActivityCatalog,
  readDraftCapabilities,
  readManagementTools,
  readWorkspaceDrafts,
  type CatalogPayload,
  type CreationScope,
  type DraftCapabilities,
  type DraftListPayload,
  type ManagementToolsPayload,
  type WorkspaceDraftRecord,
} from './activity-api';
import type { ActivityRow, BloodWeekOption, CatalogEvent, WorkspaceCapabilities } from './workspace-model';

/** The console's only mobile breakpoint (console-shell.tsx:40). Never invent a third. */
export const WORKSPACE_MOBILE_QUERY = '(max-width: 960px)';
export const WORKSPACE_DESKTOP_QUERY = '(min-width: 961px)';

/* --------------------------------------------------------------------------
   URL contract (§2.5 native + §2.6 the four new addressable filters)
   -------------------------------------------------------------------------- */

export interface WorkspaceQuery {
  statistics: boolean;
  /** Unknown values fall back to the active directory, never to a 404. */
  history: '' | '1' | 'trash';
  draft: string;
  event: string;
  source: string | null;
  tab: string;
  scheduleTask: string;
  rosterView: string;
  q: string;
  stage: string;
  region: string;
  category: string;
}

export interface StageFilter {
  value: string;
  label: string;
  compactLabel: string;
}

/** activity-workspace-page.js:96-102, verbatim order. */
export const STAGE_FILTERS: StageFilter[] = [
  { value: 'active', label: '未结束', compactLabel: '未结束' },
  { value: 'ongoing', label: '进行中', compactLabel: '进行中' },
  ...WORKSPACE_STAGES.filter((value) => !['已结束', '进行中'].includes(value)).map((value) => ({
    value,
    label: value,
    compactLabel: value,
  })),
  { value: '已结束', label: '已结束', compactLabel: '已结束' },
  { value: 'all', label: '全部', compactLabel: '全部' },
];

export const REGION_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'nanjing', label: '南京地区' },
  { value: 'suzhou', label: '苏州地区' },
];

export function defaultStageFor(history: string): string {
  return history === '1' ? '已结束' : 'active';
}

/** setStage (:108-112): '' normalises to `all`, an unknown value to the default. */
export function normalizeStage(requested: string, fallback: string): string {
  if (requested === '') return 'all';
  return STAGE_FILTERS.some((item) => item.value === requested) ? requested : fallback;
}

export function matchesStage(row: ActivityRow, value: string): boolean {
  if (!value || value === 'all') return true;
  if (value === 'active') return row.stage !== '已结束';
  if (value === 'ongoing') return row.stage === '进行中';
  return row.stage === value;
}

export function parseWorkspaceQuery(search: string): WorkspaceQuery {
  const query = new URLSearchParams(search);
  const rawHistory = query.get('history');
  const history: WorkspaceQuery['history'] = rawHistory === '1' ? '1' : rawHistory === 'trash' ? 'trash' : '';
  const fallback = defaultStageFor(history);
  const region = query.get('region');
  const safeRegion = region === 'nanjing' || region === 'suzhou' ? region : '';
  const category = query.get('category') || '';
  return {
    statistics: query.get('statistics') === '1',
    history,
    // Native :62 is `draft || event` — a draft wins when both are present.
    draft: query.get('draft') || '',
    event: query.get('event') || '',
    source: activitySourceKey(query),
    tab: query.get('tab') || '',
    scheduleTask: query.get('scheduleTask') || '',
    rosterView: query.get('rosterView') || '',
    q: query.get('q') || '',
    stage: query.has('stage') ? normalizeStage(query.get('stage') || '', fallback) : fallback,
    region: safeRegion,
    // syncCategories (:128): a category outside the region's set is dropped.
    category: workspaceCategories(safeRegion).includes(category) ? category : '',
  };
}

/**
 * patchQuery (core/router.js) — `history.replaceState`, never pushState, and the
 * router's own state object is preserved. Same technique as lib/table-state.ts:26
 * and the portal events filters; that helper only writes `${prefix}Query/Sort/
 * Direction`, so the frozen `q/stage/region/category` names need this writer.
 */
export function patchWorkspaceQuery(patch: Record<string, string | null>): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  let changed = false;
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === '') {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    } else if (url.searchParams.get(key) !== value) {
      url.searchParams.set(key, value);
      changed = true;
    }
  }
  if (!changed) return;
  window.history.replaceState(window.history.state, '', url.pathname + (url.search || '') + url.hash);
  window.dispatchEvent(new Event(QUERY_CHANGED_EVENT));
}

/** replaceState 不经过 App Router，useSearchParams 不会刷新；订阅 location 本身。 */
const QUERY_CHANGED_EVENT = 'njuredcross:workspace-query';

function useLocationSearch(): string {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('popstate', onChange);
      window.addEventListener(QUERY_CHANGED_EVENT, onChange);
      return () => {
        window.removeEventListener('popstate', onChange);
        window.removeEventListener(QUERY_CHANGED_EVENT, onChange);
      };
    },
    () => window.location.search,
    () => '',
  );
}

/** 供名单/看板这类用 `patchWorkspaceQuery` 写的视图读取实时查询串；与目录同源。 */
export function useWorkspaceSearchParams(): URLSearchParams {
  const search = useLocationSearch();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function workspaceHref(pathname: string, patch: Record<string, string | null>): string {
  const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === '') query.delete(key);
    else query.set(key, value);
  }
  const search = query.toString();
  return search ? `${pathname}?${search}` : pathname;
}

/* --------------------------------------------------------------------------
   Row projection (native records(), :129-162)
   -------------------------------------------------------------------------- */

/** `报名页配置` is a JSON string; a parse failure is always `{}` (native :31). */
export interface WorkspaceConfig {
  special?: { type?: string; rootId?: string; dates?: unknown[]; v?: number };
  source?: { kind?: string; key?: string };
  sourceRegistration?: unknown;
  workspaceSubmission?: { origin?: boolean };
  workspaceRemoval?: { action?: string; phase?: string };
  approval?: { mode?: string };
  positionPlan?: { positions?: unknown[]; groupId?: string };
  bookingMode?: string;
  region?: string;
  center?: string;
  description?: string;
  bloodWeekArchive?: unknown;
  endDate?: string;
  [key: string]: unknown;
}

export function activityConfig(event: CatalogEvent | null | undefined): WorkspaceConfig {
  const raw = event?.['报名页配置'];
  if (!raw) return {};
  try {
    return (typeof raw === 'string' ? JSON.parse(raw) : raw) as WorkspaceConfig;
  } catch {
    return {};
  }
}

export { isManagedDutyContent };

/** 排班与献血车按自然周成组：默认停在本周 (native :33). */
export function shanghaiToday(): string {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

type ProjectCatalogEvent = CatalogEvent & { sessions: CatalogEvent[]; projectName: string };

/**
 * The frozen `CatalogEvent` declares configurationError/relationshipError as
 * `string` while shared `ProjectEvent`/`WeekGroupRow` declare them `boolean`
 * (the authority projection actually sends `true`). Every consumer only tests
 * truthiness, so the boundary casts preserve semantics; the frozen model is
 * main-agent owned and must not be edited here.
 */
function asProjectEvents(events: CatalogEvent[]): ProjectEvent[] {
  return events as unknown as ProjectEvent[];
}

function weekRowOf(rows: ActivityRow[], today: string): ActivityRow | null {
  return weekRowContainingDate(rows as unknown as WeekGroupRow[], today) as ActivityRow | null;
}

export function isBloodRow(row: ActivityRow): boolean {
  return activityConfig(row.event).source?.kind === 'generated_blood';
}

export function scheduleRootOf(row: ActivityRow): string {
  return activityConfig(row.event).special?.rootId || '';
}

/**
 * §6.6 #1 — the week switcher's option list, built from the full `records()` set
 * (activity-workspace-page.js:452). A recurring-duty project groups by
 * `special.rootId`; everything else groups the generated blood weeks. History
 * shows only ended weeks, the active directory only unfinished ones.
 */
export function bloodWeekOptions(rows: ActivityRow[], current: ActivityRow, history: boolean): BloodWeekOption[] {
  const scheduled = scheduledSession(current.event ?? {});
  const root = scheduleRootOf(current);
  return rows
    .filter((row) => {
      const sameGroup = scheduled
        ? scheduledSession(row.event ?? {}) && scheduleRootOf(row) === root
        : isBloodRow(row);
      return sameGroup && (history ? row.stage === '已结束' : row.stage !== '已结束');
    })
    .map((row) => ({
      id: row.id,
      date: row.date ?? '',
      dates: (row.sessions ?? []).map((session) => session['报名日期']).filter((date): date is string => Boolean(date)),
      archived: Boolean(activityConfig(row.event).bloodWeekArchive) || row.stage === '已结束',
    }));
}

export function buildActivityRows(
  events: CatalogEvent[],
  drafts: WorkspaceDraftRecord[],
  recycling: boolean,
): ActivityRow[] {
  const visibleEvents = events.filter((event) => {
    const status = event['状态'];
    if (recycling) return status === '已删除' && !event.readOnly;
    if (status === '已删除') return false;
    const config = activityConfig(event);
    if (status === '已归档' && config.workspaceRemoval?.action !== 'end') return false;
    return !(
      config.special?.dates &&
      config.positionPlan &&
      status !== undefined &&
      ['报名中', '进行中', '已结束'].includes(status)
    );
  });

  const projects = activityProjects(
    asProjectEvents(visibleEvents.map((event) => (event['状态'] === '已归档' ? { ...event, 状态: '已结束' } : event))),
  ) as unknown as ProjectCatalogEvent[];

  const projectRows: ActivityRow[] = projects.map((project) => {
    const config = activityConfig(project);
    const legacy = activityStage(project);
    const stage = recycling
      ? '已删除'
      : config.workspaceSubmission
        ? (workspaceStage(project) ?? '')
        : ['approval', 'ready'].includes(legacy)
          ? '待审批'
          : stageLabel(legacy);
    const sessions = project.sessions?.length ? project.sessions : [project];
    const positions = config.positionPlan?.positions;
    return {
      id: project._id,
      name: project.projectName || project['活动名称'] || '',
      stage,
      statusLabel: config.workspaceSubmission
        ? stage
        : legacy === 'approval'
          ? '待审核'
          : legacy === 'ready'
            ? '待发布'
            : stageLabel(legacy),
      region: project['活动地区'] === '苏州地区' || config.region === '苏州活动' ? 'suzhou' : 'nanjing',
      category: canonicalActivityCategory(String(project['组织类别'] || config.center || '')),
      date: project['报名日期'],
      event: project,
      // Keep all identities for deep links, but do not count the parent or retired positions.
      sessions,
      sessionCount: Array.isArray(positions)
        ? positions.length
        : sessions.filter((session) => !activityConfig(session).positionPlan).length,
    };
  });

  if (recycling) return projectRows;

  const activityIds = new Set(events.map((event) => event['活动ID']).filter(Boolean));
  const draftRows: ActivityRow[] = drafts
    .filter(
      (draft) =>
        !(draft.stage === '草稿' && !draft.activityId && !draft.submissionStatus && isManagedDutyContent(draft.content)) &&
        !activityIds.has(draft.activityId),
    )
    .map((draft) => ({
      id: draft.id,
      name: draft.content.name,
      stage: draft.stage,
      statusLabel: draft.stage,
      region: draft.content.region,
      category: canonicalActivityCategory(draft.content.category),
      date: draft.content.date,
      endDate: draft.content.endDate,
      sessionCount: workspaceDraftSessionCount(draft.content),
      draft,
    }));

  return [...draftRows, ...projectRows];
}

/* --------------------------------------------------------------------------
   resolveSelection (native :584-606) — the six steps, in order
   -------------------------------------------------------------------------- */

export interface ResolveSelectionInput {
  rows: ActivityRow[];
  /** The URL's requested id (`draft || event`), not the previously resolved one. */
  selected: string;
  history: boolean;
  /** Active stage tab from the directory filter; defaults to unfinished rows. */
  stage?: string;
  /** Desktop only auto-selects; a phone keeps the directory visible (§4.2 step 2). */
  desktop: boolean;
  /** Step 3 runs only when the URL carries no explicit event/draft. */
  explicit: boolean;
  drafts: WorkspaceDraftRecord[];
  events: CatalogEvent[];
}

export function resolveSelection({
  rows,
  selected,
  history,
  stage = 'active',
  desktop,
  explicit,
  drafts,
  events,
}: ResolveSelectionInput): string {
  // 1. Hiding ended cards must not hide them from a deep link, but initial
  //    default selection on the unfinished directory must never auto-open an
  //    ended activity (e.g. 10.31 会员大会).
  const activeRows = rows.filter((row) => row.stage !== '已结束');
  const stageRows =
    stage && stage !== 'all' && stage !== 'active'
      ? rows.filter((row) => matchesStage(row, stage))
      : [];
  const available = history
    ? rows.filter((row) => row.stage === '已结束')
    : stageRows.length
      ? stageRows
      : stage !== 'all' && stage !== '已结束' && activeRows.length
        ? activeRows
        : rows;
  let next = selected;
  // 2. No selection: desktop takes the first available row, mobile takes none.
  if (!next && desktop) next = available[0]?.id || '';
  // 3. Schedule/blood groups stop at the current week, not the earliest one.
  if (!explicit) {
    const auto = available.find((row) => row.id === next);
    const config = activityConfig(auto?.event);
    const scheduleRoot = config.special?.rootId;
    const bloodSource = config.source?.kind === 'generated_blood';
    if (auto && (scheduleRoot || bloodSource)) {
      const group = available.filter((row) => {
        const candidate = activityConfig(row.event);
        return scheduleRoot ? candidate.special?.rootId === scheduleRoot : candidate.source?.kind === 'generated_blood';
      });
      const currentWeek = weekRowOf(group, shanghaiToday());
      if (currentWeek) next = currentWeek.id;
    }
  }
  // 4. A submitted draft that already owns an activity opens that activity.
  const linkedDraft = drafts.find((draft) => draft.id === next);
  const linkedEvent = linkedDraft?.activityId && events.find((event) => event['活动ID'] === linkedDraft.activityId);
  if (linkedEvent) next = linkedEvent._id;
  // 5. Deep-link protection: a session id normalises to its representative row.
  const requested = rows.find((row) => row.id === next || row.sessions?.some((session) => session._id === next));
  if (requested) next = requested.id;
  // 6. Gone: mobile clears, desktop falls back. Silent — never an error or a 404.
  if (!rows.some((row) => row.id === next)) next = desktop ? available[0]?.id || '' : '';
  return next;
}

/* --------------------------------------------------------------------------
   The hook
   -------------------------------------------------------------------------- */

export interface WorkspaceNotice {
  tone: 'warning' | 'info';
  text: string;
}

export interface Occupancy {
  taken: number;
  capacity: number;
}

/** Registered by the detail branch so switching/refreshing cannot lose edits. */
export interface WorkspaceLeaveGuard {
  canLeave: () => Promise<boolean>;
  hasUnsaved: () => boolean;
}

/**
 * The six members frozen in §6.5 are listed first and never change shape.
 * The rest is slice A's shell surface; nested consumers (D/E) reach the *same*
 * instance through the provider, so calling the hook inside the detail pane does
 * not start a second load round.
 */
export interface ActivityWorkspaceValue {
  rows: ActivityRow[];
  selected: string;
  select: (id: string) => void;
  refreshDirectory: () => Promise<void>;
  capabilities: WorkspaceCapabilities;
  refreshTodos: () => void;

  /* --- shell surface (slice A) --- */
  sequence: number;
  query: WorkspaceQuery;
  pathname: string;
  recycling: boolean;
  history: boolean;
  mobile: boolean;
  desktop: boolean;
  loading: boolean;
  loaded: boolean;
  draftsLoaded: boolean;
  error: ErrorLike | null;
  refreshError: ErrorLike | null;
  reload: () => Promise<void>;
  openCreated: (kind: 'draft' | 'event', id: string) => Promise<void>;
  refresh: () => Promise<void>;
  notices: WorkspaceNotice[];
  creationScopes: CreationScope[] | null;
  canCreate: boolean;
  createTitle: string;
  superAdmin: boolean;
  roleSettingsEnabled: boolean;
  statisticsEnabled: boolean;
  filtersActive: boolean;
  setFilter: (patch: Partial<Pick<WorkspaceQuery, 'q' | 'stage' | 'region' | 'category'>>) => void;
  clearFilters: () => void;
  returnToDirectory: () => void;
  /** Runs the detail branch's leave guard; true when navigation may proceed. */
  canLeave: () => Promise<boolean>;
  setOccupancy: (id: string, occupancy: Occupancy | null) => void;
  setLeaveGuard: (guard: WorkspaceLeaveGuard | null) => void;
  drafts: WorkspaceDraftRecord[];
  events: CatalogEvent[];
}

const ActivityWorkspaceContext = createContext<ActivityWorkspaceValue | null>(null);

/** Publishes the shell's instance so nested detail branches share it. */
export function ActivityWorkspaceProvider({ value, children }: { value: ActivityWorkspaceValue; children: ReactNode }) {
  // createElement keeps this module a plain `.ts` file (§6.5 deliverable name).
  return createElement(ActivityWorkspaceContext.Provider, { value }, children);
}

interface DraftReadResult {
  payload: DraftListPayload | null;
  capabilities: DraftCapabilities | null;
}

const EMPTY_EVENTS: CatalogEvent[] = [];
const EMPTY_DRAFTS: WorkspaceDraftRecord[] = [];

function useWorkspaceState(enabled: boolean): ActivityWorkspaceValue {
  const router = useRouter();
  const pathname = usePathname();
  const urlKey = useLocationSearch();
  const { refreshTodos: shellRefreshTodos } = useConsoleChrome();
  const { notify } = useFlash();
  const [created, setCreated] = useState<{ kind: 'draft' | 'event'; id: string }>();

  const query = useMemo(() => parseWorkspaceQuery(urlKey), [urlKey]);
  const { history: historyMode, draft: requestedDraft, event: requestedEvent, source, q, stage, region, category } = query;
  const recycling = historyMode === 'trash';
  const history = historyMode === '1';
  const requested = requestedDraft || requestedEvent;

  const mobileQuery = useMediaQuery(WORKSPACE_MOBILE_QUERY);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // SSR returns false for every media query, so the first paint must not branch
  // on it (§2.7). Auto-selection waits until the real viewport is known.
  const mobile = hydrated && mobileQuery;
  const desktop = hydrated && !mobileQuery;

  const catalogInflight = useRef<Promise<CatalogPayload> | null>(null);
  const draftInflight = useRef<Promise<DraftReadResult> | null>(null);

  const loadCatalog = useCallback(({ fresh }: { fresh: boolean }) => {
    if (catalogInflight.current && !fresh) return catalogInflight.current;
    const task = readActivityCatalog({ fresh }).finally(() => {
      if (catalogInflight.current === task) catalogInflight.current = null;
    });
    catalogInflight.current = task;
    return task;
  }, []);

  // Native :544 reads the draft list and its capabilities as one allSettled round:
  // a closed draft service (503) degrades to a notice, it is not a region failure.
  const loadDrafts = useCallback(async ({ fresh }: { fresh: boolean }) => {
    if (draftInflight.current && !fresh) return draftInflight.current;
    const task = Promise.allSettled([readWorkspaceDrafts({ fresh }), readDraftCapabilities({ fresh })]).then(
      ([payloadResult, capabilityResult]): DraftReadResult => {
        // A temporary read failure after a write must not remove the selected
        // draft and unmount its editor. useAsyncRegion clears data on 401/403.
        if (fresh && payloadResult.status === 'rejected') throw payloadResult.reason;
        return {
          payload: payloadResult.status === 'fulfilled' ? payloadResult.value : null,
          capabilities: capabilityResult.status === 'fulfilled' ? (capabilityResult.value.capabilities ?? null) : null,
        };
      },
    );
    draftInflight.current = task;
    const clear = () => {
      if (draftInflight.current === task) draftInflight.current = null;
    };
    void task.then(clear, clear);
    return task;
  }, []);

  // `lazy` when a provider above already owns the state: a nested consumer must
  // not fan out a second catalog round, yet every hook still runs unconditionally.
  const catalog = useAsyncRegion<CatalogPayload>({ load: loadCatalog, lazy: !enabled });
  const draftRegion = useAsyncRegion<DraftReadResult>({ load: loadDrafts, lazy: !enabled });
  const {
    data: catalogData,
    error: catalogError,
    refreshError: catalogRefreshError,
    loading: catalogLoading,
    loaded: catalogLoaded,
    reload: reloadCatalog,
  } = catalog;
  const { data: draftData, loaded: draftsLoaded, loading: draftsLoading, reload: reloadDrafts, refreshError: draftRefreshError } = draftRegion;

  const events = catalogData?.events ?? EMPTY_EVENTS;
  const draftPayload = draftData?.payload ?? null;
  const draftCapabilities = draftData?.capabilities ?? null;
  const drafts = draftPayload?.drafts ?? EMPTY_DRAFTS;
  const canManageActivities = catalogData?.canManageActivities;

  const [tools, setTools] = useState<ManagementToolsPayload['capabilities'] | null>(null);
  // 「权限配置」 exists only for super_admin (native :670); canManageActivities
  // merely disables it (:570). Read after mount so SSR and first paint agree.
  const [superAdmin, setSuperAdmin] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const read = () => setSuperAdmin(String(getSessionState().user?.role ?? '') === 'super_admin');
    read();
    return onSessionChange(read);
  }, [enabled]);
  const [occupancy, setOccupancyState] = useState<Record<string, Occupancy>>({});
  const [selected, setSelected] = useState(requested);
  const [sequence, setSequence] = useState(0);
  const selectedRef = useRef(selected);
  const leaveGuardRef = useRef<WorkspaceLeaveGuard | null>(null);
  const navigatedRef = useRef(false);

  // management-tools is read once per directory mode, never while recycling
  // (native :675). A failure is silent: the entry simply stays hidden.
  useEffect(() => {
    if (!enabled || recycling) {
      setTools(null);
      return;
    }
    let cancelled = false;
    void readManagementTools()
      .then((payload) => {
        if (!cancelled) setTools(payload.capabilities ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled, recycling]);

  const rows = useMemo(() => {
    const projected = buildActivityRows(events, drafts, recycling);
    return projected.map((row) => (occupancy[row.id] ? { ...row, occupancy: occupancy[row.id] } : row));
  }, [events, drafts, recycling, occupancy]);

  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const capabilities = useMemo<WorkspaceCapabilities>(
    () => ({
      // §3.1 merge, verbatim.
      canSubmit: draftPayload?.capabilities?.canSubmit === true || draftCapabilities?.canSubmit === true,
      canCreate:
        Boolean(draftPayload) &&
        draftCapabilities?.enabled !== false &&
        (draftCapabilities?.canCreate ?? canManageActivities !== false),
      canManageActivities,
      enableRegistry: tools?.enableRegistry,
      bloodSchedule: tools?.bloodSchedule,
      activityStatistics: tools?.activityStatistics,
      rosterAvailable: draftCapabilities?.rosterAvailable,
      enabled: draftCapabilities?.enabled,
    }),
    [draftPayload, draftCapabilities, canManageActivities, tools],
  );

  const creationScopes = useMemo(
    () => (Array.isArray(draftCapabilities?.creationScopes) ? draftCapabilities.creationScopes : null),
    [draftCapabilities],
  );

  const notices = useMemo<WorkspaceNotice[]>(() => {
    if (draftRefreshError) return [{ tone: 'warning', text: '草稿列表刷新失败，当前保留上次结果。请稍后刷新核对。' }];
    if (!draftData) return [];
    if (!draftPayload && canManageActivities !== false) {
      return [{ tone: 'warning', text: '新版草稿服务暂不可用；全部历史活动仍可在当前工作区管理。' }];
    }
    if (draftCapabilities?.rosterAvailable === false) {
      return [
        {
          tone: 'warning',
          text: '新版地区负责人名单尚未配置：可以新建并保存草稿，暂不能提交审批；现有活动仍可正常管理。',
        },
      ];
    }
    return [];
  }, [draftData, draftRefreshError, draftPayload, draftCapabilities, canManageActivities]);

  const canCreate = capabilities.canCreate === true;
  const createTitle = canCreate
    ? ''
    : draftCapabilities?.canCreate === false
      ? '当前账号未配置可创建的中心权限'
      : '新版草稿服务暂不可用';

  /** Selection resolution + URL normalisation. Never bumps the detail sequence on a pure directory refresh. */
  useEffect(() => {
    // A deep-linked draft can arrive after the event catalog. Do not normalise
    // its URL to an unrelated event while the draft request is still pending.
    if (!enabled || !catalogLoaded || (source === null && requestedDraft && !draftsLoaded)) return;
    // A resolved reload promise means the network round completed. It does
    // not mean React has committed the new rows yet. Updating the external
    // URL store too early lets the previous list discard a just-created id.
    if (created) {
      const draft = created.kind === 'draft';
      const target = rows.find((row) => row.id === created.id || (!draft && row.sessions?.some((item) => item._id === created.id)));
      if (target) {
        setCreated(undefined);
        patchWorkspaceQuery({
          draft: draft ? target.id : null,
          event: draft ? null : target.id,
          source: null,
          stage: draft ? '草稿' : 'all',
          q: null, region: null, category: null, tab: null,
        });
        return;
      }
      if (draft ? draftsLoading : catalogLoading) return;
      setCreated(undefined);
      notify({ tone: 'warning', title: '已创建，列表暂未更新', message: '请稍后刷新列表核对，不要重复创建。' });
    }
    const sourceRow = source === null ? null : activitySourceRow(rows, source);
    const next = source === null ? resolveSelection({
      rows,
      selected: requested,
      history,
      stage,
      desktop,
      explicit: Boolean(requested),
      drafts,
      events,
    }) : sourceRow?.id ?? '';
    if (next !== selectedRef.current) {
      selectedRef.current = next;
      setSelected(next);
      setSequence((value) => value + 1);
    }
    const row = rows.find((item) => item.id === next);
    const activityId = requestedDraft && drafts.find((draft) => draft.id === requestedDraft)?.activityId;
    const linked = activityId && row?.event?.['活动ID'] === activityId;
    patchWorkspaceQuery({
      draft: row?.draft ? next : null,
      event: row?.event ? next : null,
      ...(sourceRow ? { source: null, q: null, region: null, category: null, stage: 'all' } : {}),
      ...(linked && stage === '草稿' && row?.stage ? { stage: row.stage } : {}),
    });
  }, [enabled, catalogLoaded, draftsLoaded, requestedDraft, rows, requested, source, history, stage, desktop, drafts, events, created, catalogLoading, draftsLoading, notify]);

  const setOccupancy = useCallback((id: string, value: Occupancy | null) => {
    setOccupancyState((previous) => {
      if (!value) {
        if (!(id in previous)) return previous;
        const next = { ...previous };
        delete next[id];
        return next;
      }
      const existing = previous[id];
      if (existing && existing.taken === value.taken && existing.capacity === value.capacity) return previous;
      return { ...previous, [id]: value };
    });
  }, []);

  const setLeaveGuard = useCallback((guard: WorkspaceLeaveGuard | null) => {
    leaveGuardRef.current = guard;
  }, []);

  // beforeunload only blocks while a detail branch actually reports unsaved edits
  // (§5.5); the listener is inert otherwise.
  useEffect(() => {
    if (!enabled) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!leaveGuardRef.current?.hasUnsaved()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [enabled]);

  const canLeave = useCallback(async () => {
    const guard = leaveGuardRef.current;
    if (!guard) return true;
    return guard.canLeave();
  }, []);

  // Nested workspace consumers also build an inert hook instance.
  useConsoleLeaveGuard(enabled ? canLeave : null);

  const select = useCallback(
    (id: string) => {
      if (!enabled || !id || id === selectedRef.current) return;
      void canLeave().then((allowed) => {
        if (!allowed) return;
        const row = rowsRef.current.find((item) => item.id === id);
        const patch = { draft: row?.draft ? id : null, event: row?.event ? id : null, source: null };
        if (mobileQuery) {
          // A phone navigates: Back must return to the directory (native :80-83).
          navigatedRef.current = true;
          router.push(workspaceHref(pathname, patch));
          return;
        }
        patchWorkspaceQuery(patch);
      });
    },
    [enabled, canLeave, mobileQuery, router, pathname],
  );

  const returnToDirectory = useCallback(async () => {
    if (!enabled || !(await canLeave())) return;
    if (navigatedRef.current) {
      navigatedRef.current = false;
      router.back();
      return;
    }
    patchWorkspaceQuery({ draft: null, event: null, source: null, tab: null });
  }, [enabled, canLeave, router]);

  const refreshDirectory = useCallback(async () => {
    // Catalog only: the open workspace keeps its data, pending writes and focus.
    if (!enabled) return;
    await reloadCatalog();
  }, [enabled, reloadCatalog]);

  const reload = useCallback(async () => {
    if (!enabled) return;
    await Promise.all([reloadCatalog(), reloadDrafts()]);
  }, [enabled, reloadCatalog, reloadDrafts]);

  const openCreated = useCallback(async (kind: 'draft' | 'event', id: string) => {
    if (!enabled || !id) return;
    const previous = window.location.href;
    await reload();
    if (previous === window.location.href) setCreated({ kind, id });
  }, [enabled, reload]);

  const refresh = useCallback(async () => {
    if (!enabled || !(await canLeave())) return;
    setSequence((value) => value + 1);
    await reload();
  }, [enabled, canLeave, reload]);

  const refreshTodos = useCallback(() => {
    if (!enabled) return;
    void shellRefreshTodos();
  }, [enabled, shellRefreshTodos]);

  const setFilter = useCallback(
    (patch: Partial<Pick<WorkspaceQuery, 'q' | 'stage' | 'region' | 'category'>>) => {
      if (!enabled) return;
      const nextRegion = patch.region ?? region;
      const values = workspaceCategories(nextRegion);
      const nextCategory = patch.category ?? category;
      patchWorkspaceQuery({
        q: patch.q ?? q,
        // `all` is written explicitly so it cannot be confused with the default.
        stage: patch.stage ?? stage,
        region: nextRegion,
        category: values.includes(nextCategory) ? nextCategory : '',
      });
    },
    [enabled, q, stage, region, category],
  );

  const clearFilters = useCallback(() => {
    if (!enabled) return;
    // Deleting `stage` restores the mode default (parseWorkspaceQuery), which is
    // exactly setStage(defaultStage) at native :649 — and keeps the URL clean.
    patchWorkspaceQuery({ q: null, stage: null, region: null, category: null });
  }, [enabled]);

  const filtersActive = Boolean(q) || stage !== defaultStageFor(historyMode) || Boolean(region) || Boolean(category);

  return {
    rows,
    selected,
    select,
    refreshDirectory,
    capabilities,
    refreshTodos,
    sequence,
    query,
    pathname,
    recycling,
    history,
    mobile,
    desktop,
    loading: catalogLoading,
    loaded: catalogLoaded,
    draftsLoaded,
    error: catalogError,
    refreshError: catalogRefreshError,
    reload,
    openCreated,
    refresh,
    notices,
    creationScopes,
    canCreate: canCreate && draftsLoaded,
    createTitle,
    superAdmin,
    roleSettingsEnabled: canManageActivities !== false,
    statisticsEnabled: tools?.activityStatistics === true,
    filtersActive,
    setFilter,
    clearFilters,
    returnToDirectory,
    canLeave,
    setOccupancy,
    setLeaveGuard,
    drafts,
    events,
  };
}

/**
 * §6.5 frozen entry point. Inside the shell's provider it returns the shared
 * instance; called by the shell itself (no provider above it) it owns the state.
 * `enabled` keeps every hook unconditional while making a nested call inert, so
 * D/E can consume it without fanning out a second catalog round.
 */
export function useActivityWorkspace(): ActivityWorkspaceValue {
  const shared = useContext(ActivityWorkspaceContext);
  // 嵌套消费者必须拿到外壳的共享实例：此前直接返回 inert 实例，导致详情分支里的
  // superAdmin 恒为 false（超管看不到「修改活动信息」）、setLeaveGuard / setFilter /
  // refreshDirectory 全部变成空操作。hook 仍无条件调用以保持 hooks 顺序。
  const own = useWorkspaceState(shared === null);
  return shared ?? own;
}
