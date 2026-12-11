/**
 * Per-mode draft schema. Every function throws on an unknown field rather than
 * dropping it, so a caller cannot silently lose part of a model's answer.
 */

import type { AgentMode } from './agent-workflow';

/** Which step of each flow is allowed to carry a candidate draft. */
export declare const AGENT_DRAFT_STEPS: Readonly<Record<AgentMode, string>>;

/** Coerces to the mode's total field set; absent fields become ''. */
export declare function normalizeAgentDraftCandidate(
  mode: AgentMode,
  input: unknown,
): Record<string, unknown>;

export declare function assessAgentDraftCandidate(
  mode: AgentMode,
  input: unknown,
): {
  draft: Record<string, unknown>;
  complete: boolean;
  /** Field name → the Chinese message to show; empty once the draft is complete. */
  issues: Record<string, string>;
};