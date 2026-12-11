/**
 * activity-row-labels — every piece of text an activity row shows.
 *
 * Extracted from the native row builder so the React port renders the same
 * words instead of re-deriving them: the full/waitlist distinction, the
 * flexible-registration phrasing, the registry and closure precedence in the
 * action label, and the long-term date tile. Pure, no DOM.
 */
export {
  activityActionLabel,
  activityBadgeLabel,
  activityDateTile,
  activityFactText,
  activityStatusView,
} from '../../../public/app/portal/activity-row-labels.js';