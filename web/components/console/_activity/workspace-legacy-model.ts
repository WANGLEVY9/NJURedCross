import type { ReactNode } from 'react';

import type { ActivityDetailProps, BloodWeekOption, CatalogEvent } from './workspace-model';
import type { WorkspaceConfig } from './use-activity-workspace';
import type { ParticipantRow } from './roster-api';
import type { ServiceEvent, ServiceLedgerRow, ServiceRegistrationRow } from './service-state';

/**
 * Frozen wave-two shapes (CONSOLE_ACTIVITY_SPEC §6.6). Owned by the main agent;
 * slices E/D1/D2 read this file and never edit it.
 *
 * Kept separate from workspace-model.ts so wave two can be frozen while A/B/C
 * are still writing against the original five types.
 */

/**
 * Single definition lives in workspace-model.ts (slice A already imports it
 * there); re-exported so wave-two consumers have one import site.
 */
export type { BloodWeekOption } from './workspace-model';
export type { HoursHandle, ServiceHandle } from './service-contract';

/**
 * D1 assembles this and passes it down; E renders `switcher`/`weekPicker` as
 * opaque slots. Optional on every consumer: branch 1 passes no board at all
 * (special-registry-workspace.js:37-39).
 */
export interface BloodBoard {
  view: 'board' | 'list';
  events: CatalogEvent[];
  switcher?: ReactNode;
  weekPicker?: ReactNode;
}

/**
 * `event`/`events`/`data` are deliberately absent: each branch fetches its own
 * detail payload through readActivityDetail (roster-api.ts:386), following
 * registration-detail.tsx:142. Only directory-derived values cross the seam.
 */
export interface LegacyDetailProps extends ActivityDetailProps {
  weekOptions?: BloodWeekOption[];
  onWeekChange?: (id: string) => void;
  actionsNode?: ReactNode;
}

export interface RegistryDetailProps extends ActivityDetailProps {
  actionsNode?: ReactNode;
}

/* ------------------------------------------------------------------ *
 *  D1 ↔ D2 seam — frozen 2026-12-12 from /tmp/native-legacy-map.md §3.
 *  D2 implements both panels; D1 is the only host in this migration.
 * ------------------------------------------------------------------ */

/**
 * `pages/activity-management.js:463` calls `mutate` with FOUR arguments, the
 * fourth an acknowledge callback (`:483`, `:532`, `:533`). The branch-7 host
 * (`legacy-activity-workspace.js:64-68`) declares only three and silently drops
 * it, so `baseline`/`needsApproval`/`config.publishAt` are never written; the bug
 * is masked because `await onChanged()` remounts the whole shell.
 *
 * React's `onDirectorySync()` is incremental (§6.6 #8), so dropping the callback
 * would leave the panel dirty forever and 立即发布/定时发布 permanently disabled.
 * Ruling: honour the fourth argument. This matches the canonical contract both
 * other native hosts already implement (activity-center.js:263,
 * activity-create-wizard.js:27) — branch 7 is the outlier, not the reference.
 */
export type PublicationMutate = (
  path: string,
  payload?: unknown,
  method?: 'POST' | 'PATCH',
  acknowledge?: () => void,
) => Promise<unknown>;

/**
 * `publicationPanel(event, {config, mutate, editable, onDirty, controlsOnly, onConfigure})`.
 * `config` is the parsed 报名页配置 — reuse WorkspaceConfig, do not invent a shape.
 *
 * `readOnlyControls` replaces the host's post-mount DOM surgery
 * (legacy-activity-workspace.js:470-473 removes `.activity-publication__actions`
 * and disables the schedule input when `!canManage()`).
 *
 * `onDirty` receives `dirty() || scheduleDirty() || busy || conflict` — the OR
 * including busy/conflict, not just "unsaved edits" (activity-management.js:519).
 *
 * Deliberately NOT ported: `reconcile` (never called by branch 7) and `dispose`
 * (React unmount). `viewState`/`getViewState` belong to activity-center.js, which
 * is out of scope, so the roster panel always starts from the literal defaults.
 */
export interface PublicationPanelProps {
  event: ServiceEvent;
  config: WorkspaceConfig;
  editable: boolean;
  mutate: PublicationMutate;
  onDirty?: (dirty: boolean) => void;
  controlsOnly?: boolean;
  onConfigure?: (() => void) | null;
  readOnlyControls?: boolean;
}

/** activity-management.js:556-557. `hasUnsaved` includes busy, as in hours-workspace. */
export interface PublicationHandle {
  isSaving(): boolean;
  hasUnsaved(): boolean;
}

/**
 * `rosterPanel(event, registrations, {refresh, directory, directoryError, events})`
 * — native is positional; the branch-7 call site (legacy-activity-workspace.js:197)
 * passes `refresh: onChanged`, `directory: directory?.participants || []`,
 * `events: sessions()`.
 *
 * `refresh` converges on `onDirectorySync()` (§6.6 #8). The panel's own `applying`
 * flag is NOT surfaced to the host (activity-management.js:359) — the shell's
 * `busy` covers in-flight roster writes, so this panel exposes no guard handle.
 */
export interface LegacyRosterManagementProps {
  event: ServiceEvent;
  registrations: readonly ServiceRegistrationRow[];
  refresh: () => void | Promise<void>;
  directory?: readonly ParticipantRow[];
  directoryError?: boolean;
  events?: readonly ServiceEvent[];
  /**
   * 原生 registration-download.js:7 对排班场次先调 selectExportWeeks(event)，
   * 返回 null 即取消下载。选择器要读 schedule-total，属 D1 宿主，故由宿主注入；
   * 未注入时下载按钮明确告知而不是静默导出错误的周次范围。
   */
  selectWeeks?: (event: CatalogEvent) => Promise<string[] | null>;
}

/* ------------------------------------------------------------------ *
 *  D1 ↔ D1-aux seam — frozen 2026-12-12. D1-aux implements three leaves
 *  that the legacy shell mounts; D1 is the only host.
 * ------------------------------------------------------------------ */

/**
 * `hoursSubmissionPanel({event,registrations,ledger,canReview,onSaved,hasUnsaved})`
 * (hours-submission-panel.js:10). Mounted **above** the service workspace and only
 * when `stage() !== 'ended'` (legacy-activity-workspace.js:310).
 *
 * Returns null when `!supportsHoursSubmission(event)` — the component itself owns
 * that guard, the host does not pre-filter.
 *
 * `hasUnsaved` is the *service workspace's* guard, not this panel's: native :20
 * refuses to save and warns 「请先保存页面中正在编辑的时长」 while the sheet below
 * has unsaved edits. Whole-sheet state is independent of individual ledger approvals.
 */
export interface HoursSubmissionPanelProps {
  event: ServiceEvent;
  registrations: readonly ServiceRegistrationRow[];
  ledger: readonly ServiceLedgerRow[];
  canReview: boolean;
  onSaved: () => void | Promise<void>;
  hasUnsaved?: () => boolean;
}

/**
 * `openScheduleTotal(event)` (special-schedule-total.js:6) — a read-only nine-column
 * projection in a Drawer of width 1100, titled `{活动名称} · 项目总表`.
 * House hook shape, as `useAdminInformationDrawer`.
 */
export interface ScheduleTotalHandle {
  open: (event: ServiceEvent) => void;
}

/**
 * `openScheduleSource(onRefresh)` (activity-schedule-source.js:9). The host's
 * callback (legacy-activity-workspace.js:386-390) **throws** `Error('请等待当前操作完成')`
 * while busy/saving and returns early when the user declines to discard unsaved hours.
 * The drawer must surface a thrown callback as an error, not swallow it.
 */
export interface ScheduleSourceHandle {
  open: (onRefresh: () => Promise<void>) => void;
}

/* ------------------------------------------------------------------ *
 *  Main-agent rulings on /tmp/native-legacy-map.md §9 (2026-12-12).
 *  Binding on every wave-two slice.
 * ------------------------------------------------------------------ */

/**
 * D-1 — honour `acknowledge` (see PublicationMutate above) **and** re-seed the
 * notice baseline when `event['通知草稿']` changes while the field is not dirty.
 * Native only survives the dropped callback because the shell remounts.
 *
 * D-2 — `refreshDirectory()` is catalog-only (use-activity-workspace.ts:742) and does
 * NOT remount the detail. The ended-week auto-drop is already reproduced by A's
 * selection effect (`:656-673` re-runs `resolveSelection` whenever `rows` changes).
 * Therefore: after any mutation a branch reloads **its own** detail payload with
 * `{fresh:true}` and then calls `onDirectorySync()`. No second callback is added
 * (§6.6 #8). This applies to branch 1 too, whose native `onChanged` is a full
 * `load({fresh:true})` (activity-workspace-page.js:321).
 *
 * D-3 — ownership: `hours-submission-panel.tsx`, `schedule-total-drawer.tsx` and
 * `schedule-source-drawer.tsx` (+ `schedule-source-api.ts`) belong to D1-aux.
 * `canReviewActivity` / `returnActivityApproval` are NOT re-ported: reuse
 * `approvalAccessOf` (roster-api.ts:485) and `mutateApproval(id,'approve'|'return-approval',…)`
 * (draft-api.ts:258), which the approval branch already uses.
 *
 * D-4 — §6.6 #9 governs: `hoursView` is a new URL param defaulting to
 * `scheduledSession(event) ? 'board' : 'list'` (native :40). The service/hours
 * switcher writes it; the registration switcher writes `rosterView`. Both use the
 * `tableStateOptions` replaceState discipline — illegal values fall back to the
 * default, defaults are not written to the URL.
 *
 * D-5 — carve-out confirmed: render `actionsNode` verbatim when `!parallel()`;
 * when `parallel()` build the legacy workspace menu (`blood-more-actions`) instead.
 * That menu is a workspace menu, not the dispatcher's row menu, so §6.6 #4 stands.
 *
 * D-6 — the scroll clamp becomes a `--roster-min-height` custom property set through
 * `setCssVars`; the class name goes to the main agent via the CSS handoff.
 *
 * D-7 — confirmed: mount `ActivityHoursEmbed` directly with `initialFilter="all"` for
 * the registry hours tab. `service-records.tsx` is frozen; do not patch it.
 *
 * D-8 — `onNavigate` receives a **task string** (`'hours'`), not a registration id.
 * The parameter name in service-contract.ts is cosmetic; pass
 * `task => parallel() ? selectParallelTask(task) : onDirectorySync()`.
 */