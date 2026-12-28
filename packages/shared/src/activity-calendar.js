/**
 * activity-calendar — month/week board projection for approved activities.
 *
 * Shared by the console calendar and the activity workspace's schedule reads:
 * routine programmes (blood drives, recurring duty, long-term posts) belong to
 * their own boards, and a multi-day position becomes one spanning bar rather
 * than seven repeated cards. Both rules live here so the two surfaces agree.
 */
export {
  calendarToday,
  calendarAddDays,
  calendarMonday,
  calendarActivityAllowed,
  calendarEntries,
  calendarActivityName,
  calendarWeekLayout,
} from '../../../public/app/shared/activity-calendar.js';