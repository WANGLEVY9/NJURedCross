/**
 * activity-responsibility — persisted ownership and leave-review authority.
 *
 * Callers still validate current role evidence; this only reads what is stored.
 */
export { eventResponsibleIds, canReviewActivityLeave } from '../../../public/app/shared/activity-responsibility.js';