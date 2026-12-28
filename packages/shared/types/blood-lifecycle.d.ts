/** Generated blood-drive shifts, week archiving and the attendance window. */

export interface BloodEvent {
  状态?: string;
  报名页配置?: string;
  [key: string]: unknown;
}

export interface BloodConfig {
  source?: { kind?: string };
  blood?: { start?: string };
  bloodWeekArchive?: unknown;
  workspaceRemoval?: unknown;
  runningReview?: { status?: string };
  [key: string]: unknown;
}

export interface HistoricalRecord {
  blood?: boolean;
  weekArchived?: boolean;
  eventStatus?: string;
  status?: string;
  attendanceOpen?: boolean;
  attendanceSubmitted?: boolean;
  leaveStatus?: string;
}

export declare function bloodConfig(event: BloodEvent | null | undefined): BloodConfig;
export declare function generatedBlood(event: BloodEvent | null | undefined): boolean;
export declare function bloodWeekArchived(event: BloodEvent | null | undefined): boolean;
/** Source shifts may finish before attendance evidence is available. */
export declare function bloodAttendanceOpen(
  event: BloodEvent | null | undefined,
  events: readonly BloodEvent[],
  now?: number,
): boolean;
/** A confirmed row whose check-in window is still open stays out of history. */
export declare function registrationIsHistorical(record: HistoricalRecord): boolean;