/**
 * activity-workspace — the console activity workspace's pure semantics.
 *
 * Draft normalisation and validation, region-bound capability evidence, the
 * coarse workspace stage bucket, and the three notice renderers kept for exact
 * recognition of already-saved notices. Re-deriving any of these in React would
 * silently change what a saved draft validates to.
 *
 * Note the two stage vocabularies: `workspaceStage` returns the coarse Chinese
 * bucket ('待审批' covers both 待审核 and 可发布), while `activity-stage`'s
 * `stageLabel` returns the precise status. Capability and colour key off the
 * coarse bucket; the badge text prefers the precise label.
 */
export {
  WORKSPACE_CATEGORIES,
  WORKSPACE_REGIONS,
  WORKSPACE_STAGES,
  isWorkspaceNoticeAuto,
  normalizeWorkspaceDraft,
  syncWorkspaceNotice,
  workspaceCategories,
  workspaceDraftErrors,
  workspaceNotice,
  workspaceNoticeWhileEditing,
  workspaceDraftSessionCount,
  workspacePermissions,
  workspaceResponsibleIds,
  workspaceReviewerIds,
  workspaceStage,
} from '../../../public/app/shared/activity-workspace.js';
export { agentWorkspaceHandoff } from '../../../public/app/shared/agent-activity-handoff.js';