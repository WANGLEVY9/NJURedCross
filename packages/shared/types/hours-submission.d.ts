/** Chinese-keyed registration row; only the fields readiness reads are named. */
export interface HoursRegistration {
  _id: string;
  报名状态?: string;
  请假状态?: string;
  [key: string]: unknown;
}

export interface HoursLedgerRow {
  报名行ID?: string;
  状态?: string;
  [key: string]: unknown;
}

export interface HoursSubmission {
  absences?: Record<string, unknown>;
}

export interface HoursReadiness {
  required: HoursRegistration[];
  pending: HoursRegistration[];
  absent: HoursRegistration[];
  complete: number;
}

/** The server additionally verifies every ledger's evidence before accepting. */
export declare function hoursReadiness(
  registrations: HoursRegistration[],
  ledger: HoursLedgerRow[],
  submission?: HoursSubmission,
): HoursReadiness;

export declare function hoursLocked(
  event: { hoursSubmission?: { phase?: string } } | null | undefined,
): boolean;

/** NJUTable-generated shifts keep their existing attendance/review lifecycle. */
export declare function supportsHoursSubmission(
  event: { 报名页配置?: string } | null | undefined,
): boolean;