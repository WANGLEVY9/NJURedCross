/**
 * The agent step machine. Step order is fixed per mode; a task may only advance
 * through its first unconfirmed step.
 */

export type AgentMode = 'activity' | 'writing' | 'design';

export type AgentStepStatus = 'pending' | 'ready' | 'confirmed';

export type AgentTaskStatus =
  | 'awaiting_input'
  | 'awaiting_confirmation'
  | 'draft_ready';

export interface AgentFlowStep {
  readonly id: string;
  readonly label: string;
}

export interface AgentFlow {
  readonly label: string;
  /** Permission scope the flow belongs to; drives which modes a user may pick. */
  readonly scope: string;
  readonly steps: readonly AgentFlowStep[];
}

export declare const AGENT_FLOWS: Readonly<Record<AgentMode, AgentFlow>>;

export interface AgentStepOutput {
  title: string;
  summary: string;
  items: string[];
  /** Only the mode's draft step may carry one. */
  draft?: Record<string, unknown>;
}

export interface AgentStep {
  id: string;
  label: string;
  status: AgentStepStatus;
  output: AgentStepOutput | null;
}

export interface AgentTask {
  id: string;
  mode: AgentMode;
  brief: string;
  status: AgentTaskStatus;
  createdAt: string;
  updatedAt: string;
  steps: AgentStep[];
}

export declare function createAgentTask(input: {
  id: string;
  mode: AgentMode;
  brief: string;
  now?: string;
}): AgentTask;

/** Throws when the step sequence disagrees with the mode's flow. */
export declare function getActiveAgentStep(task: AgentTask): AgentStep | null;

export declare function stageAgentResult(
  task: AgentTask,
  input: { stepId: string; output: unknown; now?: string },
): AgentTask;

export declare function confirmAgentStep(
  task: AgentTask,
  stepId: string,
  now?: string,
): AgentTask;