/**
 * activity-stage — the single semantic source for the six activity workflow stages.
 *
 * Additive facade: the logic itself still lives in the native ESM module
 * `public/app/shared/activity-stage.js` (pure, DOM-free, request-free) so the 129
 * native Node tests and the Next frontend read exactly the same rules. Nothing is
 * moved or rewritten here; when a native route migrates, the implementation can be
 * relocated into this package and the native module becomes the re-export.
 *
 * STAGE_META is not exported by the native module, so it is *derived* from the
 * native pure functions instead of being copied. That guarantees label/tone/step
 * parity by construction:
 *   draft/approval = warning, ready = accent, registering/running = success,
 *   hours = accent, ended/archived/deleted = neutral.
 *
 * The divergent `data-stage` overrides in activity-workspace-redesign.css
 * (报名中 → info, ready collapsed into warning) must NOT be replicated: this table
 * is authoritative for both surfaces.
 */
import {
  WORKFLOW_STEPS,
  activityStage,
  canEditMeta,
  hasSubmittedHours,
  nextStepHint,
  stageActions,
  stageLabel,
  stageProgress,
  stageSummary,
  stageTone,
} from '../../../public/app/shared/activity-stage.js';

export {
  WORKFLOW_STEPS,
  activityStage,
  canEditMeta,
  hasSubmittedHours,
  nextStepHint,
  stageActions,
  stageLabel,
  stageProgress,
  stageSummary,
  stageTone,
};

/** Every stage id understood by the native resolver, in workflow order. */
export const STAGE_IDS = Object.freeze([
  'draft',
  'approval',
  'ready',
  'registering',
  'running',
  'hours',
  'ended',
  'archived',
  'deleted',
]);

/** Semantic tone vocabulary shared by Badge / StatusIndicator / stage rails. */
export const STAGE_TONES = Object.freeze(['neutral', 'accent', 'success', 'warning', 'error', 'info']);

const stepOf = (stage) => {
  const index = stageProgress(stage).findIndex((step) => step.current);
  return index < 0 ? 0 : index + 1;
};

/** Frozen `{ id: { label, tone, step } }` table derived from the native module. */
export const STAGE_META = Object.freeze(
  Object.fromEntries(
    STAGE_IDS.map((id) => [id, Object.freeze({ label: stageLabel(id), tone: stageTone(id), step: stepOf(id) })]),
  ),
);

/**
 * A live dot is only meaningful while something is actually moving.
 * Mirrors the native rule that `live` is reserved for in-flight states.
 */
export function stageIsLive(stage) {
  return stage === 'registering' || stage === 'running';
}

/** Ready-to-render props for StatusIndicator/Badge, colour + text, never colour alone. */
export function stageStatus(stage) {
  const id = STAGE_META[stage] ? stage : 'draft';
  const meta = STAGE_META[id];
  return { label: meta.label, tone: meta.tone, live: stageIsLive(id), stage: id };
}