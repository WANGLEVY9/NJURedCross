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
import type { FeedbackResolution } from '@njuredcross/shared/feedback-resolution';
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

export interface FeedbackItem extends FeedbackResolution {
  id: string;
  category: string;
  content: string;
  submittedAt?: string;
  activityId?: string;
  activityName?: string;
  ownerMailStatus?: string;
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
  item: FeedbackResolution;
  notification?: { required?: boolean; ok?: boolean; status?: string };
  message?: string;
}

export function readFeedback(): Promise<FeedbackPayload> {
  return request<FeedbackPayload>('/api/console/feedback');
}

export function patchFeedback(id: string, body: { resolved: boolean; solution?: string; expectedVersion?: string }): Promise<FeedbackPatchResult> {
  return request<FeedbackPatchResult>(`/api/console/feedback/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}
