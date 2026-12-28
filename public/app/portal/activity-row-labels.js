import { activityKind } from '../shared/activity-taxonomy.js';
import { dutyPerSessionCapacity, registryOpenStatus } from '../shared/special-activity.js';
import { isClosedActivity } from '../shared/activity-status.js';
import * as fmt from '../core/format.js';

/** An uncategorised activity is still a public-good activity, never '未分类'. */
export function activityBadgeLabel(event) {
  const category = activityKind(event);
  return category === '未分类' ? '公益活动' : category;
}

/** Text + tone + live together, so status is never conveyed by colour alone. */
export function activityStatusView(event) {
  if (event.registryType && registryOpenStatus(event.status)) {
    return { label: '报名中', tone: 'success', live: false };
  }
  if (event.status === '报名中') {
    const label = event.statusLabel
      || (event.full
        ? (event.workflowId ? '名额已满' : '名额已满 · 可候补')
        : event.flexibleRegistration
          ? `需求 ${event.capacity} 人 · 可报名`
          : `剩余 ${event.remaining} 个名额`);
    return { label, tone: event.full ? 'warning' : 'success', live: true };
  }
  return { label: event.status, tone: event.status === '进行中' ? 'info' : 'idle', live: false };
}

export function activityActionLabel(event, actionLabel) {
  if (event.registryType) return registryOpenStatus(event.status) ? '查看并登记' : '查看登记记录';
  if (isClosedActivity(event)) return '查看活动';
  if (event.full) return event.workflowId ? '查看活动详情' : '查看名额与候补';
  return actionLabel || '查看并报名';
}

export function activityDateTile(event) {
  const source = event.startAt || event.registrationEnd;
  return {
    day: event.longTerm ? '∞' : fmt.dayOfMonth(source),
    month: event.longTerm ? '长期' : fmt.monthLabel(source) || '待定',
  };
}

export function activityFactText(event, sessionLabel) {
  return {
    date: event.recurringDuty
      ? '每周一至周五 · 长期开放'
      : event.longTerm ? '长期开放' : fmt.activityDateRange(event.startAt, event.endAt),
    location: [event.campus, event.location].filter(Boolean).join(' · ') || '地点待公布',
    sessions: event.recurringDuty
      ? `每日两班 · 每班${dutyPerSessionCapacity(event)}人`
      : event.registryType ? '自主登记' : sessionLabel || `${event.sessions?.length || 1} 个场次`,
  };
}