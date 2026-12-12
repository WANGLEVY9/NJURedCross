'use client';

/**
 * Port of `public/app/portal/closed-activity.js` (25 lines) plus the
 * `withPersonalActivity` wrapper that both public routes apply to it.
 *
 * Public information only: no participant identity, booking controls or records
 * for anonymous visitors. An authenticated visitor additionally gets the
 * account-scoped progress card, exactly as native prepends it to `.stack-5`.
 */
import { dateRange } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Panel } from '@/components/ui/panel';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { shellIcon } from '@/components/shell/icons';
import { ButtonLink } from '@/components/ui/button';
import { ActivityFacts } from './activity-bits';
import { PersonalActivitySlot } from './personal-activity';
import type { DetailEvent } from './event-detail-model';

const ChevronLeftIcon = shellIcon('chevronLeft');
const CalendarIcon = shellIcon('calendar');
const PinIcon = shellIcon('pin');

export function ClosedActivityView({ event }: { event: DetailEvent }) {
  const sessions = event.sessions ?? [];
  return (
    <div className="view ordinary-event-detail closed-activity-detail shell-container">
      <header className="pdetail__hero event-editorial-heading">
        <ButtonLink href="/events" variant="ghost" size="sm" icon={ChevronLeftIcon} className="closed-activity-back">
          返回活动广场
        </ButtonLink>
        <div className="row-3 row-wrap">
          <Badge tone="accent">{event.type || '公益活动'}</Badge>
          <StatusIndicator label={event.status} tone={event.status === '进行中' ? 'info' : 'idle'} />
        </div>
        <h1 className="t-display">{event.name}</h1>
      </header>
      <div className="stack-5">
        <PersonalActivitySlot event={event} />
        <ActivityFacts
          items={[
            {
              label: '活动时间',
              value: dateRange(event.startAt, event.endAt) || event.schedule || '待公布',
              icon: CalendarIcon,
            },
            {
              label: '活动地点',
              value: [event.campus, event.location].filter(Boolean).join(' · ') || '待公布',
              icon: PinIcon,
            },
          ]}
        />
        {event.description ? (
          <section className="event-editorial-copy">
            <h2 className="t-h2">活动介绍</h2>
            <p className="t-prose workflow-copy">{event.description}</p>
          </section>
        ) : null}
        {sessions.length ? (
          <section className="stack-4">
            <h2 className="t-h2">场次安排</h2>
            {sessions.map((session) => (
              <Panel key={session.sessionId}>
                <ActivityFacts
                  items={[
                    { label: '时间', value: dateRange(session.startAt, session.endAt), icon: CalendarIcon },
                    { label: '地点', value: session.location || event.location || '待公布', icon: PinIcon },
                  ]}
                />
              </Panel>
            ))}
          </section>
        ) : null}
      </div>
    </div>
  );
}