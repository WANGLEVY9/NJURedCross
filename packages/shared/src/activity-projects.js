/**
 * activity-projects — project identity and blood-week grouping.
 *
 * The activity list, the calendar, the plaza aggregation and the ops settings all
 * group rows by the same explicit project identity, never by display name.
 */
export {
  activityGroupId,
  activityParentId,
  activityProjectId,
  activityProjectKey,
  activityProjects,
  activitySourceRow,
  bloodWeekEnd,
  bloodWeekKey,
  bloodWeekLabel,
  bloodWeekName,
  bloodWeekStart,
  compatibleStoredActivityGroup,
  legacyActivityRelation,
  legacyBloodMonthKey,
  projectEventGroups,
  projectEvents,
  projectEventsFrom,
  storedActivityGroup,
  weekRowContainingDate,
} from '../../../public/app/shared/activity-projects.js';
