/**
 * Work item → console deep link. Seven views are addressable: materials,
 * activities, events, services, volunteers, outreach, community.
 *
 * Returns null for an unknown view, so a caller can fall back to its own row
 * affordance instead of navigating to a route that does not exist.
 */
export interface TaskRouteTarget {
  kind?: string;
  id?: string;
  /** community only: 'birthday' | 'morning'. */
  program?: string;
  /** activities/events only: 'trash' selects the recycle bin. */
  mode?: string;
}

/** No target, one trimmed ID, or an invalid (ambiguous/empty) target. */
export declare function taskTarget(
  query: Pick<URLSearchParams, 'getAll'>, kinds: readonly string[],
): { kind: string; id: string } | null;

/** null when absent; empty when the supplied managed source is invalid or ambiguous. */
export declare function activitySourceKey(query: Pick<URLSearchParams, 'getAll'>): string | null;

export interface TaskRouteItem {
  view?: string;
  target?: TaskRouteTarget | null;
}

/**
 * A recognised view with no usable target still returns the bare route, so the
 * notification lands on the right board rather than being dropped.
 */
export declare function taskRoute(item: TaskRouteItem | null | undefined): string | null;
