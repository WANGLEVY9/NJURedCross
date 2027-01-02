/**
 * Credential and registration-identity policy. Every error function returns
 * the Chinese message to show, or '' when the value passes.
 */

export declare const MIN_PASSWORD_LENGTH: number;
export declare const MAX_PASSWORD_LENGTH: number;
export declare const PASSWORD_HINT: string;

/** Requires upper, lower, digit and a non-alphanumeric symbol; rejects control characters. */
export declare function isVerificationInputError(path: string, code: unknown): boolean;
export declare function passwordPolicyError(password: unknown): string;

export declare function realNameError(realName: unknown): string;

/** Name first, then the 6–20 digit student id; returns the first failure only. */
export declare function registrationProfileError(realName: unknown, studentId: unknown): string;