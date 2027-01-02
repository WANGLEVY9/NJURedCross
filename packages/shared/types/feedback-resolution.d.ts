export interface FeedbackResolution {
  version?: string;
  resolved: boolean;
  status: string;
  resolvedBy?: string;
  resolvedAt?: string;
  solution?: string;
  resolutionMailStatus?: string;
}

export interface FeedbackEdit {
  revision: number;
  patch: FeedbackResolution;
}

export function feedbackMailLabel(status?: string): string;
export function resolutionOf(result: { item: FeedbackResolution }): FeedbackResolution;
export function feedbackItems<T extends { id: string }>(
  payload: { items?: T[]; since: number },
  edits: ReadonlyMap<string, FeedbackEdit>,
): T[];
