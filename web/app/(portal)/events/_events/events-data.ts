import { request } from '@/lib/api';
import { PUBLIC_EVENTS, publicReads } from '@/lib/public-reads';
import { timeBrowserPhase } from '@/lib/telemetry';
import { deriveEventsModel, type EventsModel, type EventsPayload } from './events-model';

/** The boot projection must expire with the GET that supplied it. An unbounded
 * second model cache would show pre-write figures even after invalidation. */
export function peekEventsModel(): EventsModel | null {
  const payload = publicReads.peek<EventsPayload>(PUBLIC_EVENTS);
  return payload ? deriveEventsModel(payload) : null;
}

export async function loadEvents({ fresh }: { fresh: boolean }): Promise<EventsModel> {
  const payload = await request<EventsPayload>(PUBLIC_EVENTS, { fresh });
  return timeBrowserPhase('/events', 'render', () => deriveEventsModel(payload));
}
