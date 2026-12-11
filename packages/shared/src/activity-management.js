/**
 * activity-management — shared display rules for the activity domain.
 *
 * Roster filtering, registration gates and notice text are read by the activity
 * workspace, the calendar and the ops review queue. No network or storage access.
 */
export {
  ACTIVITY_CENTERS,
  HALF_HOURS,
  canDecideRegistration,
  filterRoster,
  hasRegistrationResult,
  matchesActivity,
  noticeRegistrationTime,
  noticeTemplate,
  registrationOpen,
  selectedPendingIds,
  selectedResultIds,
  serviceDuration,
  syncNoticeSchedule,
} from '../../../public/app/shared/activity-management.js';