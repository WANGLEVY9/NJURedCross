'use client';

/**
 * Ordinary (non-blood) session chooser — port of
 * `public/app/portal/ordinary-sessions.js` (47 lines).
 *
 * The date strip is a local radiogroup rather than the frozen `Segmented`:
 * native replaces each segmented button's children with three lines of rich
 * content (date, weekday, availability — :17-22), and `SegmentedItem.label` is a
 * plain string. The ARIA contract is identical (`role="radiogroup"` /
 * `role="radio"` + `aria-checked`, roving tabindex, Arrow/Home/End), which is also
 * what `focusSessionChoices` queries (activity-bits.tsx:300). Custom radiogroups
 * are an established house pattern (components/ui/theme-picker.tsx:49).
 *
 * Kept verbatim: the venue grouping and its sort key (:29-30), the four slot
 * states and their labels (:35-36), the capacity wording (:40), the badge tone
 * and glyph (:41), the unified cutoff line (:23, :26) and both head sentences
 * (:25). Selecting a date keeps the detail inside the visible date without
 * stealing keyboard focus (:12-14).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { timeSlot } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { shellIcon } from '@/components/shell/icons';
import type { WorkflowEvent, WorkflowRegistration } from '@/components/portal/events/activity-semantics';

const PinIcon = shellIcon('pin');
const ClockIcon = shellIcon('clock');
const CheckIcon = shellIcon('check');
const HeartIcon = shellIcon('heart');
const LockIcon = shellIcon('lock');
const CalendarIcon = shellIcon('calendar');
const ChevronRightIcon = shellIcon('chevronRight');

const SLOT_BADGE_ICONS: Record<string, LucideIcon> = {
  registered: CheckIcon,
  full: HeartIcon,
  closed: LockIcon,
  available: CalendarIcon,
};

const WEEKDAY = new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'Asia/Shanghai' });

function dayLabel(date: string): string {
  return `${date.slice(5).replace('-', '月')}日`;
}

export function OrdinarySessions({
  events,
  registrations,
  selectedId,
  onSelect,
}: {
  events: readonly WorkflowEvent[];
  registrations: readonly WorkflowRegistration[];
  selectedId: string;
  onSelect: (event: WorkflowEvent, options?: { focus?: boolean }) => void;
}) {
  const dates = useMemo(() => [...new Set(events.map((event) => event.date))].sort(), [events]);
  const [date, setDate] = useState(() => events.find((event) => event.id === selectedId)?.date || dates[0] || '');
  const datesRef = useRef<HTMLDivElement | null>(null);

  // Native rebuilds the strip on every region refresh and re-derives the visible
  // date from the selection (:8); following the selection keeps the two in step.
  useEffect(() => {
    const next = events.find((event) => event.id === selectedId)?.date;
    if (next) setDate(next);
  }, [events, selectedId]);

  const scheduled = events.some((event) => event.scheduled);
  const rawCutoff = scheduled ? '' : ((events[0]?.registrationEnd as string | undefined) ?? '');
  const cutoff = rawCutoff ? timeSlot(rawCutoff.replace('T', ' ').replace(/\+08:00$/, '')) : '';

  const dayEvents = events.filter((event) => event.date === date);
  const venues = [...new Set(dayEvents.map((event) => event.location))];

  const pickDate = (value: string) => {
    setDate(value);
    // Keep the detail in the visible date, without stealing keyboard focus.
    const next = events.find((event) => event.date === value && event.id === selectedId) || events.find((event) => event.date === value);
    if (next) onSelect(next, { focus: false });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = dates.indexOf(date);
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? dates.length - 1 : (Math.max(0, index) + delta + dates.length) % dates.length;
    const value = dates[next];
    if (!value) return;
    pickDate(value);
    datesRef.current?.querySelector<HTMLElement>(`[data-value="${value}"]`)?.focus();
  };

  if (!events.length) return null;

  // A stale selection (the chosen date left the list) must still leave one radio
  // tabbable, otherwise the whole group drops out of the tab order.
  const tabDate = dates.includes(date) ? date : dates[0];

  return (
    <section className="ordinary-sessions" id="booking-sessions" aria-label="普通活动班次安排">
      <header className="ordinary-sessions__head">
        <div>
          <h2>{events[0].name}</h2>
          <p>{scheduled ? '选择日期、岗位与时段，安排你的下一次参与。' : '选择日期、服务地点与时段，安排你的下一次参与。'}</p>
        </div>
        {cutoff ? (
          <p className="ordinary-sessions__cutoff">
            <ClockIcon className="ico" aria-hidden />
            <span>
              统一报名截止
              <strong>{cutoff}</strong>
              <small>北京时间</small>
            </span>
          </p>
        ) : null}
      </header>
      <div
        className="ordinary-sessions__dates"
        role="radiogroup"
        aria-label="选择服务日期"
        ref={datesRef}
        onKeyDown={onKeyDown}
      >
        {dates.map((value) => {
          const entries = events.filter((event) => event.date === value);
          const available = entries.some(
            (event) => event.registrationOpen && (event.quotaMode === 'review' ? !event.full : event.remaining > 0),
          );
          const selected = value === date;
          return (
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              data-value={value}
              key={value}
              tabIndex={value === tabDate ? 0 : -1}
              onClick={() => pickDate(value)}
            >
              <strong>{dayLabel(value)}</strong>
              <span>{WEEKDAY.format(new Date(`${value}T12:00:00+08:00`))}</span>
              <small>{available ? '有可报名班次' : '暂无可报名班次'}</small>
            </button>
          );
        })}
      </div>
      <div className="ordinary-sessions__venues">
        {venues.map((location) => {
          const entries = dayEvents
            .filter((event) => event.location === location)
            .sort((a, b) => String(a.ordinary?.start || a.slot).localeCompare(String(b.ordinary?.start || b.slot)));
          const campus = entries[0]?.ordinary?.campus;
          return (
            <section className="ordinary-sessions__venue" key={location}>
              <header>
                <h3>
                  <PinIcon className="ico" aria-hidden />
                  <span>{location}</span>
                </h3>
                <p>{`${entries.length} 个班次${campus ? ` · ${campus}校区` : ''}`}</p>
              </header>
              {entries.map((event) => {
                const own = registrations.some(
                  (record) => record.eventId === event.id && ['待筛选', '已确认', '已签到'].includes(record.status),
                );
                const state = own
                  ? 'registered'
                  : !event.registrationOpen
                    ? 'closed'
                    : (event.quotaMode === 'review' ? event.full : event.remaining === 0)
                      ? 'full'
                      : 'available';
                const label = own ? '已报名' : state === 'closed' ? '报名已关闭' : state === 'full' ? '已满 · 可提醒' : '可报名';
                const selected = event.id === selectedId;
                const slot = timeSlot(event.slot);
                const position = event.scheduled ? '' : event.position?.trim();
                const capacity = event.flexibleRegistration
                  ? `需求 ${event.capacity} 人`
                  : event.quotaMode === 'review'
                    ? `推荐录取 ${event.capacity} 人`
                    : `剩余 ${event.remaining ?? '—'} / ${event.capacity ?? '—'} 名额`;
                const BadgeIcon = SLOT_BADGE_ICONS[state] ?? CalendarIcon;
                return (
                  <button
                    type="button"
                    className="ordinary-sessions__slot"
                    key={event.id}
                    data-state={state}
                    data-event-id={event.id}
                    aria-pressed={selected}
                    aria-label={`${event.date} ${location} ${slot}${position ? ` ${position}` : ''}，${label}`}
                    onClick={() => onSelect(event)}
                  >
                    <span className="ordinary-sessions__time">
                      {position ? <span className="ordinary-sessions__position">{position}</span> : null}
                      <strong>{slot}</strong>
                      <span>{capacity}</span>
                    </span>
                    <Badge tone={own ? 'info' : state === 'available' ? 'success' : 'neutral'} icon={BadgeIcon}>
                      {label}
                    </Badge>
                    <span className="ordinary-sessions__selected" aria-hidden>
                      {selected ? <CheckIcon className="ico" /> : <ChevronRightIcon className="ico" />}
                    </span>
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>
    </section>
  );
}