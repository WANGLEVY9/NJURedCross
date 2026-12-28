import type { ActivityLike } from './activity-taxonomy';

export declare const REIMBURSEMENT_ACTIVITY_CATEGORIES: readonly string[];

export interface ReimbursementActivity extends ActivityLike {
  id?: string;
  name?: string;
  /** Calendar day, YYYY-MM-DD. */
  date?: string;
  /** HH:mm; distinguishes two shifts of the same activity on the same day. */
  timeSlot?: string;
}

export interface ReimbursementCategoryOption {
  value: string;
  label: string;
}

/** '' when the campus cannot be resolved to 南京 or 苏州. */
export declare function reimbursementCampus(value: string | null | undefined): '南京' | '苏州' | '';

export declare function reimbursementActivityCategory(
  activity: ActivityLike | null | undefined,
): string;

/** '未分类' is offered only when the stored value already is one, or on request. */
export declare function reimbursementCategoryOptions(
  value?: string,
  options?: { unclassified?: boolean },
): ReimbursementCategoryOption[];

/** Newest first, then name, then time slot. Older than 30 days is not associable. */
export declare function recentReimbursementActivities<T extends ReimbursementActivity>(
  activities: readonly T[],
  now?: Date,
  options?: { requireCampus?: boolean },
): T[];