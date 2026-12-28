/** The 处理说明 written by the pre-policy Hongyang auto-confirm path. */
export declare const LEGACY_HONGYANG_AUTO_CONFIRM: string;

export interface LeaveEvent {
  状态?: string;
  地点?: string;
  报名日期?: string;
  报名页配置?: string;
  [key: string]: unknown;
}

export interface LeaveRegistration {
  报名状态?: string;
  请假状态?: string;
  处理说明?: string;
  签到行ID?: string;
  签到照片ID?: string;
  [key: string]: unknown;
}

export interface LegacyAutoConfirmRecord {
  blood?: boolean;
  location?: string;
  status?: string;
  reason?: string;
}

export declare function isLegacyHongyangAutoConfirmed(
  event: LeaveEvent | null | undefined,
  row: LeaveRegistration | null | undefined,
): boolean;

export declare function isLegacyHongyangAutoConfirmedRegistration(
  record: LegacyAutoConfirmRecord | null | undefined,
): boolean;

export interface LeavePolicyOptions {
  now?: number;
  hasRecordedEvidence?: boolean;
  reviewLocked?: boolean;
}

export interface LeavePolicy {
  allowed: boolean;
  autoApproved: boolean;
  /** Empty when allowed; otherwise the sentence to show the volunteer. */
  reason: string;
}

export declare function registrationLeavePolicy(
  event: LeaveEvent | null | undefined,
  row: LeaveRegistration,
  options?: LeavePolicyOptions,
): LeavePolicy;