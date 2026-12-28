/**
 * agent-workflow — the three preparation flows and the step state machine.
 *
 * A task advances one step at a time: only the first unconfirmed step may receive
 * a result, and only a `ready` step may be confirmed. The server enforces the same
 * rule, so a page that lets the user confirm ahead of the active step gets a
 * rejection it cannot explain.
 */
export {
  AGENT_FLOWS,
  createAgentTask,
  getActiveAgentStep,
  stageAgentResult,
  confirmAgentStep,
} from '../../../public/app/shared/agent-workflow.js';