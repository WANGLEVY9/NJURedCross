/**
 * Seam between the agent task page and the three draft editors.
 *
 * The editors are leaves: native hands them the task, an optional seed draft and
 * a save callback, and reads back a single `isDirty()` predicate. They touch no
 * other task field, so this interface stays deliberately narrow — the page's
 * richer task type is structurally assignable to it.
 *
 * `isDirty` compares serialized form state against the seed, not a touched flag:
 * reverting an edit by hand clears it.
 */

export type AgentMode = 'activity' | 'writing' | 'design';

export type AgentDraft = Record<string, unknown>;

export interface AgentEditorTask {
  id: string;
  mode: AgentMode;
  version: number;
  activityDraft?: AgentDraft | null;
  writingDraft?: AgentDraft | null;
  designDraft?: AgentDraft | null;
}

export interface AgentEditorProps {
  task: AgentEditorTask;
  /** Present only on the conversation branch, where the seed is the accepted draft. */
  initialDraft?: AgentDraft | null;
  onSave: (draft: AgentDraft) => Promise<unknown>;
}

export interface AgentEditorHandle {
  isDirty(): boolean;
}