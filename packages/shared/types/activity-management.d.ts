/** Roster filtering, registration gates and notice text. No network or storage. */
export declare const ACTIVITY_CENTERS: readonly string[];
/** All 48 half-hour slots of a day, '00:00' … '23:30'. */
export declare const HALF_HOURS: readonly string[];

/** Console activity list row, keyed by the list API rather than the server table. */
export interface ActivityListRow {
  name?: string;
  status?: string;
  category?: string;
  center?: string;
  team?: string;
  date?: string;
  region?: string;
  [key: string]: unknown;
}

export type ActivityListMode = 'all' | 'trash' | 'review' | 'open' | 'sources';

/** Server event row as read by the registration gate. */
export interface RegistrationGateEvent {
  状态?: string;
  报名页配置?: string;
  registrationDeadline?: string;
  registrationControl?: { enabled?: boolean; deadline?: string; groupName?: string };
  [key: string]: unknown;
}

export interface RosterRow {
  _id: string;
  姓名?: string;
  学号?: string;
  岗位?: string;
  报名日期?: string;
  报名状态?: string;
  请假状态?: string;
  创建时间?: string;
  participant?: {
    campus?: string;
    certificateStatus?: string;
    coreMemberStatus?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface RosterFilters {
  search?: string;
  position?: string;
  /** One campus or several; an empty selection means no campus constraint. */
  campus?: string | readonly string[];
  certificate?: string;
  core?: string;
  date?: string;
  leave?: string;
  /** 'success' matches both 已确认 and 已签到. */
  status?: string;
  order?: 'asc' | 'desc';
}

export interface NoticeTemplateInput {
  name?: string;
  publishAt?: string;
  date?: string;
  slot?: string;
  location?: string;
  content?: string;
  work?: string;
  benefits?: string;
  requirements?: string;
  capacity?: string | number;
}

/** Hours between two half-hour slots, or null when the pair is not a positive span. */
export declare function serviceDuration(start: string, end: string): number | null;
/** '12月7日 08:00', validated on the calendar rather than the host timezone. */
export declare function noticeRegistrationTime(publishAt: string | null | undefined): string;
/** Replaces the 【报名开始】 line in place, preserving the source newline style. */
export declare function syncNoticeSchedule(
  text: string | null | undefined,
  publishAt: string | null | undefined,
): string;
export declare function noticeTemplate(config: NoticeTemplateInput): string;
export declare function registrationOpen(event: RegistrationGateEvent, now?: number): boolean;
export declare function matchesActivity(
  item: ActivityListRow,
  options?: { mode?: ActivityListMode; category?: string; search?: string },
): boolean;
/** Pending rows stay on top regardless of the creation-time order. */
export declare function filterRoster<T extends RosterRow>(
  rows: readonly T[],
  options?: RosterFilters,
): T[];
export declare function canDecideRegistration(row: RosterRow | null | undefined): boolean;
export declare function hasRegistrationResult(row: RosterRow | null | undefined): boolean;
export declare function selectedPendingIds<T extends RosterRow>(
  rows: readonly T[],
  selected: ReadonlySet<string>,
): string[];
export declare function selectedResultIds<T extends RosterRow>(
  rows: readonly T[],
  selected: ReadonlySet<string>,
): string[];