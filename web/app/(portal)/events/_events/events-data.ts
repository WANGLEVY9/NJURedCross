/**
 * First-load projection for `/events` — the observable half of the native
 * two-phase boot (events.js:229-234): a cached projection paints immediately,
 * the first mount consumes it, and only a revisit revalidates.
 *
 * Spec G3 records that `lib/api.ts` exposes neither `peekPublicResponse` nor a
 * `fresh` option, and that file is shared/frozen, so the projection lives here
 * in the page's own domain. It stores the derived model rather than the raw
 * payload so a cache hit needs no render-phase work at all.
 *
 * No read deadline is invented here (spec G4): `request()` already reports
 * success / http / network / timeout through the unified telemetry entry.
 */
import { request } from '@/lib/api';
import { timeBrowserPhase } from '@/lib/telemetry';
import { deriveEventsModel, type EventsModel, type EventsPayload } from './events-model';

const ROUTE = '/events';
const ENDPOINT = '/api/public/events';

const projection: { model: EventsModel | null; visited: boolean } = { model: null, visited: false };

/** Read-only peek, safe during render: it never derives and never mutates. */
export function peekEventsModel(): EventsModel | null {
  return projection.model;
}

/** Stable identity: `useAsyncRegion` keeps the latest loader in a ref. */
export async function loadEvents({ fresh }: { fresh: boolean }): Promise<EventsModel> {
  const previous = projection.model;
  const revisited = projection.visited;
  projection.visited = true;
  const revalidate = fresh || (Boolean(previous) && revisited);
  // A first mount consumes the projection already on screen; a route return
  // (region.reload) always goes back to the service.
  if (previous && !revalidate) return previous;
  const payload = await request<EventsPayload>(ENDPOINT);
  const model = await timeBrowserPhase(ROUTE, 'render', () => deriveEventsModel(payload));
  projection.model = model;
  return model;
}