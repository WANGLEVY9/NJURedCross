export type StageId =
  | 'draft'
  | 'approval'
  | 'ready'
  | 'registering'
  | 'running'
  | 'hours'
  | 'ended'
  | 'archived'
  | 'deleted';

export type StageTone = 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'info';

/** Native activity DTO. Keys are the SeaTable column names (Chinese). */
export interface ActivityEvent {
  '状态'?: string;
  '报名页配置'?: string;
  hoursSubmission?: { phase?: string } | null;
  bloodHoursReview?: unknown;
  [key: string]: unknown;
}

export interface HoursLedgerRow {
  '状态'?: string;
  [key: string]: unknown;
}

export interface StageViewer {
  canReview?: boolean;
  isOwner?: boolean;
  superAdmin?: boolean;
  project?: boolean;
  ledger?: HoursLedgerRow[];
}

export interface StageAction {
  id: string;
  label: string;
  intent: string;
  variant: 'primary' | 'secondary';
}

export interface WorkflowStep {
  id: string;
  label: string;
}

export interface StageProgressStep extends WorkflowStep {
  current: boolean;
  done: boolean;
}

export interface StageMeta {
  label: string;
  tone: StageTone;
  step: number;
}

export interface StageStatus {
  label: string;
  tone: StageTone;
  live: boolean;
  stage: StageId;
}

export declare const WORKFLOW_STEPS: readonly WorkflowStep[];
export declare const STAGE_IDS: readonly StageId[];
export declare const STAGE_TONES: readonly StageTone[];
export declare const STAGE_META: Readonly<Record<StageId, StageMeta>>;

export declare function hasSubmittedHours(ledger?: HoursLedgerRow[]): boolean;
export declare function activityStage(event: ActivityEvent | null | undefined, options?: { ledger?: HoursLedgerRow[] }): StageId;
export declare function stageLabel(stage: string): string;
export declare function stageTone(stage: string): StageTone;
export declare function stageProgress(stage: string): StageProgressStep[];
export declare function nextStepHint(stage: string): string;
export declare function stageActions(stage: string, viewer?: StageViewer): StageAction[];
export declare function canEditMeta(event: ActivityEvent | null | undefined, options?: { ledger?: HoursLedgerRow[] }): boolean;
export declare function stageSummary(event: ActivityEvent | null | undefined, options?: { ledger?: HoursLedgerRow[] }): string;
export declare function stageIsLive(stage: string): boolean;
export declare function stageStatus(stage: string): StageStatus;