import type { ReactNode } from 'react';

import type { ActivityDetailProps, CatalogEvent } from './workspace-model';

/**
 * Frozen wave-two shapes (CONSOLE_ACTIVITY_SPEC §6.6). Owned by the main agent;
 * slices E/D1/D2 read this file and never edit it.
 *
 * Kept separate from workspace-model.ts so wave two can be frozen while A/B/C
 * are still writing against the original five types.
 */

/**
 * Built only from the shell's full `records()` list, never from the selected row.
 * Producer semantics: activity-workspace-page.js:452. Week arithmetic is
 * Monday-first in UTC+8 and must match the shell's shanghaiToday().
 */
export interface BloodWeekOption {
  id: string;
  date: string;
  dates: string[];
  archived: boolean;
}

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
 * Native attached DOM methods (activity-service.js:76-79) become a ref handle.
 * The parent aggregates the child's guard exactly as special-registry-workspace.js:83:
 *   isSaving   = () => busy || sub?.isSaving?.()
 *   hasUnsaved = () => sub?.hasUnsaved?.() || false
 */
export interface ServiceHandle {
  hasUnsaved(): boolean;
  isSaving(): boolean;
  discard(): void;
  focusWorkspace(): void;
}

/** hours-workspace.js:312-314 exposes no discard. */
export interface HoursHandle {
  hasUnsaved(): boolean;
  isSaving(): boolean;
  focusWorkspace(): void;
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