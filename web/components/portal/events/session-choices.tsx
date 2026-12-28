'use client';

/**
 * Port of `public/app/portal/session-choices.js` (12 lines).
 *
 * Native radios are kept: there is no frozen web Radio primitive, and the
 * ported stylesheet selects `:has(input:checked)` / `:has(input:focus-visible)`,
 * so replacing them with buttons would lose both the keyboard contract and the
 * selected surface. Capacity wording and badge tones are unchanged.
 */
import { dateRange } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import type { DetailEvent, DetailSession } from './event-detail-model';

export function SessionChoices({
  event,
  selectedId,
  onChange,
  name = 'event-session',
}: {
  event: DetailEvent;
  selectedId?: string;
  onChange: (session: DetailSession) => void;
  name?: string;
}) {
  return (
    <fieldset className="session-choices">
      <legend className="field__label">选择场次</legend>
      {event.sessions.map((session) => (
        <label className="session-choice" key={session.sessionId}>
          <input
            type="radio"
            name={name}
            value={session.sessionId}
            checked={session.sessionId === selectedId}
            onChange={() => onChange(session)}
          />
          <span className="session-choice__copy">
            <b>{dateRange(session.startAt, session.endAt)}</b>
            <span>
              {[session.location || event.location || '地点待公布', session.checkinMethod].filter(Boolean).join(' · ')}
            </span>
          </span>
          {session.full ? (
            <Badge tone="warning">已满 · 可候补</Badge>
          ) : (
            <Badge tone="success">{`剩 ${session.remaining}`}</Badge>
          )}
        </label>
      ))}
    </fieldset>
  );
}