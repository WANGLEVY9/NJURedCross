/** Which activities accept an in-place edit, and the patch that edit sends. */

export interface ChangeableEvent {
  状态?: string;
  报名页配置?: string;
  [key: string]: unknown;
}

export interface ActivityChangeValues {
  windowStart?: string;
  windowEnd?: string;
  [key: string]: unknown;
}

export declare function isActivityChangeSupported(event: ChangeableEvent): boolean;
/** Only changed fields survive; an invalid window throws before anything is sent. */
export declare function activityChangePatch(
  event: ChangeableEvent,
  values: ActivityChangeValues,
): Record<string, string>;