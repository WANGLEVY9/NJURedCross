/** Organisational category axis. Seven categories, independent of region. */
export declare const ACTIVITY_CATEGORY_OPTIONS: readonly string[];

/** Historical keys are preserved without rewriting persisted records. */
export declare function canonicalActivityCategory(value: string): string;

export interface ActivityLike {
  activityCategory?: string;
  center?: string;
  type?: string;
  campus?: string;
  location?: string;
  region?: string;
  [key: string]: unknown;
}

/** Falls back to '未分类' rather than inventing a category. */
export declare function activityKind(event: ActivityLike): string;
export declare function activityRegion(event: ActivityLike): 'nanjing' | 'suzhou';
export declare function categoryFacets(
  events: ActivityLike[],
  options?: readonly string[],
): string[];