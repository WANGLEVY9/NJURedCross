/**
 * Revising a saved draft. Every function throws rather than guessing: an
 * unconfirmed draft step, an unknown field or a proposal that disagrees with the
 * saved base all stop the request instead of silently rewriting other fields.
 */

import type { AgentMode } from './agent-workflow';

/**
 * Only the members the algebra reads. The console's task record (optional steps,
 * one nullable draft per mode) and the server's workflow task both fit, so the
 * forward needs no adapter between them.
 */
export interface AgentRevisionTask {
  mode: AgentMode;
  steps?: readonly { id: string; status: string }[];
  activityDraft?: Record<string, unknown> | null;
  writingDraft?: Record<string, unknown> | null;
  designDraft?: Record<string, unknown> | null;
}

/** Literal keys, so a caller can index its own record with `KEYS[task.mode]`. */
export declare const AGENT_SAVED_DRAFT_KEYS: {
  readonly activity: 'activityDraft';
  readonly writing: 'writingDraft';
  readonly design: 'designDraft';
};

/** 1-16 distinct names, all inside the mode's editable schema. */
export declare function validateAgentRevisionFields(mode: AgentMode, fields: unknown): string[];

/** The saved draft, reduced to editable fields and re-normalised. */
export declare function savedAgentDraft(task: AgentRevisionTask): Record<string, unknown>;

/**
 * Rewinds a copy of the task to the draft step so the model is asked for a
 * revision; the input task keeps its own progress.
 */
export declare function prepareAgentDraftRevision<T extends AgentRevisionTask>(
  task: T,
  input: { fields: unknown; instruction: unknown },
): T & {
  status: 'awaiting_confirmation';
  draftRevision: { fields: string[]; instruction: string };
};

export interface AgentDraftChange {
  name: string;
  before: unknown;
  after: unknown;
}

export interface AgentDraftRevisionAnalysis {
  fields: string[];
  baseDraft: Record<string, unknown>;
  draft: Record<string, unknown>;
  complete: boolean;
  /** Field name → the Chinese message to show; empty once the draft is complete. */
  issues: Record<string, string>;
  /** Only the selected fields whose value actually moved. */
  changes: AgentDraftChange[];
}

export declare function buildAgentDraftRevision(
  task: AgentRevisionTask,
  input: { fields: unknown; candidate: unknown },
): AgentDraftRevisionAnalysis;

/**
 * Returns a clone of the proposal once its key set, lengths, provider flag and
 * both drafts match a freshly built revision of the same task.
 */
export declare function validateAgentDraftRevisionProposal(
  task: AgentRevisionTask,
  proposal: unknown,
): Record<string, unknown>;