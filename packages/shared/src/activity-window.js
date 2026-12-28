/**
 * activity-window — Asia/Shanghai wall-time scheduling arithmetic.
 *
 * Shared by the activity workspace, the calendar and the hours ledger: a position
 * must sit inside its activity regardless of the browser's timezone, so the
 * instant parser and the containment test have one source.
 */
export {
  activityWindow,
  positionWithinActivity,
  shanghaiInstant,
} from '../../../public/app/shared/activity-window.js';