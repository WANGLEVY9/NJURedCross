/**
 * materials-model — the pure logic behind the inventory forms and the borrowing
 * queue. Quantities, thresholds and overdue days stay server-owned; this module
 * only covers what the browser must decide before it submits.
 *
 * `application.returnProgress` is a server string ('unverified', 'partial', …).
 * The function of the same name returns a numeric quadruple. They are not
 * interchangeable.
 */
export {
  MOVEMENT_REASONS,
  applicationActions,
  csvCell,
  flowsCsv,
  integerInput,
  inventoryLifecycleEnabled,
  inventoryOperationAllowed,
  movementApplications,
  returnPreview,
  returnProgress,
} from '../../../public/app/console/materials-model.js';