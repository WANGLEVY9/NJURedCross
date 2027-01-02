/**
 * warmth-console — the console「温暖连接」vocabulary and submission-view algebra,
 * shared by the birthday and legacy branches.
 *
 * Deliberately separate from `warmth-options`: the portal calls the morning
 * programme「早安晚安同行」while the console calls it「早安晚安」, and merging the
 * two would silently rename one surface.
 */
export {
  ACTIVE_ENROLLMENT_STATUSES,
  FREQUENCY_LABEL,
  PROGRAM_LABEL,
  SUBMISSION_REVIEW_ORDER,
  SUBMISSION_STATS_FIELD_BY_VIEW,
  SUBMISSION_VIEW_BY_STATUS,
  adjustSubmissionStats,
  reviewSelection,
  submissionReviewRank,
  submissionViewOf,
} from '../../../public/app/shared/warmth-console.js';