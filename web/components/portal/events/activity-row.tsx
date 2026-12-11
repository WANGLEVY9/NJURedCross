'use client';

/**
 * Activity row — port of portal/activity-row.js:8-50 for the plaza list
 * (showDescription:false, so no summary paragraph).
 *
 * Every label comes from the frozen row-label forward, so badge / status /
 * action / date tile / facts stay word-for-word identical with the native page.
 * The Suzhou tag is inline after the last title character and describes the
 * heading; its id is a React useId instead of crypto.randomUUID().
 */
import { useId } from 'react';
import type { RowEvent } from '@njuredcross/shared/activity-row-labels';
import { activityActionLabel, activityBadgeLabel, activityDateTile, activityFactText, activityStatusView } from '@njuredcross/shared/activity-row-labels';
import { activityKind, activityRegion } from '@njuredcross/shared/activity-taxonomy';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { shellIcon } from '@/components/shell/icons';
import { ActivityEmblem } from './activity-emblem';

const ClockIcon = shellIcon('clock');
const PinIcon = shellIcon('pin');
const ListIcon = shellIcon('list');
const ArrowRightIcon = shellIcon('arrowRight');

const text = (value: unknown): string => (value == null ? '' : String(value));

export interface ActivityRowProps {
  event: RowEvent;
  href?: string;
  actionLabel?: string;
  sessionLabel?: string;
  /** `blood` on the aggregated programme entrance. */
  programme?: string;
}

export function ActivityRow({ event, href, actionLabel, sessionLabel, programme }: ActivityRowProps) {
  const regionId = useId();
  const eventId = text(event.eventId);
  const name = text(event.name);
  const category = activityKind(event);
  const tile = activityDateTile(event);
  const status = activityStatusView(event);
  const facts = activityFactText(event, sessionLabel);
  const suzhou = activityRegion(event) === 'suzhou';

  return (
    <article
      className="event-row event-row--category"
      data-flip-key={eventId}
      data-category={category}
      data-programme={programme}
    >
      <div className="event-row__date">
        <ActivityEmblem category={category} />
        <b>{tile.day}</b>
        <span>{tile.month}</span>
      </div>
      <div className="event-row__body">
        <div className="row-2 row-wrap">
          <Badge tone="accent">{activityBadgeLabel(event)}</Badge>
          <StatusIndicator label={status.label} tone={status.tone} live={status.live} />
        </div>
        {suzhou ? (
          <h3 className="t-h3 event-row__heading" aria-label={name} aria-describedby={regionId}>
            {name}
            <span id={regionId} className="event-row__region">
              苏州
            </span>
          </h3>
        ) : (
          <h3 className="t-h3 t-clamp-1">{name}</h3>
        )}
        <div className="event-row__facts">
          <div className="event__fact" data-fact="date">
            <ClockIcon className="ico ico--sm" />
            <span className="event-row__fact-label">日期</span>
            <span>{facts.date}</span>
          </div>
          <div className="event__fact" data-fact="location">
            <PinIcon className="ico ico--sm" />
            <span className="event-row__fact-label">地点</span>
            <span>{facts.location}</span>
          </div>
          <div className="event__fact" data-fact="sessions">
            <ListIcon className="ico ico--sm" />
            <span className="event-row__fact-label">安排</span>
            <span>{facts.sessions}</span>
          </div>
        </div>
      </div>
      <div className="registration-actions event-row__action">
        <ButtonLink href={href || `/events/${encodeURIComponent(eventId)}`} variant="primary" iconAfter={ArrowRightIcon}>
          {activityActionLabel(event, actionLabel)}
        </ButtonLink>
      </div>
    </article>
  );
}