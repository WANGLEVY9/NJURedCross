/**
 * agent-draft-revision — revising an already-saved draft: which fields may be
 * selected, the merge against the saved base, and the audit of a model proposal.
 * The server builds the request with `prepareAgentDraftRevision`; the console
 * previews it with `buildAgentDraftRevision` and checks the answer with
 * `validateAgentDraftRevisionProposal`. Both must agree field for field.
 */
export {
  AGENT_SAVED_DRAFT_KEYS,
  validateAgentRevisionFields,
  savedAgentDraft,
  prepareAgentDraftRevision,
  buildAgentDraftRevision,
  validateAgentDraftRevisionProposal,
} from '../../../public/app/shared/agent-draft-revision.js';