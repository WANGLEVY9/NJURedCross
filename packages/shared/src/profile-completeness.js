/**
 * profile-completeness — which booking-identity fields an account still lacks.
 *
 * Required booking identity only: membership and permissions never derive from
 * these fields. The shell reminder and the morning signup gate read the same
 * list, so a user is never told "complete your profile" by one surface and
 * "you're ready" by the other.
 */
export {
  missingProfileFields,
  profileConflictMessage,
} from '../../../public/app/shared/profile-completeness.js';