/**
 * Booking-identity completeness. The returned strings are the Chinese field
 * labels shown to the user, in the order the profile form presents them.
 */

/**
 * Field labels still missing, e.g. ['真实姓名', '学号', '急救证'].
 *
 * A verified platform/super admin with no studentId may stand in their email
 * local part — but it still has to pass the 6–20 digit check, so a name-based
 * staff email leaves 学号 missing.
 */
export declare function missingProfileFields(account?: Record<string, unknown>): string[];

export interface ProfileConflictMapping {
  conflictFields?: readonly string[];
}

/**
 * Separates a contact-edit conflict from an identity-matching failure: the two
 * need different wording, and "暂未关联" must not be shown for a real conflict.
 */
export declare function profileConflictMessage(mapping: ProfileConflictMapping): string;