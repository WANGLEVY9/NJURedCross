/** Console「温暖连接」labels and submission-view algebra. Pure. */

/** Console wording — the portal's「早安晚安同行」is a different label set. */
export declare const PROGRAM_LABEL: Readonly<Record<string, string>>;
export declare const FREQUENCY_LABEL: Readonly<Record<string, string>>;

/** Enrolments still in effect; anything else has been withdrawn or rejected. */
export declare const ACTIVE_ENROLLMENT_STATUSES: readonly string[];

/** Undecided submissions sort first; an unknown status sinks below every known one. */
export declare const SUBMISSION_REVIEW_ORDER: Readonly<Record<string, number>>;
export declare function submissionReviewRank(status: string | null | undefined): number;

export type SubmissionView = 'active' | 'revision' | 'approved' | 'rejected';

/** One submission belongs to exactly one view; unrecognised historic statuses land in active. */
export declare const SUBMISSION_VIEW_BY_STATUS: Readonly<Record<string, SubmissionView>>;
export declare function submissionViewOf(row: { status?: string | null } | null | undefined): SubmissionView;

export type SubmissionStatsField = 'pending' | 'returned' | 'approved' | 'rejected';
export declare const SUBMISSION_STATS_FIELD_BY_VIEW: Readonly<Record<SubmissionView, SubmissionStatsField>>;

/**
 * Moves one count between the two views a decision touches, so an incremental
 * review refresh never refetches the whole pool. Decrements clamp at zero and
 * unknown statuses leave the counters untouched. Returns a new object.
 */
export declare function adjustSubmissionStats(
  stats: Partial<Record<SubmissionStatsField, number>> | null | undefined,
  previousStatus: string | null | undefined,
  nextStatus: string | null | undefined,
): Partial<Record<SubmissionStatsField, number>>;

export declare function reviewSelection<Row extends { id: string; status: string }>(
  rows: Row[],
  selectedIds: ReadonlySet<string>,
): { eligible: Row[]; selected: Set<string> };