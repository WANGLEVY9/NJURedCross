/** Resolve parent deep links using only already-public child sessions. */
export function workflowGroupFor(events,eventId,selectedId){
  return events.find(e=>e.id===eventId||e.id===selectedId||Boolean(eventId)&&e.parentEventId===eventId)?.ordinary?.groupId;
}
/** Keep blood booking in its weekly calendar, including across authentication. */
export function workflowEventPath(event, week) {
  const query = new URLSearchParams();
  if (event.blood) {
    query.set('type', 'blood');
    query.set('slot', event.id);
    if (week) query.set('week', week);
  } else query.set('event', event.id);
  return `/workflow-events?${query}`;
}

/** Only a linked schedule may choose its first open shift. On the records page,
 * an unrelated public schedule must never filter the caller's registrations. */
export function workflowShiftFallback(events, eventId, selectedId, recordsOnly) {
  if (recordsOnly || !eventId || selectedId !== eventId) return undefined;
  if (!events.some(event => event.scheduled)) return undefined;
  if (events.find(event => event.id === selectedId)?.registrationOpen) return undefined;
  return events.find(event => event.registrationOpen)?.id;
}
