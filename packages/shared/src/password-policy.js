/**
 * password-policy — the credential and registration-identity rules.
 *
 * The server enforces these same rules, so a page that re-implements them
 * either rejects a password the server would accept or shows a hint that
 * disagrees with the rejection message. Existing passwords stay valid for
 * sign-in; the policy only governs setting a new one.
 */
export {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  PASSWORD_HINT,
  isVerificationInputError,
  passwordPolicyError,
  realNameError,
  registrationProfileError,
} from '../../../public/app/core/password-policy.js';