import type { ReactNode } from 'react';
import type { WorkspaceDraft, WorkspaceEvent } from '@njuredcross/shared/activity-workspace';

/**
 * Frozen cross-slice shapes for the activity workspace (CONSOLE_ACTIVITY_SPEC §6.5).
 * Owned by the main agent; slices A–E read this file and never edit it.
 *
 * The row is the union of the two shapes `records()` builds
 * (activity-workspace-page.js:143-155 for projects, :161 for drafts), so a
 * directory card and every detail branch can read the same object.
 */

/** Server catalog row: Chinese keys plus the flags renderDetail() branches on. */
export interface CatalogEvent extends WorkspaceEvent {
  _id: string;
  活动ID?: string;
  活动名称?: string;
  报名日期?: string;
  活动地区?: string;
  组织类别?: string;
  容量?: string;
  projectName?: string;
  sessions?: CatalogEvent[];
  readOnly?: boolean;
  configurationError?: string;
  relationshipError?: string;
}

export interface DraftRecord {
  id: string;
  stage: string;
  activityId?: string;
  submissionStatus?: string;
  content: WorkspaceDraft;
}

export interface ActivityRow {
  id: string;
  name: string;
  stage: string;
  statusLabel: string;
  region: string;
  category: string;
  date?: string;
  endDate?: string;
  event?: CatalogEvent;
  draft?: DraftRecord;
  sessions?: CatalogEvent[];
  sessionCount?: number;
  occupancy?: { taken: number; capacity: number };
}

/**
 * `canManageActivities` and `activityStatistics` are absent on the synthetic
 * backend (§3.6): the preview ctx has no getEventAuthority, so workflow-api.js
 * skips the whole authority block. Treat every capability as optional and never
 * gate on `=== true` where native gates on `!== false`.
 */
export interface WorkspaceCapabilities {
  canCreate?: boolean;
  canManageActivities?: boolean;
  activityStatistics?: boolean;
  enableRegistry?: boolean;
  bloodSchedule?: boolean;
  canSubmit?: boolean;
  [key: string]: unknown;
}

/** §6.6 #1 — built only by slice A from the full `records()` set. */
export interface BloodWeekOption {
  id: string;
  date: string;
  dates: string[];
  archived: boolean;
}

export interface ActivityDetailProps {
  row: ActivityRow;
  /** Bumped on every selection/load round; a stale response must not paint. */
  sequence: number;
  onDirectorySync: () => void;
  /**
   * Passed down from the shell so a detail branch never has to import A's
   * use-activity-workspace.ts (which would couple the slices' build order).
   */
  capabilities?: WorkspaceCapabilities;
  /** §6.6 #4 — rendered by the dispatcher, opaque to the branch that hosts it. */
  actionsNode?: ReactNode;
  /** §6.6 #1/#2 — only the legacy blood branches receive these. */
  weekOptions?: BloodWeekOption[];
  onWeekChange?: (id: string) => void;
}