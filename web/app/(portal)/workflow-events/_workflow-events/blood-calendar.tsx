'use client';

/**
 * Weekly booking calendar — port of `public/app/portal/blood-calendar.js` (82 lines).
 *
 * EVENTS_SPEC.md §14 D10: native `draw()` calls `clear(grid)` (:46) and rebuilds
 * every day column and every slot button on each refresh, restoring focus only
 * through the captured `focusedDate` (:33, :63). Here the day columns and slot
 * buttons are keyed by date / event id, so a 60s poll reconciles attributes and
 * text in place: focus, scroll position and the pressed state survive, and no
 * DOM transplant is needed.
 *
 * Everything else is line-for-line: the `first` fallback chain (:12), the point
 * list (:27), the filter reconcile that reveals a matching day (:37) and a
 * matching scheduled shift (:39), the summary / empty-hint sentences (:41, :43),
 * the 5-day duty week vs the 7-day blood week (:47), the slot aria-label (:55),
 * the Arrow/Home/End day navigation (:66-73) and the four-state legend (:80).
 */
import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { BLOOD_POINTS, bloodSlotCompare } from '@njuredcross/shared/blood-points';
import { timeSlot } from '@njuredcross/shared/format';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { shellIcon } from '@/components/shell/icons';
import { bloodSlotState, shiftDay, weekStart, type WorkflowEvent, type WorkflowRegistration } from '@/components/portal/events/activity-semantics';
import { BookingWeekPicker } from './booking-week-picker';

const ChevronLeftIcon = shellIcon('chevronLeft');
const ChevronRightIcon = shellIcon('chevronRight');
const ChevronDownIcon = shellIcon('chevronDown');
const CalendarIcon = shellIcon('calendar');
const ArrowRightIcon = shellIcon('arrowRight');
const CheckIcon = shellIcon('check');
const ClockIcon = shellIcon('clock');
const LockIcon = shellIcon('lock');

/** `bloodSlotState` returns a glyph name; resolved once so render stays static. */
const SLOT_ICONS: Record<string, LucideIcon> = {
  check: CheckIcon,
  clock: ClockIcon,
  lock: LockIcon,
  calendar: CalendarIcon,
};

const DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const LEGEND = [
  { state: 'available', label: '可报名' },
  { state: 'full', label: '已报满' },
  { state: 'pending', label: '我的待审核' },
  { state: 'confirmed', label: '我的报名成功' },
];
const DENSITY_ITEMS = [
  { value: 'comfortable', label: '舒展' },
  { value: 'compact', label: '紧凑' },
];
const AVAILABILITY_ITEMS = [
  { value: 'all', label: '全部班次' },
  { value: 'available', label: '仅看有名额' },
];

export interface CalendarState {
  week: string;
  day: string;
  point: string;
  available: boolean;
  density: 'comfortable' | 'compact';
}

export const INITIAL_CALENDAR: CalendarState = { week: '', day: '', point: '', available: false, density: 'comfortable' };

function remaining(event: WorkflowEvent): number {
  return Number(event.remaining ?? event.capacity ?? 0);
}

/** The two filters native applies inside `draw()` (:34-35), as one pure step. */
function visible(events: readonly WorkflowEvent[], week: string, point: string, available: boolean, scheduled: boolean) {
  const end = shiftDay(week, 6);
  const weekEvents = events.filter((event) => event.date >= week && event.date <= end && (!point || event.location === point));
  const shown = weekEvents.filter((event) => !available || (remaining(event) > 0 && (!scheduled || event.registrationOpen)));
  return { weekEvents, shown };
}

export function BloodCalendar({
  events,
  registrations,
  selectedId,
  today,
  state,
  onStateChange,
  onSelect,
}: {
  events: readonly WorkflowEvent[];
  registrations: readonly WorkflowRegistration[];
  selectedId: string;
  today: string;
  state: CalendarState;
  onStateChange: (next: CalendarState) => void;
  onSelect: (event: WorkflowEvent, options?: { focus?: boolean }) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const filtersRef = useRef<HTMLDivElement | null>(null);

  const recurring = events.some((event) => event.recurringDuty);
  const scheduled = events.some((event) => event.scheduled || event.recurringDuty);

  const first =
    events.find((event) => event.id === selectedId) ||
    events.find((event) => event.date >= today && event.remaining > 0) ||
    events.find((event) => event.date >= today) ||
    events[0];
  const week = state.week || weekStart(first?.date || today);
  const day = state.day || first?.date || week;

  const points = useMemo(
    () => [...new Set([...(scheduled ? [] : BLOOD_POINTS), ...events.map((event) => event.location).filter(Boolean)])],
    [events, scheduled],
  );
  const showPointFilter = points.length > 1;
  const point = !showPointFilter || (state.point && !points.includes(state.point)) ? '' : state.point;
  const available = state.available;

  const { weekEvents, shown } = useMemo(
    () => visible(events, week, point, available, scheduled),
    [events, week, point, available, scheduled],
  );

  const pointItems = useMemo(
    () => [
      { value: '', label: scheduled ? '全部岗位' : '全部点位' },
      ...points.map((value) => ({ value, label: value, compactLabel: value.replace(/^(新街口|仙林|浦口)/, '$1\n') })),
    ],
    [points, scheduled],
  );

  /**
   * `draw(true)`: a filter or week change must reveal a matching day on phones
   * and keep a scheduled selection inside the visible set (:37, :39).
   */
  const reconcile = useCallback(
    (next: CalendarState) => {
      const resolvedPoint = !showPointFilter || (next.point && !points.includes(next.point)) ? '' : next.point;
      const resolvedWeek = next.week || week;
      const result = visible(events, resolvedWeek, resolvedPoint, next.available, scheduled);
      let resolvedDay = next.day || resolvedWeek;
      if (result.shown.length && !result.shown.some((event) => event.date === resolvedDay)) {
        resolvedDay = [...result.shown].sort((a, b) => a.date.localeCompare(b.date))[0].date;
      }
      onStateChange({ ...next, week: resolvedWeek, point: resolvedPoint, day: resolvedDay });
      if (scheduled && result.shown.length && !result.shown.some((event) => event.id === selectedId)) {
        const replacement = result.shown.find((event) => event.registrationOpen) || result.shown[0];
        onSelect(replacement, { focus: false });
      }
    },
    [events, points, scheduled, selectedId, showPointFilter, week, onStateChange, onSelect],
  );

  const changeWeek = (offset: number) => {
    const next = shiftDay(week, offset);
    reconcile({ ...state, week: next, day: next });
  };

  const reset = () => {
    reconcile({ ...state, point: '', available: false });
    // Native focuses the first button of whichever filter is on screen (:25).
    filtersRef.current?.querySelector<HTMLElement>('[data-slot="segmented"] button')?.focus();
  };

  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const control = (event.target as HTMLElement).closest<HTMLElement>('.blood-calendar__date');
    if (!control || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const dates = [...(gridRef.current?.querySelectorAll<HTMLElement>('.blood-calendar__date') ?? [])];
    const index = dates.indexOf(control);
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? dates.length - 1 : Math.max(0, Math.min(dates.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1)));
    const target = dates[next];
    if (!target) return;
    target.click();
    target.focus();
  };

  const seats = shown.reduce((sum, event) => sum + (!scheduled || event.registrationOpen ? remaining(event) : 0), 0);
  const summary = `${point || (!showPointFilter ? points[0] || '排班' : scheduled ? '全部岗位' : '全部点位')} · 本周显示 ${shown.length} 个班次 · 剩余 ${seats} 个名额`;
  const emptyHint = weekEvents.length
    ? '本周符合筛选条件的班次已报满，可切换“全部班次”查看，或选择其他周次。'
    : point
      ? `${point}本周暂无排班，可切换周次或查看其他点位。`
      : '本周暂无排班，可切换周次查看。';
  const dayCount = recurring ? 5 : 7;
  const eventDates = useMemo(() => events.map((event) => event.date), [events]);

  return (
    <section
      className={`blood-calendar${recurring ? ' blood-calendar--duty' : ''}${scheduled ? ' blood-calendar--schedule' : ''}`}
      data-density={state.density === 'compact' ? 'compact' : 'comfortable'}
      aria-label={recurring ? '组宣部值班周日历' : scheduled ? '排班活动周日历' : '献血车周日历'}
    >
      <div className="blood-calendar__header">
        <div className="blood-calendar__heading">
          <div className="blood-calendar__period">
            <span className="blood-calendar__month">{`${week.slice(0, 4)} 年 ${Number(week.slice(5, 7))} 月`}</span>
            <button
              type="button"
              className="blood-calendar__period-trigger"
              aria-haspopup="dialog"
              onClick={() => setPickerOpen(true)}
            >
              <span className="sr-only">切换到其他周次，当前为</span>
              <span className="blood-calendar__period-text">
                {`${week.replaceAll('-', '/')} — ${shiftDay(week, 6).slice(5).replace('-', '/')}`}
              </span>
              <ChevronDownIcon className="ico ico--sm blood-calendar__period-trigger-icon" aria-hidden />
            </button>
          </div>
          <div className="blood-calendar__toolbar">
            <Button variant="secondary" icon={ChevronLeftIcon} onClick={() => changeWeek(-7)}>
              上周
            </Button>
            <Button variant="secondary" iconAfter={ChevronRightIcon} onClick={() => changeWeek(7)}>
              下周
            </Button>
          </div>
        </div>
        <div className="blood-calendar__filters" ref={filtersRef}>
          {showPointFilter ? (
            <div className="blood-calendar__filter-group">
              <p className="field__label">{scheduled ? '服务岗位' : '服务点位'}</p>
              <div className="calendar-point-scroll">
                <Segmented
                  role="radiogroup"
                  layout="equal"
                  ariaLabel={scheduled ? '岗位筛选' : '点位筛选'}
                  items={pointItems}
                  value={point}
                  onChange={(value) => reconcile({ ...state, point: value })}
                />
              </div>
            </div>
          ) : null}
          <div className="blood-calendar__filter-group">
            <p className="field__label">可报名名额</p>
            <Segmented
              role="radiogroup"
              layout="equal"
              ariaLabel="名额筛选"
              items={AVAILABILITY_ITEMS}
              value={available ? 'available' : 'all'}
              onChange={(value) => reconcile({ ...state, available: value === 'available' })}
            />
          </div>
        </div>
      </div>
      <div className="blood-calendar__result">
        <p className="blood-calendar__summary" role="status" aria-live="polite" aria-atomic="true">
          {summary}
        </p>
        <div className="blood-calendar__display">
          <div className="blood-calendar__density">
            <Segmented
              role="radiogroup"
              layout="equal"
              ariaLabel="日历显示密度"
              items={DENSITY_ITEMS}
              value={state.density === 'compact' ? 'compact' : 'comfortable'}
              onChange={(value) => onStateChange({ ...state, density: value === 'compact' ? 'compact' : 'comfortable' })}
            />
          </div>
          {!point && !available ? null : (
            <Button variant="ghost" size="sm" onClick={reset}>
              重置筛选
            </Button>
          )}
        </div>
      </div>
      {shown.length ? null : <p className="blood-calendar__empty-hint">{emptyHint}</p>}
      <div className="blood-calendar__grid" ref={gridRef} onKeyDown={onGridKeyDown}>
        {Array.from({ length: dayCount }, (_, index) => {
          const date = shiftDay(week, index);
          const items = shown.filter((event) => event.date === date).sort(bloodSlotCompare);
          const name = DAY_NAMES[index];
          return (
            <div className="blood-calendar__day" data-selected={String(date === day)} data-empty={String(!items.length)} key={date}>
              <button
                type="button"
                className="blood-calendar__date"
                data-date={date}
                data-today={String(date === today)}
                data-weekend={String(index >= 5)}
                aria-pressed={date === day}
                onClick={() => onStateChange({ ...state, week, day: date })}
              >
                <span>{name}</span>
                <b>{date.slice(8)}</b>
                <small aria-hidden={!items.length}>{items.length ? `${items.length} 班` : '—'}</small>
                <span className="sr-only">{`${date}${items.length ? '' : '，暂无班次'}`}</span>
              </button>
              <div className="blood-calendar__slots">
                {items.map((event) => {
                  const status = bloodSlotState(event, registrations);
                  const seatsLeft = remaining(event);
                  const StatusIcon = SLOT_ICONS[status.icon] ?? CalendarIcon;
                  return (
                    <button
                      type="button"
                      className="blood-calendar__slot"
                      key={event.id}
                      data-event-id={event.id}
                      data-state={status.key}
                      data-own={String(Boolean(status.own))}
                      data-active={String(selectedId === event.id)}
                      data-full={String(seatsLeft <= 0)}
                      aria-pressed={selectedId === event.id}
                      onClick={() => {
                        onStateChange({ ...state, week, day: date });
                        onSelect(event);
                      }}
                    >
                      <span className="sr-only">{date}{status.own ? '，我的班次' : ''}</span>
                      <span className="blood-slot-top">
                        <span className="blood-slot-status">
                          <StatusIcon className="ico ico--sm" aria-hidden />
                          <span>{status.label.replace('我的 · ', '')}</span>
                        </span>
                      </span>
                      <strong className="blood-slot-location">{event.location}</strong>
                      <strong className="blood-calendar__time">{timeSlot(event.slot)}</strong>
                      <span className="blood-slot-bottom">
                        <span className="blood-slot-capacity" title="剩余 / 总名额">
                          <b>{String(seatsLeft)}</b>
                          <span>{` / ${event.capacity} 名额`}</span>
                        </span>
                        <ArrowRightIcon className="ico ico--sm" aria-hidden />
                      </span>
                      <span className="sr-only">{`剩余${seatsLeft}个名额`}</span>
                    </button>
                  );
                })}
                {items.length ? null : (
                  <p className="blood-calendar__empty">
                    <CalendarIcon className="ico" aria-hidden />
                    <span>{available ? '当天暂无可报名班次' : '当天暂无班次'}</span>
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="blood-calendar__legend" role="group" aria-label="班次状态说明">
        {LEGEND.map((entry) => (
          <span data-state={entry.state} key={entry.state}>
            <i aria-hidden />
            <span>{entry.label}</span>
          </span>
        ))}
      </div>
      <BookingWeekPicker
        open={pickerOpen}
        currentWeek={week}
        eventDates={eventDates}
        today={today}
        onOpenChange={setPickerOpen}
        onSelect={(next) => reconcile({ ...state, week: next, day: next })}
      />
    </section>
  );
}
