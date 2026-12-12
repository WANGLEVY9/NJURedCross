/**
 * Read contracts for `/workflow-events`.
 *
 * Three native reads drive the page (portal/pages/workflow-events.js:71, :50-51,
 * :118). Every one of them goes through `request()` from `@/lib/api`, which already
 * owns the 12s GET budget, the transient retry and the single `api` telemetry
 * phase — nothing here wraps a read in another timer.
 *
 * Native passes `{fresh: true}` to bypass its in-tab read cache. The web API layer
 * has no cache yet (lib/api.ts:17-21), so every web read is already fresh and the
 * flag has no counterpart; `RequestOptions` does not declare it.
 */
import { isClosedActivity } from '@njuredcross/shared/activity-status';
import { request } from '@/lib/api';
import type { Participant, WishItem } from '@/components/portal/events/activity-bits';
import type { WorkflowEvent, WorkflowRegistration } from '@/components/portal/events/activity-semantics';

export const WORKFLOW_EVENTS_PATH = '/api/public/workflow/events';
export const WORKFLOW_ME_PATH = '/api/portal/workflow/me';
export const WORKFLOW_WISHLIST_PATH = '/api/portal/workflow/wishlist';

/** Stable identity: `?? []` inside a render would break every memo downstream. */
export const NO_EVENTS: readonly WorkflowEvent[] = Object.freeze([]);
export const NO_RECORDS: readonly WorkflowRegistration[] = Object.freeze([]);

export interface WorkflowEventsPayload {
  events: WorkflowEvent[];
}

export interface AttendanceRequest {
  registration_code: string;
  reason?: string;
  status?: string;
}

export interface ServiceProfile {
  serviceHours: number;
  trainingHours: number;
  travelHours: number;
}

export interface MinePayload {
  registrations: WorkflowRegistration[];
  participant?: Participant;
  attendanceRequests?: AttendanceRequest[];
  profile?: ServiceProfile;
}

export interface WishlistPayload {
  wishlist: WishItem[];
}

export interface WishesPayload {
  events: WorkflowEvent[];
  items: WishItem[];
}

/** `response?.result?.status === '报名成功'` is the only confirmed outcome (native :58). */
export interface RegisterResponse {
  result?: { status?: string; [key: string]: unknown };
  [key: string]: unknown;
}

/**
 * The public list, minus special registries and minus closed activities that
 * were never generated into bookable shifts (native :71).
 */
export async function loadWorkflowEvents(): Promise<WorkflowEvent[]> {
  const data = await request<WorkflowEventsPayload>(WORKFLOW_EVENTS_PATH);
  return data.events.filter((event) => !event.registryType && (!isClosedActivity(event) || event.scheduled));
}

/**
 * `readMine` (native :50-51): the account payload plus a best-effort wishlist.
 * A failed wishlist read must not fail the records region, so it degrades to
 * `null` exactly as native's `.catch(() => null)` does.
 */
export async function loadMine(): Promise<{ mine: MinePayload; wishlist: WishItem[] | null }> {
  const [mine, wishes] = await Promise.all([
    request<MinePayload>(WORKFLOW_ME_PATH),
    request<WishlistPayload>(WORKFLOW_WISHLIST_PATH).catch(() => null),
  ]);
  return { mine, wishlist: wishes ? wishes.wishlist : null };
}

/** The wishes region reads the public list again so a cancelled row can name its shift. */
export async function loadWishes(): Promise<WishesPayload> {
  const [events, data] = await Promise.all([
    request<WorkflowEventsPayload>(WORKFLOW_EVENTS_PATH),
    request<WishlistPayload>(WORKFLOW_WISHLIST_PATH),
  ]);
  return { events: events.events, items: data.wishlist };
}

export function wishlistPath(eventId: string): string {
  return `/api/portal/workflow/events/${encodeURIComponent(eventId)}/wishlist`;
}

/** Native :75 interpolates the id raw; encoding it is a no-op for the slug ids the API issues. */
export function registerPath(eventId: string): string {
  return `/api/portal/workflow/events/${encodeURIComponent(eventId)}/register`;
}

export function registrationPath(code: string): string {
  return `/api/portal/workflow/registrations/${encodeURIComponent(code)}`;
}