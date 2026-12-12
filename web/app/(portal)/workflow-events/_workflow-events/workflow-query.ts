/**
 * URL-addressable state for `/workflow-events`.
 *
 * Native reads seven parameters (portal/pages/workflow-events.js:43-45, :94) and
 * writes three of them back through `patchQuery` (core/router.js:213-224):
 *   event / slot   the deep-linked activity and the chosen shift
 *   type           `blood` keeps the booking calendar in blood mode
 *   view           `records` renders the records-only page
 *   week           the calendar week, only honoured when it is a full ISO date
 *   registration   a registration code, only meaningful together with view=records
 *   records        `history` | `active`, the records-only classification
 *
 * `patchWorkflowQuery` is the line-for-line `patchQuery` contract: an empty,
 * null or undefined value deletes the key, anything else sets it, and the write
 * is a `history.replaceState` — never pushState, never a Next navigation, so a
 * background refresh cannot rewrite the entry the user is looking at.
 */
import { workflowEventPath } from '@/components/portal/events/activity-semantics';

export interface WorkflowQuery {
  eventId: string;
  slot: string;
  bloodOnly: boolean;
  recordsOnly: boolean;
  /** Empty unless the parameter is a complete `YYYY-MM-DD` (native :45). */
  week: string;
  /**
   * The raw parameter. The pageHead title test is `bloodOnly || week` on the
   * *unvalidated* value (native :130), so `?week=soon` still names the blood
   * calendar even though the calendar itself ignores the week.
   */
  weekParam: string;
  registration: string;
  records: 'active' | 'history';
  /** `query.has('records')`: an explicit choice outranks the auto-pick. */
  recordsChosen: boolean;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function readWorkflowQuery(search: string): WorkflowQuery {
  const query = new URLSearchParams(search);
  const week = query.get('week') || '';
  return {
    eventId: query.get('event') || '',
    slot: query.get('slot') || '',
    bloodOnly: query.get('type') === 'blood',
    recordsOnly: query.get('view') === 'records',
    week: ISO_DATE.test(week) ? week : '',
    weekParam: week,
    registration: query.get('registration') || '',
    records: query.get('records') === 'history' ? 'history' : 'active',
    recordsChosen: query.has('records'),
  };
}

export function patchWorkflowQuery(patch: Record<string, string | null | undefined>): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  }
  window.history.replaceState(window.history.state, '', url.pathname + (url.search || ''));
}

/**
 * Native `loginPath` (workflow-events.js:46): the `next` parameter is the
 * canonical path of the shift being booked, not the current URL, so a blood
 * deep link returns to the same week of the same calendar after sign-in.
 */
export function loginPathFor(event: { id: string; blood?: unknown }, week: string): string {
  return `/login?next=${encodeURIComponent(workflowEventPath(event, week))}`;
}