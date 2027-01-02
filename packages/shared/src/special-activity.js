/**
 * special-activity — activity rows and schedule draft controls.
 *
 * `dutyPerSessionCapacity` walks sessions backwards and, for a recurring duty
 * card, prefers shifts a visitor can still register for; a grouped card can
 * contain closed historical weeks. Re-deriving that in the React port would
 * silently change the advertised capacity, so it forwards.
 *
 * The normalisers stay out: they belong to the console write paths.
 */
export {
  DUTY_CAPACITY,
  DUTY_NAME,
  SCHEDULE_ACTIVITY_NAMES,
  isManagedDutyContent,
  newSchedulePeriod,
  newSchedulePlace,
  scheduleMonth,
  scheduleType,
  validServiceDate,
  REGISTRY_HOURS,
  dutyPerSessionCapacity,
  registryHours,
  registryOpenStatus,
} from '../../../public/app/shared/special-activity.js';