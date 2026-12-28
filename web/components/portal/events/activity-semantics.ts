/**
 * Local ports of native pure helpers that `packages/shared` does not forward.
 *
 * Every function below is a line-for-line port of the named native module; the
 * handoff lists each one as 「需要主代理新增转发」 so this file can be deleted
 * once the forwards exist. Nothing here re-derives business rules: capacity,
 * eligibility and permissions stay server-owned, exactly as in native.
 *
 *  - portal/blood-status.js            → bloodSlotState
 *  - portal/registration-presentation.js → registrationPresentation
 *  - shared/registration-outcome.js    → registrationOutcome
 *  - portal/workflow-links.js          → workflowGroupFor / workflowEventPath
 *  - portal/blood-calendar.js:7-8      → weekStart / shiftDay
 *  - shared/position-access.js         → canViewPositionRoster
 *  - shared/special-activity.js:44     → PROVINCE_SERVICE_LOCATIONS
 *
 * The only deliberate change is the tone vocabulary: native Badge accepts
 * `danger`, the frozen web Badge does not, so `danger` maps to `error`.
 */
import type { BadgeTone } from '@/components/ui/badge';
import type { SessionState } from '@/lib/api';

/** Native `danger` has no web Badge equivalent; every other tone is shared. */
export function badgeTone(tone: string | null | undefined): BadgeTone {
  if (tone === 'danger' || tone === 'error') return 'error';
  if (tone === 'success' || tone === 'warning' || tone === 'info' || tone === 'accent') return tone;
  return 'neutral';
}

export interface WorkflowEvent {
  id: string;
  name: string;
  status: string;
  registryType?: string;
  longTerm?: boolean;
  registrationOpen: boolean;
  date: string;
  slot: string;
  position: string;
  scheduled?: boolean;
  recurringDuty?: boolean;
  location: string;
  capacity: number;
  recommended: number | null;
  remaining: number;
  quotaMode: 'review' | null;
  flexibleRegistration?: boolean;
  full: boolean;
  work: string;
  notice: string;
  blood: unknown;
  parentEventId?: string | null;
  ordinary?: {
    groupId?: string;
    start?: string;
    end?: string;
    campus?: string;
    hoursPending?: boolean;
    registrationMode?: string;
    cancelMode?: string;
    parentEventId?: string | null;
    registrationEnd?: string | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface WorkflowRegistration {
  eventId: string;
  code: string;
  date: string;
  slot: string;
  position: string;
  status: string;
  entryStatus?: string;
  hours?: {
    label?: string;
    tone?: string;
    code?: string;
    summarySynced?: boolean;
    profileSynced?: boolean;
    attendanceConfirmed?: boolean;
    hours?: { serviceHours: number; trainingHours: number; travelHours: number };
    [key: string]: unknown;
  } | null;
  category?: string;
  region?: string;
  tableHours?: number | null;
  remark?: string;
  notes?: string;
  result?: string;
  leaveStatus?: string;
  leaveAllowed?: boolean;
  reason?: string;
  leaveReason?: string;
  absence?: string;
  weekArchived?: boolean;
  attendanceOpen?: boolean;
  attendanceSubmitted?: boolean;
  eventName: string;
  location: string;
  eventStatus: string;
  stopReason?: string;
  blood?: boolean;
  ordinary?: unknown;
  [key: string]: unknown;
}

/* ---------------------------------------------------------- blood-status.js */

export type BloodSlotKey = 'attended' | 'confirmed' | 'pending' | 'closed' | 'full' | 'available';

export interface BloodSlotState {
  key: BloodSlotKey;
  label: string;
  icon: string;
  own?: WorkflowRegistration;
}

/** Display-only states; capacity and permissions remain server controlled. */
export function bloodSlotState(
  event: { id: string; scheduled?: boolean; recurringDuty?: boolean; registrationOpen?: boolean; remaining?: number; capacity?: number },
  registrations: readonly WorkflowRegistration[] = [],
): BloodSlotState {
  const own = registrations.find(
    (record) => record.eventId === event.id && ['待筛选', '已确认', '已签到'].includes(record.status),
  );
  if (own) {
    if (own.status === '已签到') return { key: 'attended', label: '我的 · 已签到', icon: 'check', own };
    if (own.status === '已确认') return { key: 'confirmed', label: '我的 · 报名成功', icon: 'check', own };
    return { key: 'pending', label: '我的 · 待审核', icon: 'clock', own };
  }
  if ((event.scheduled || event.recurringDuty) && event.registrationOpen === false) {
    return { key: 'closed', label: '报名已截止', icon: 'lock' };
  }
  if (Number(event.remaining ?? event.capacity) <= 0) return { key: 'full', label: '已报满', icon: 'lock' };
  return { key: 'available', label: '可报名', icon: 'calendar' };
}

/* ------------------------------------------- registration-presentation.js */

export interface RegistrationStep {
  text: string;
  done: boolean;
  current: boolean;
}

export interface RegistrationPresentation {
  label: string;
  tone: BadgeTone;
  symbol: string;
  hint: string;
  steps: RegistrationStep[];
}

/** Presentation only: permissions and mutation eligibility remain server-owned. */
export function registrationPresentation(record: WorkflowRegistration): RegistrationPresentation {
  const confirmed = ['已确认', '已签到'].includes(record.status);
  const checked = record.status === '已签到' || record.hours?.attendanceConfirmed === true;
  const entered = record.hours ? record.hours.summarySynced === true : record.entryStatus === '网站已入账';
  const stopped =
    record.result === '报名失败' ||
    record.eventStatus === '停点' ||
    record.eventStatus === '已结束' ||
    ['待审批', '已批准'].includes(record.leaveStatus ?? '') ||
    record.status === '已请假';
  let label = '待审核';
  let tone = 'warning';
  let symbol = 'clock';
  let hint = '报名待审核。';
  if (record.result === '报名失败') {
    label = '报名未通过';
    tone = 'danger';
    symbol = 'info';
    hint = '报名未通过。';
  } else if (entered) {
    label = '时长已入账';
    tone = 'success';
    symbol = 'check';
    hint = '时长已入账。';
  } else if (checked) {
    label = '签到已核验';
    tone = 'success';
    symbol = 'check';
    hint = '签到已核验。';
  } else if (record.attendanceSubmitted) {
    label = '签到待核验';
    tone = 'info';
    hint = '签到待核验。';
  } else if (confirmed) {
    label = '报名成功';
    tone = 'success';
    symbol = 'check';
    hint = '报名成功。';
  }
  if (record.blood && record.attendanceOpen && confirmed && !record.attendanceSubmitted && !checked) {
    label = '待补签到';
    tone = 'warning';
    symbol = 'camera';
    hint = '结束后仍可补传签到凭证。';
  }
  if (record.eventStatus === '已结束' && !record.attendanceOpen && !checked && !entered) {
    label = '活动已结束';
    tone = 'neutral';
    symbol = 'calendar';
    hint = '活动已结束。';
  }
  if (record.eventStatus === '停点') {
    label = '班次已停点';
    tone = 'warning';
    symbol = 'info';
    hint = '班次已停点。';
  }
  if (record.status === '已请假') {
    label = '已请假';
    tone = 'neutral';
    symbol = 'calendar';
    hint = '已请假。';
  } else if (record.leaveStatus) {
    hint = `请假${record.leaveStatus}。`;
  }
  const hours = record.hours;
  if (
    hours &&
    (hours.hours ||
      hours.attendanceConfirmed ||
      ['conflict', 'rejected', 'initial_rejected', 'revision_pending'].includes(hours.code ?? ''))
  ) {
    label = hours.label ?? label;
    tone = hours.tone ?? tone;
    symbol = hours.profileSynced ? 'check' : 'clock';
    hint = hours.hours
      ? `核定志愿时长 ${hours.hours.serviceHours} 小时；培训 ${hours.hours.trainingHours}、交通 ${hours.hours.travelHours} 另列。${hours.profileSynced ? '个人主页已更新。' : ''}`
      : (hours.label ?? hint);
  }
  if (record.absence) {
    label = '未到场';
    tone = 'neutral';
    symbol = 'info';
    hint = '未到场：' + record.absence;
  }
  const completed = [true, confirmed, checked, entered];
  const current = stopped || entered ? -1 : completed.findIndex((done) => !done);
  return {
    label,
    tone: badgeTone(tone),
    symbol,
    hint,
    steps: ['提交审核', '报名确认', hours?.attendanceConfirmed ? '到场确认' : '签到核验', '时长入账'].map(
      (text, index) => ({ text, done: completed[index], current: index === current }),
    ),
  };
}

/* ------------------------------------------------- registration-outcome.js */

export interface RegistrationOutcome {
  label: string;
  next: string;
}

/** Derive the displayed conclusion and next step together from the same state. */
export function registrationOutcome(row: { status?: string; result?: string }): RegistrationOutcome {
  const status = row.status ?? '';
  if (['候补', '已候补', '候补中'].includes(status)) return { label: '候补中', next: '请等待递补通知，留意报名邮箱。' };
  if (['已确认', '已签到'].includes(status)) {
    return { label: '报名成功', next: '请按活动安排参加，时长审核进度会在此更新。' };
  }
  if (status === '未入选' || row.result === '报名失败') {
    return { label: '报名未通过', next: '本次未通过，可查看原因或选择其他活动。' };
  }
  if (['已请假', '已取消'].includes(status)) return { label: status, next: '本次参与已取消。' };
  return { label: row.result || status || '处理中', next: '报名结果处理中，请留意后续通知。' };
}

/* ------------------------------------------------------- workflow-links.js */

/** Resolve parent deep links using only already-public child sessions. */
export function workflowGroupFor(
  events: readonly WorkflowEvent[],
  eventId: string | null,
  selectedId: string | null,
): string | undefined {
  return events.find(
    (e) => e.id === eventId || e.id === selectedId || (Boolean(eventId) && e.parentEventId === eventId),
  )?.ordinary?.groupId;
}

/** Keep blood booking in its weekly calendar, including across authentication. */
export function workflowEventPath(event: { id: string; blood?: unknown }, week?: string | null): string {
  const query = new URLSearchParams();
  if (event.blood) {
    query.set('type', 'blood');
    query.set('slot', event.id);
    if (week) query.set('week', week);
  } else {
    query.set('event', event.id);
  }
  return `/workflow-events?${query}`;
}

/* ------------------------------------------------- blood-calendar.js:7-8 */

/** Monday of the ISO week containing `date`, computed in UTC as native does. */
export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export function shiftDay(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** Beijing calendar day, the same expression native uses for "today". */
export function beijingToday(now: number): string {
  return new Date(now + 8 * 3600000).toISOString().slice(0, 10);
}

/* ------------------------------------------------------ position-access.js */

/** Mirrors the events module visibility; the server independently authorizes every read. */
export function canViewPositionRoster(session: SessionState | null | undefined): boolean {
  const user = session?.user;
  return (
    session?.authenticated === true &&
    user?.consoleAccess === true &&
    (user.role === 'super_admin' ||
      (user.role === 'platform_admin' && Array.isArray(user.permissions) && user.permissions.includes('events')))
  );
}

/* ---------------------------------------------------- special-activity.js */

/** Not forwarded by `@njuredcross/shared/special-activity`; native line 44. */
export const PROVINCE_SERVICE_LOCATIONS: readonly string[] = Object.freeze([
  '大洋百货献血车',
  '鼓楼广场献血车',
  '大行宫献血车',
  '浮桥献血车',
]);