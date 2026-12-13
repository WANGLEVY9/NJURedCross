'use client';

/**
 * 问题反馈 reads and writes — `feedback.js:181-182, 231-232, 258`.
 *
 * `request()` owns the single `api` timing record, the trace id, the CSRF retry
 * and the GET read budget; nothing here wraps it in another
 * `timeBrowserPhase(..., 'api')` or adds a deadline. The PATCH is a write and
 * native sends it through `performRequest` with no deadline, so it gets none here
 * either.
 */
import { request } from '@/lib/api';

export const FEEDBACK_ROUTE = '/console/feedback';

/** feedback.js:9 — the filter axis and the metric strip are this closed set. */
export const FEEDBACK_CATEGORIES = ['活动', '物资', '内建', '宣传', '其他'] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

/** feedback.js:10-16. */
export const CATEGORY_TONES: Record<string, 'info' | 'warning' | 'success' | 'accent' | 'neutral'> = {
  活动: 'info',
  物资: 'warning',
  内建: 'success',
  宣传: 'accent',
  其他: 'neutral',
};

export interface FeedbackItem {
  id: string;
  category: string;
  content: string;
  submittedAt?: string;
  status: string;
  resolved: boolean;
  resolvedBy?: string;
  resolvedAt?: string;
  activityId?: string;
  activityName?: string;
  ownerMailStatus?: string;
  solution?: string;
  resolutionMailStatus?: string;
  contactEmail?: string;
  contactName?: string;
}

export interface FeedbackPayload {
  ready?: boolean;
  categories?: string[];
  states?: string[];
  truncated?: boolean;
  items?: FeedbackItem[];
}

/** lib/feedback/index.js:603-627 — the PATCH projection native applies in place. */
export interface FeedbackPatchResult {
  item: {
    resolved: boolean;
    status: string;
    resolvedBy?: string;
    resolvedAt?: string;
    solution?: string;
    resolutionMailStatus?: string;
  };
  notification?: { required?: boolean; ok?: boolean; status?: string };
  message?: string;
}

export type FeedbackResolution = FeedbackPatchResult['item'];

export function readFeedback(): Promise<FeedbackPayload> {
  return request<FeedbackPayload>('/api/console/feedback');
}

export function patchFeedback(id: string, body: { resolved: boolean; solution?: string }): Promise<FeedbackPatchResult> {
  return request<FeedbackPatchResult>(`/api/console/feedback/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

/** feedback.js:135-144 — the six fields a resolution write replaces. */
export function resolutionOf(result: FeedbackPatchResult): FeedbackResolution {
  return {
    resolved: result.item.resolved,
    status: result.item.status,
    resolvedBy: result.item.resolvedBy || '',
    resolvedAt: result.item.resolvedAt || '',
    solution: result.item.solution || '',
    resolutionMailStatus: result.item.resolutionMailStatus || '',
  };
}

/** feedback.js:235-244 — reopening clears the whole resolution, not just the flag. */
export const REOPENED: FeedbackResolution = {
  resolved: false,
  status: '待解决',
  resolvedBy: '',
  resolvedAt: '',
  solution: '',
  resolutionMailStatus: '',
};
