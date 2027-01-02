/** Chinese-keyed server event row; only the fields these helpers read are named. */
export interface WorkspaceEvent {
  状态?: string;
  报名页配置?: string;
  stage?: string;
  region?: string;
  ownerId?: string;
  category?: string;
  responsibleId?: string;
  responsibleIds?: string[];
  [key: string]: unknown;
}

export interface WorkspacePosition {
  id: string;
  name: string;
  date: string;
  start: string;
  end: string;
  campus: string;
  location: string;
  capacity: string;
  serviceHours: string;
  trainingHours: string;
  travelHours: string;
  work: string;
  flexibleCapacity?: string;
}

export interface WorkspaceDraft {
  name: string;
  region: string;
  category: string;
  responsibleId: string;
  description: string;
  bookingMode: string;
  date: string;
  endDate: string;
  start: string;
  end: string;
  deadline: string;
  location: string;
  capacity: string;
  serviceHours: string;
  trainingHours: string;
  travelHours: string;
  work: string;
  notice: string;
  qqGroup: string;
  invitation: string;
  notes: string;
  positions: WorkspacePosition[];
  projectOwnerId?: string;
  reviewerIds?: string[];
  responsibleIds?: string[];
  flexibleCapacity?: string;
  special?: Record<string, unknown>;
}

/** Region-bound roster evidence; capabilities never come from the client alone. */
export interface WorkspaceEvidence {
  actor?: string;
  verified?: boolean;
  active?: boolean;
  region?: string;
  role?: string;
  categories?: string[];
}

export interface WorkspacePermissions {
  view: boolean;
  edit: boolean;
  review: boolean;
  recordHours: boolean;
  reviewHours: boolean;
}

export declare const WORKSPACE_CATEGORIES: readonly string[];
export declare const WORKSPACE_STAGES: readonly string[];
export declare const WORKSPACE_REGIONS: readonly string[];

export declare function workspaceCategories(region?: string): string[];

/** Coarse bucket, or null when the status maps to no workspace stage. */
export declare function workspaceStage(
  event: WorkspaceEvent,
  options?: { hoursSubmitted?: boolean; now?: number },
): string | null;

export declare function workspaceReviewerIds(content: { reviewerIds?: unknown }): string[] | undefined;
export declare function workspaceResponsibleIds(content: {
  responsibleId?: string;
  responsibleIds?: unknown;
}): string[];

/** Throws an Error carrying statusCode 400 and code 'activity_draft_invalid'. */
export declare function normalizeWorkspaceDraft(input: unknown): WorkspaceDraft;
export interface AgentWorkspaceSeed {
  content: WorkspaceDraft;
  label: string;
  limit: number;
  checkLimit: boolean;
}
export declare function agentWorkspaceHandoff(task: unknown): AgentWorkspaceSeed;
export declare function workspaceDraftErrors(input: unknown): string[];

export declare function workspacePermissions(
  event: WorkspaceEvent,
  evidence?: WorkspaceEvidence | null,
): WorkspacePermissions;

export declare function workspaceDraftSessionCount(content: unknown): number;
export declare function workspaceNoticeWhileEditing(content: WorkspaceDraft): string;
export declare function workspaceNotice(
  input: unknown,
  options?: { legacy?: boolean; previous?: boolean },
): string;
export declare function isWorkspaceNoticeAuto(content: { notice?: unknown }): boolean;
export declare function syncWorkspaceNotice(
  previous: { notice?: string },
  next: unknown,
  publishAt?: unknown,
): WorkspaceDraft;