/** Retry policy for per-file uploads. Pure: no DOM, no timers, no fetch. */

/** Automatic attempts before the decision is handed back to the user. */
export declare const UPLOAD_AUTO_RETRIES: number;

/** Backoff before each retry, in ms: 2s then 5s, leaving time to switch network. */
export declare const UPLOAD_RETRY_DELAYS: readonly number[];

/**
 * Browser-level deadline for one file: 30 minutes.
 *
 * The source module's prose still says 120s; the exported value and the upload
 * telemetry's duration clamp are both 30 minutes, and that is the contract.
 */
export declare const UPLOAD_TIMEOUT_MS: number;

/** ApiError shape these predicates read; nothing else on the error is consulted. */
export interface UploadFailure {
  status?: number;
  code?: string;
  detail?: { failed?: readonly { code?: string }[] };
}

/**
 * status 0 (dropped/reset/timed out) and 5xx retry; a user abort, 408/413/415/429
 * and every other 4xx never do. A non-object argument is false, not a silent retry.
 */
export declare function isRetryableUploadError(error: UploadFailure | null | undefined): boolean;

/** Clamped to the last delay, so attempt 9 still waits 5s rather than undefined. */
export declare function uploadRetryDelay(attempt: number): number;

/**
 * The bytes are already stored and only the metadata write failed. Retrying
 * would resend the same tens of megabytes and fail again, so the UI must switch
 * from "retry" to "waiting for an administrator to complete the record".
 *
 * True for a top-level `media_metadata_failed` (direct upload) or when *every*
 * entry in `detail.failed` carries it (relayed batch upload).
 */
export declare function isMetadataOnlyFailure(error: UploadFailure | null | undefined): boolean;