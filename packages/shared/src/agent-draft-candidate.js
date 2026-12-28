/**
 * agent-draft-candidate — the per-mode draft schema, its coercion and its audit.
 *
 * Normalisation is not cosmetic: unknown fields throw, numbers are coerced from
 * strings, and every missing field becomes '' rather than staying absent. The
 * editors rely on that total shape to diff against the seed.
 */
export {
  AGENT_DRAFT_STEPS,
  normalizeAgentDraftCandidate,
  assessAgentDraftCandidate,
} from '../../../public/app/shared/agent-draft-candidate.js';