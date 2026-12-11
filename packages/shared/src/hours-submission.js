/**
 * hours-submission — service-hour readiness shared by the private UI and server.
 *
 * The volunteer hours workspace and the finance review read the same readiness
 * projection; the server additionally verifies every ledger's evidence, so this
 * module decides presentation only.
 */
export {
  hoursLocked,
  hoursReadiness,
  supportsHoursSubmission,
} from '../../../public/app/shared/hours-submission.js';