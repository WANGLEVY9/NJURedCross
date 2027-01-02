/** Project identity and blood-week grouping. Never groups by display name. */
export interface ProjectEvent {
  _id?: string;
  活动ID?: string;
  活动名称?: string;
  活动组ID?: string;
  报名日期?: string;
  报名时段?: string;
  报名页配置?: string;
  状态?: string;
  registrationControl?: { groupName?: string; [key: string]: unknown };
  configurationError?: boolean;
  relationshipError?: boolean;
  sourceSuperseded?: boolean;
  [key: string]: unknown;
}

export interface ActivityRelation {
  groupId: string;
  parentId: string;
}

/** A week bucket, or a bare event row when the caller has no sessions. */
export interface WeekGroupRow {
  sessions?: readonly ProjectEvent[];
  event?: ProjectEvent;
  [key: string]: unknown;
}

interface ActivitySourceEvent {
  报名页配置?: string;
  sourceSuperseded?: unknown;
}
export declare function activitySourceRow<T extends {
  event?: ActivitySourceEvent;
  sessions?: readonly ActivitySourceEvent[];
}>(rows: readonly T[], key: string): T | null;

export type ActivityProject<T extends ProjectEvent = ProjectEvent> = T & {
  sessions: T[];
  projectName: string;
  configurationError?: boolean;
  damagedEventId?: string;
  relationshipError?: boolean;
  relationshipDamagedEventId?: string;
};

export declare function legacyActivityRelation(
  event: ProjectEvent | null | undefined,
  legacy?: Record<string, unknown> | null,
): ActivityRelation;
export declare function activityProjectId(event: ProjectEvent | null | undefined): string;
export declare function activityParentId(event: ProjectEvent | null | undefined): string;
/** Monday of the natural week containing the date, or '' when not a calendar day. */
export declare function bloodWeekStart(date: unknown): string;
export declare function bloodWeekEnd(monday: unknown): string;
/** '12.7-12.13' — month and day only. */
export declare function bloodWeekLabel(monday: string): string;
export declare function bloodWeekName(monday: string): string;
export declare function bloodWeekKey(monday: string): string;
export declare function projectEvents<T extends ProjectEvent>(
  events: readonly T[],
  event: ProjectEvent,
): T[];
/** One pass instead of re-parsing the key per row. */
export declare function projectEventGroups<T extends ProjectEvent>(
  events: readonly T[],
): Map<string, T[]>;
export declare function projectEventsFrom<T extends ProjectEvent>(
  groups: ReadonlyMap<string, T[]>,
  event: T,
): T[];
export declare function activityProjectKey(event: ProjectEvent | null | undefined): string;
export declare function storedActivityGroup(
  event: ProjectEvent,
  options?: { legacyDates?: boolean },
): string;
export declare function compatibleStoredActivityGroup(
  event: ProjectEvent | null | undefined,
): boolean;
/** Null for damaged, superseded or unconfigured rows: they get no group. */
export declare function activityGroupId(event: ProjectEvent | null | undefined): string | null;
/** Pre-migration monthly key, kept only to inherit old registration decisions. */
export declare function legacyBloodMonthKey(event: ProjectEvent): string;
/** Null when that week is absent, so callers keep their existing order. */
export declare function weekRowContainingDate<T extends WeekGroupRow>(
  rows: readonly T[] | null | undefined,
  today: unknown,
): T | null;
export declare function activityProjects<T extends ProjectEvent>(
  events: readonly T[],
): ActivityProject<T>[];
