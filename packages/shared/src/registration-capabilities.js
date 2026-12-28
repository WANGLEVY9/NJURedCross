/**
 * registration-capabilities — which registration workspace an event presents.
 *
 * The activity domain and the ops/settings domain both branch on the same frozen
 * flag, so the entry decision cannot be re-declared per page. Presentation only:
 * every mutation still goes through server authorization.
 */
export {
  REGISTRATION_CAPABILITIES,
  REGISTRATION_ENTRY_FLAGS,
  registrationCapabilities,
  registrationExperience,
} from '../../../public/app/shared/registration-capabilities.js';