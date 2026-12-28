/**
 * schedule-board-layout — the recurring-duty matrix shared by blood shifts and
 * special weekly schedules.
 *
 * Both the activity calendar and the special-activity registry render the same
 * day/location/period matrix, so the layout projection stays in one place.
 */
export {
  scheduleBoardLayout,
  scheduledSession,
} from '../../../public/app/shared/schedule-board-layout.js';