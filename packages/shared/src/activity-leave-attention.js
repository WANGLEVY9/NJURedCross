/**
 * activity-leave-attention — leave work counted from an already scoped detail.
 *
 * Reads runningPositions from activity-running (already forwarded), so no extra
 * request is needed to badge a position with pending leave.
 */
export { positionLeaveSummary } from '../../../public/app/shared/activity-leave-attention.js';