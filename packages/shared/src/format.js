/**
 * format — display formatting, re-exported from the native pure module so the
 * console and the portal never disagree about "today" (all calendar output is
 * Asia/Shanghai).
 *
 * `statusTone` is deliberately absent: it forwards through `./status-tone`,
 * which pairs it with `statusFor`. Two entry points for one mapping would let
 * the tone vocabulary drift.
 */
export {
  activityDateRange,
  activitySchedule,
  bytes,
  date,
  dateRange,
  dateShort,
  dateTime,
  dayOfMonth,
  daysUntil,
  dec,
  fullDateTime,
  initials,
  int,
  maskEmail,
  maskName,
  monthLabel,
  percent,
  pluralise,
  priorityLabel,
  ratio,
  relative,
  shortCode,
  signed,
  text,
  time,
  timeSlot,
  todayISO,
  toDate,
  truncate,
  weekday,
} from '../../../public/app/core/format.js';