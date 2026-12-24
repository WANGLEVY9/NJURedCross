/**
 * activity-running — the running-phase roster and hours projections.
 *
 * The activity service workspace and the hours ledger both resolve a participation
 * to exactly one position and read the same preset hours, so the rules stay here.
 */
export {
  canResumeManualHoursDraft,
  manualHoursClosePrompt,
  normalizeTimeRange,
  pendingReviewFirst,
  positionOptionLabel,
  registrationTimeLabel,
  runningHourDefaults,
  runningHours,
  runningParticipants,
  runningPositions,
  runningPresetHours,
} from '../../../public/app/shared/activity-running.js';