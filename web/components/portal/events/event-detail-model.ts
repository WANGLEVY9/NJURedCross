/**
 * `/events/[eventId]` data domain — port of `publicApi.event` consumption in
 * portal/pages/event-detail.js:254-262 plus the three redirects that precede it.
 *
 * The projection cache mirrors `_events/events-data.ts`: a warm model paints on
 * the first commit, a revisit revalidates. `request()` already reports the only
 * `api` phase, so nothing here wraps a read in telemetry; the derivation is timed
 * as `render`, and first paint as `paint` by the view.
 */
import { request } from '@/lib/api';
import { timeBrowserPhase } from '@/lib/telemetry';

/** One bookable session of a grouped activity (lib/events/public-workflow.js:94). */
export type DetailSession = {
  sessionId: string;
  startAt?: string;
  endAt?: string | null;
  location?: string;
  capacity?: number;
  remaining?: number;
  full?: boolean;
  registrationOpen?: boolean;
  checkinMethod?: string;
};

/**
 * The public detail projection (server.js:4533-4541 → projectWorkflowEvents).
 * A type alias so it keeps an implicit index signature and stays assignable to
 * the shared `PublicEvent` / `RowEvent` shapes.
 */
export type DetailEvent = {
  eventId: string;
  workflowId?: string;
  name: string;
  type?: string;
  status: string;
  description?: string;
  notice?: string;
  startAt?: string;
  endAt?: string | null;
  schedule?: string;
  registrationEnd?: string | null;
  campus?: string;
  location?: string;
  capacity?: number;
  confirmed?: number;
  pending?: number;
  waitlisted?: number;
  remaining?: number;
  full?: boolean;
  flexibleRegistration?: boolean;
  sessions: DetailSession[];
  registrationMode?: string;
  registrationOpen?: boolean;
  blood?: unknown;
  registryType?: string;
  longTerm?: boolean;
  recurringDuty?: boolean;
  scheduled?: boolean;
  groupId?: string;
  groupName?: string;
  center?: string;
  region?: string;
  feedbackTemplate?: string;
  [key: string]: unknown;
};

export type DetailPayload = {
  event: DetailEvent;
  related?: DetailEvent[];
  emailDomains?: string[];
};

/** `publicApi.register` response (server.js publicRegistration). */
export type RegistrationResult = {
  message?: string;
  registration: {
    code: string;
    eventName: string;
    status: string;
    waitlist?: number;
    sessionStartAt?: string;
    location?: string;
    qrDataUrl: string;
  };
};

const ROUTE = '/events/[eventId]';

const projection = new Map<string, { payload: DetailPayload; visited: boolean }>();

/** Read-only peek, safe during render: it never fetches and never mutates. */
export function peekEventDetail(eventId: string): DetailPayload | null {
  return projection.get(eventId)?.payload ?? null;
}

export async function loadEventDetail(
  eventId: string,
  { fresh }: { fresh: boolean },
): Promise<DetailPayload> {
  const previous = projection.get(eventId);
  const revalidate = fresh || Boolean(previous?.visited);
  if (previous) previous.visited = true;
  if (previous && !revalidate) return previous.payload;
  const payload = await request<DetailPayload>(`/api/public/events/${encodeURIComponent(eventId)}`);
  const model = await timeBrowserPhase(ROUTE, 'render', () => ({
    ...payload,
    event: { ...payload.event, sessions: payload.event.sessions ?? [] },
    related: payload.related ?? [],
  }));
  projection.set(eventId, { payload: model, visited: true });
  return model;
}

/** Native `registrationOpen` for the detail page is the status, not the flag. */
export function detailRegistrationOpen(event: DetailEvent): boolean {
  return event.status === '报名中';
}

/** First non-full session, else the first, else null (event-detail.js:266). */
export function initialSession(event: DetailEvent): DetailSession | null {
  return event.sessions.find((session) => !session.full) || event.sessions[0] || null;
}

/** The drawer's own default: an explicit sessionId wins (event-detail.js:30). */
export function drawerSession(event: DetailEvent, sessionId?: string): DetailSession | null {
  return (
    event.sessions.find((session) => session.sessionId === sessionId) ||
    event.sessions.find((session) => !session.full) ||
    event.sessions[0] ||
    null
  );
}