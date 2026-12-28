/**
 * activity-status — public lifecycle predicates.
 *
 * `closedActivityPage` renders with the native `h()` helper and pulls in
 * `ui/select.js`, which touches `window` at import time, so it stays native.
 * The predicate the row's action label depends on lives in a DOM-free module.
 */
export { isClosedActivity } from '../../../public/app/shared/activity-status.js';