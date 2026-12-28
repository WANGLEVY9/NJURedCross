/** Running-phase roster and hours projections shared by the workspace and ledger. */

/** Server position row; a grouped project row is never a position. */
export interface RunningEvent {
  _id?: string;
  活动ID?: string;
  报名页配置?: string;
  岗位?: string;
  活动名称?: string;
  报名日期?: string;
  报名时段?: string;
  地点?: string;
  服务时长?: string | number;
  培训时长?: string | number;
  交通时长?: string | number;
  [key: string]: unknown;
}

export interface RunningRegistration {
  _id: string;
  报名ID?: string;
  活动ID?: string;
  报名状态?: string;
  请假状态?: string;
  [key: string]: unknown;
}

export interface RunningLedgerRow {
  报名行ID?: string;
  活动ID?: string;
  服务时长?: string | number;
  培训时长?: string | number;
  交通时长?: string | number;
  [key: string]: unknown;
}

/** A director's first-round decision, keyed by registration row id. */
export interface HoursReviewEntry {
  id: string;
  decision?: string;
  [key: string]: unknown;
}

export interface RunningData {
  events: readonly RunningEvent[];
  registrations: readonly RunningRegistration[];
  ledger: readonly RunningLedgerRow[];
}

export interface RunningParticipant {
  registration: RunningRegistration;
  /** Only a single unambiguous ledger row is attached. */
  entry: RunningLedgerRow | null;
  firstReview: HoursReviewEntry | undefined;
  review: '初审通过' | '初审不通过' | '待初审';
  ambiguous: boolean;
}

export interface RunningHourDefaults {
  serviceHours?: number;
  trainingHours?: number;
  travelHours?: number;
}

export declare function runningPositions<T extends RunningEvent>(data: {
  events: readonly T[];
}): T[];
export declare function canResumeManualHoursDraft(
  positions: readonly { id: string }[],
  draft: { eventId?: string; submitted?: unknown } | null | undefined,
  hasPending?: boolean,
): boolean;
export declare function manualHoursClosePrompt(saved: boolean): {
  title: string;
  description: string;
  confirmLabel: string;
};
/** Position name first: several positions often share one 地点. */
export declare function positionOptionLabel(event: RunningEvent | null | undefined): string;
export declare function registrationTimeLabel(date: unknown, slot: unknown): string;
/** '14:00:00-16:00:00' and '14:00—16:00' become the same string. */
export declare function normalizeTimeRange(text: unknown): string;
export declare function runningParticipants(
  data: RunningData,
  positionId: string,
  entries?: readonly HoursReviewEntry[],
): RunningParticipant[];
export declare function runningHours(entry: RunningLedgerRow | null | undefined): string;
/** Position preset → activity row field → activity-level default. */
export declare function runningHourDefaults(
  event: RunningEvent | null | undefined,
): RunningHourDefaults;
export declare function runningPresetHours(
  defaults: RunningHourDefaults | null | undefined,
): string;
export declare function pendingReviewFirst<T>(
  items: readonly T[],
  decisionOf?: (item: T) => unknown,
): T[];