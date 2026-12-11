/**
 * registration-leave — who may ask for leave, and which legacy rows were
 * auto-confirmed by the Hongyang site before the policy existed.
 *
 * The personal registration view and the authoritative mutation must agree on
 * eligibility, so the predicate forwards rather than being re-derived: the
 * deadline falls back to the activity date at 23:59:59+08:00, and an auto-approved
 * row uses the window end once the activity is 进行中.
 */
export {
  LEGACY_HONGYANG_AUTO_CONFIRM,
  isLegacyHongyangAutoConfirmed,
  isLegacyHongyangAutoConfirmedRegistration,
  registrationLeavePolicy,
} from '../../../public/app/shared/registration-leave.js';