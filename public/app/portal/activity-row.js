import { h, icon } from '../core/dom.js';
import { badge, statusIndicator } from '../ui/primitives.js';
import { registrationActions } from './registration-actions.js';
import {activityKind,activityRegion} from '../shared/activity-taxonomy.js';
import {activityEmblem} from './activity-emblem.js';
import {activityActionLabel,activityBadgeLabel,activityDateTile,activityFactText,activityStatusView} from './activity-row-labels.js';

export function eventRow(event, { href, actionLabel, sessionLabel, showDescription = true } = {}) {
  const category=activityKind(event),emblem=activityEmblem(category);
  const tile=activityDateTile(event),status=activityStatusView(event),facts=activityFactText(event,sessionLabel);
  const region=activityRegion(event)==='suzhou'?h('span',{id:`event-region-${crypto.randomUUID()}`,class:'event-row__region',text:'苏州'}):null;
  const node = h(
    'article',
    {class:'event-row event-row--category',data:{flipKey:event.eventId,category}},
    h(
      'div',
      { class: 'event-row__date' },
      emblem,
      h('b', { text:tile.day }),
      h('span', { text:tile.month }),
    ),
    h(
      'div',
      { class: 'event-row__body' },
      h(
        'div',
        { class: 'row-2 row-wrap' },
        badge(activityBadgeLabel(event), { tone: 'accent' }),
        statusIndicator(status.label, { tone: status.tone, live: status.live }),
      ),
      region
        ?h('h3',{class:'t-h3 event-row__heading',aria:{label:event.name,describedby:region.id}},event.name,region)
        :h('h3', { class: 't-h3 t-clamp-1', text: event.name }),
      h(
        'div',
        { class: 'event-row__facts' },
        h('div', { class: 'event__fact', data: { fact: 'date' } }, icon('clock', 'ico ico--sm'), h('span', { class: 'event-row__fact-label', text: '日期' }), h('span', { text:facts.date })),
        h('div', { class: 'event__fact', data: { fact: 'location' } }, icon('pin', 'ico ico--sm'), h('span', { class: 'event-row__fact-label', text: '地点' }), h('span', { text:facts.location })),
        h('div', { class: 'event__fact', data: { fact: 'sessions' } }, icon('list', 'ico ico--sm'), h('span', { class: 'event-row__fact-label', text: '安排' }), h('span', { text:facts.sessions })),
      ),
    ),
    showDescription && event.description ? h('p', { class: 'event-row__summary', text: event.description }) : null,
    registrationActions({
      className: 'event-row__action',
      label:activityActionLabel(event, actionLabel),
      href: href || `/events/${encodeURIComponent(event.eventId)}`,
    }),
  );
  return node;
}
