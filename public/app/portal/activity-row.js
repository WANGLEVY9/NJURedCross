import { dutyPerSessionCapacity, registryOpenStatus } from '../shared/special-activity.js';
import { h, icon } from '../core/dom.js';
import { statusIndicator } from '../ui/primitives.js';
import { registrationActions } from './registration-actions.js';
import { isClosedActivity } from './closed-activity.js';
import { activityDateRange } from '../core/format.js';
import { activityKind, activityRegion } from '../shared/activity-taxonomy.js';

function fact(key, label, iconName, value) {
  return h('div', { class: 'event-row__fact', data: { fact: key } },
    icon(iconName, 'ico ico--sm'), h('span', { class: 'sr-only', text: label }), h('span', { text: value }));
}

export function eventRow(event, { href, actionLabel, sessionLabel, showDescription = true } = {}) {
  const category = activityKind(event);
  const open = event.registrationOpen !== false
    && (event.registryType ? registryOpenStatus(event.status) : event.status === '报名中');
  const full = open && !event.registryType && event.full;
  const waitingList = full && !event.workflowId;
  const status = event.statusLabel
    || (full ? '名额已满' : open ? '报名中' : event.status === '报名中' ? '报名暂未开放' : event.status)
    || '状态待更新';
  const tone = full ? 'warning' : open ? 'success' : event.status === '进行中' ? 'info' : 'idle';
  const sessions = event.sessions?.length;
  const arrangement = event.recurringDuty ? `每日两班 · 每班${dutyPerSessionCapacity(event)}人`
    : event.registryType ? '自主登记'
    : sessionLabel || (sessions ? `${sessions} 个场次` : event.scheduled ? '按班次参与' : '');
  const seats = waitingList ? '可申请候补'
    : !open || full || event.registryType || event.statusLabel ? ''
    : event.flexibleRegistration && Number.isFinite(event.capacity) ? `需求 ${event.capacity} 人`
    : Number.isFinite(event.remaining) ? `剩余 ${event.remaining} 个名额` : '';
  const label = event.registryType ? (open ? '查看并登记' : '查看登记记录')
    : waitingList ? '查看名额与候补'
    : isClosedActivity(event) ? '查看活动'
    : full || !open ? '查看活动详情'
    : actionLabel || '查看并报名';
  const region = activityRegion(event) === 'suzhou'
    ? h('span', { id: `event-region-${crypto.randomUUID()}`, class: 'event-row__region', text: '苏州' }) : null;
  const date = event.recurringDuty ? '每周一至周五 · 长期开放'
    : event.longTerm ? '长期开放' : activityDateRange(event.startAt, event.endAt);
  const location = [event.campus, event.location].filter(Boolean).join(' · ') || '地点待公布';

  return h('article', { class: 'event-row event-row--editorial', data: { flipKey: event.eventId, category } },
    h('div', { class: 'event-row__meta' },
      h('span', { class: 'event-row__category', text: category === '未分类' ? '公益活动' : category }),
      statusIndicator(status, { tone })),
    h('div', { class: 'event-row__body' },
      h('h3', { class: 'event-row__heading', aria: region ? { label: event.name, describedby: region.id } : {} }, event.name, region),
      h('div', { class: 'event-row__facts' },
        fact('date', '活动时间', 'calendar', date),
        fact('location', '活动地点', 'pin', location),
        arrangement ? fact('sessions', '参与安排', 'list', arrangement) : null),
      showDescription && event.description ? h('p', { class: 'event-row__summary', text: event.description }) : null),
    h('footer', { class: 'event-row__footer' },
      seats ? h('span', { class: 'event-row__seats', text: seats }) : null,
      registrationActions({
        className: 'event-row__action',
        label,
        variant: open && !full && !event.longTerm && !event.registryType ? 'primary' : 'secondary',
        href: href || `/events/${encodeURIComponent(event.eventId)}`,
      })));
}
