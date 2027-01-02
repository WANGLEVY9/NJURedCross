'use client';

/**
 * /console/calendar — port of public/app/console/pages/activity-calendar.js.
 *
 * The projection is the frozen shared one (`@njuredcross/shared/activity-calendar`):
 * routine programmes are excluded, position-plan children are dropped, and a
 * multi-day position becomes ONE bar clipped to the rendered week instead of
 * seven repeated cards. This file owns only the React surface around it.
 *
 * Workflow-safety fix (SPEC §13): native polled the whole projection every 30s
 * plus on window focus and visibilitychange. Here the poll is visibility-aware
 * (paused while `document.hidden`), concurrent reads share one in-flight request,
 * and a failed refresh keeps the board on screen with an `ErrorState` + retry
 * underneath it. No new server query parameter is invented: a true delta read
 * would need a server change, which is out of this wave's scope.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  calendarAddDays,
  calendarEntries,
  calendarMonday,
  calendarToday,
  calendarWeekLayout,
  type CalendarEntry,
  type CalendarEvent,
  type CalendarRunFields,
  type CalendarSpanFields,
} from '@njuredcross/shared/activity-calendar';
import { ACTIVITY_CATEGORY_OPTIONS } from '@njuredcross/shared/activity-taxonomy';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { ReloadAction, useAsyncRegion } from '@/components/ui/async-region';
import { cn } from '@/lib/cn';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { CALENDAR_ROUTE, readActivityCalendar, type CalendarPayload } from './activity-api';
import { CalendarCard, CalendarList } from './calendar-card';
import { rowsClass, useCalendarPacking } from './calendar-packing';

const ChevronLeftIcon = CONSOLE_ICONS.chevronLeft;
const ChevronRightIcon = CONSOLE_ICONS.chevronRight;

const EMPTY_EVENTS: CalendarEvent[] = [];
const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const;
const POLL_MS = 30000;
const MONTH_DAY_CARDS = 3;

type CalendarRun = CalendarEntry & CalendarRunFields;
type CalendarSpan = CalendarEntry & CalendarSpanFields;

interface CalendarDay {
  date: string;
  items: CalendarRun[];
  all: CalendarEntry[];
}

interface CalendarWeek {
  monday: string;
  spans: CalendarSpan[];
  days: CalendarDay[];
}

const CATEGORY_OPTIONS = [
  { value: '', label: '全部类别' },
  ...ACTIVITY_CATEGORY_OPTIONS.map((value) => ({ value, label: value })),
];

export function ActivityCalendarBoard() {
  const [anchor, setAnchor] = useState(calendarToday);
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [category, setCategory] = useState('');
  const [syncedAt, setSyncedAt] = useState('');
  const inflight = useRef<Promise<CalendarPayload> | null>(null);
  const painted = useRef(false);

  // Coalesce concurrent reads: the poll, a focus event and a manual refresh can
  // land in the same tick, and they must not fan out into three projections.
  const load = useCallback(() => {
    if (inflight.current) return inflight.current;
    const task = readActivityCalendar().finally(() => {
      inflight.current = null;
    });
    inflight.current = task;
    return task;
  }, []);

  const region = useAsyncRegion<CalendarPayload>({ load });
  const { reload, data, error, refreshError, loading, loaded } = region;
  const events = data?.events ?? EMPTY_EVENTS;
  const accessDenied = error?.status === 401 || error?.status === 403;

  useEffect(() => observePageResources(), []);

  useEffect(() => {
    if (!data) return;
    setSyncedAt(new Date().toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }));
  }, [data]);

  // One paint phase for the first meaningful render (the board with data).
  useEffect(() => {
    if (painted.current || !loaded) return;
    painted.current = true;
    void timeBrowserPhase(
      CALENDAR_ROUTE,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [loaded]);

  // Visibility-aware polling: paused while hidden, resumed on focus/visibility.
  useEffect(() => {
    if (accessDenied) return;
    const tick = () => {
      if (!document.hidden) void reload();
    };
    const timer = window.setInterval(tick, POLL_MS);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [accessDenied, reload]);

  const model = useMemo(() => {
    const today = calendarToday();
    const first = `${anchor.slice(0, 7)}-01`;
    const from = calendarMonday(mode === 'month' ? first : anchor);
    const nextMonth = new Date(`${first}T00:00:00Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const last = calendarAddDays(nextMonth.toISOString().slice(0, 10), -1);
    const count =
      mode === 'week' ? 7 : Math.ceil((Math.round((Date.parse(last) - Date.parse(from)) / 86400000) + 1) / 7) * 7;
    const to = calendarAddDays(from, count - 1);
    const entries = calendarEntries(events, calendarAddDays(from, -7), calendarAddDays(to, 7)).filter(
      (entry) => !category || entry.category === category,
    );
    const weeks: CalendarWeek[] = [];
    for (let offset = 0; offset < count; offset += 7) {
      const monday = calendarAddDays(from, offset);
      const { spans, singles } = calendarWeekLayout(entries, monday);
      const days: CalendarDay[] = [];
      for (let index = 0; index < 7; index += 1) {
        const date = calendarAddDays(monday, index);
        days.push({
          date,
          items: singles.filter((entry) => entry.date === date),
          all: entries.filter((entry) => entry.date === date),
        });
      }
      weeks.push({ monday, spans, days });
    }
    return {
      today,
      from,
      to,
      weeks,
      inRange: entries.some((entry) => entry.date >= from && entry.date <= to),
      title: mode === 'month' ? `${anchor.slice(0, 4)} 年 ${Number(anchor.slice(5, 7))} 月` : `${from} — ${to}`,
    };
  }, [events, anchor, mode, category]);

  const { gridRef, rows } = useCalendarPacking(model);

  const shift = (direction: number) => {
    if (mode === 'week') {
      setAnchor(calendarAddDays(anchor, direction * 7));
      return;
    }
    const month = new Date(`${anchor.slice(0, 7)}-01T00:00:00Z`);
    month.setUTCMonth(month.getUTCMonth() + direction);
    setAnchor(month.toISOString().slice(0, 10));
  };

  const firstLoad = loading && !loaded;

  if (accessDenied) {
    return (
      <div className="activity-calendar stack-4">
        <PageHead title="活动日历" actions={<ReloadAction reload={reload} label="刷新日历" />} />
        <ErrorState
          title={error.status === 401 ? '请重新登录后查看活动日历' : '当前账号无法查看活动日历'}
          error={error}
          hint="已暂停自动更新。登录或权限恢复后，请点击「刷新日历」。"
        />
      </div>
    );
  }

  return (
    <div className="activity-calendar stack-4">
      <PageHead
        title="活动日历"
        description="一眼查看每周安排，掌握已审批活动的时间与进展。"
        actions={<ReloadAction reload={reload} label="刷新日历" />}
      />

      <div className="activity-calendar-toolbar">
        <div className="row-2">
          <Button icon={ChevronLeftIcon} onClick={() => shift(-1)}>
            {mode === 'month' ? '上一期' : '上一周'}
          </Button>
          <Button onClick={() => setAnchor(calendarToday())}>今天</Button>
          <Button icon={ChevronRightIcon} onClick={() => shift(1)}>
            下一期
          </Button>
        </div>
        <h2 className="activity-calendar-title">{model.title}</h2>
        <div className="row-2">
          <Button aria-pressed={mode === 'month'} onClick={() => setMode('month')}>
            月
          </Button>
          <Button aria-pressed={mode === 'week'} onClick={() => setMode('week')}>
            周
          </Button>
        </div>
      </div>

      <div className="activity-calendar-filters row-between row-wrap">
        <Field
          name="category"
          label="活动类别"
          options={CATEGORY_OPTIONS}
          value={category}
          onInput={(event) => setCategory(event.target.value)}
        />
        <span className="t-caption" role="status" aria-live="polite">
          {loaded ? `已同步 · ${syncedAt} · 每30秒自动更新（后台标签页暂停）` : loading ? '正在读取活动…' : '活动日历尚未同步'}
        </span>
      </div>

      {loaded && !model.inRange ? (
        <Notice tone="neutral">当前日期范围暂无符合条件的已审批活动。</Notice>
      ) : null}

      {error && !loading ? null : firstLoad ? (
        <SkeletonBlock className="activity-calendar-skeleton" />
      ) : (
        <section className="activity-calendar-board" aria-label="活动日历" aria-busy={loading || undefined}>
          <div className="activity-calendar-scroll">
            <div className="activity-calendar-weekdays">
              {WEEKDAYS.map((text) => (
                <span key={text}>{text}</span>
              ))}
            </div>
            <div
              ref={gridRef}
              className={cn('activity-calendar-grid activity-calendar-grid--spanning', mode === 'week' && 'activity-calendar-grid--week')}
              role="group"
              aria-label={mode === 'month' ? '月活动安排' : '周活动安排'}
            >
              {model.weeks.map((week) => (
                <div className="activity-calendar-week" key={week.monday}>
                  <div className="activity-calendar-dates">
                    {week.days.map((day) => (
                      <div
                        key={day.date}
                        className={cn(
                          'activity-calendar-date-heading',
                          day.date === model.today && 'calendar-date-today is-today',
                          mode === 'month' && day.date.slice(0, 7) !== anchor.slice(0, 7) && 'calendar-date-outside',
                        )}
                      >
                        <time dateTime={day.date}>{Number(day.date.slice(8))}</time>
                        {day.date === model.today ? <span>今天</span> : null}
                      </div>
                    ))}
                  </div>
                  <div className="activity-calendar-events">
                    {week.spans.map((span) => {
                      const key = `${week.monday}:span:${span.id}:${span.start}`;
                      return (
                        <CalendarCard
                          key={key}
                          packKey={key}
                          rows={rows[key]}
                          item={span}
                          className={cn('activity-calendar-span', `calendar-start-${span.column}`, `calendar-length-${span.length}`)}
                          ariaLabel={`${span.actualStart}至${span.actualEnd}`}
                        />
                      );
                    })}
                    <div className="activity-calendar-single-days" role="list" aria-label={week.monday + ' 当周每日活动'}>
                      {week.days.map((day, index) => {
                        const column = index + 1;
                        const outside = mode === 'month' && day.date.slice(0, 7) !== anchor.slice(0, 7);
                        const shown = mode === 'month' ? day.items.slice(0, MONTH_DAY_CARDS) : day.items;
                        const overflow = day.items.length - MONTH_DAY_CARDS;
                        const moreKey = `${day.date}:more`;
                        const emptyKey = `${day.date}:empty`;
                        return (
                          <section
                            key={day.date}
                            className={cn('activity-calendar-day', `calendar-start-${column}`, outside && 'is-outside')}
                            role="listitem"
                            aria-label={day.date}
                            data-date={day.date}
                          >
                            {shown.map((item) => {
                              const key = `${day.date}:${item.id}`;
                              return (
                                <CalendarCard
                                  key={key}
                                  packKey={key}
                                  rows={rows[key]}
                                  item={item}
                                  className={`calendar-start-${column}`}
                                />
                              );
                            })}
                            {mode === 'month' && overflow > 0 ? (
                              <CalendarList title={`${day.date} · 全部活动`} items={day.all}>
                                {(show) => (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className={cn('activity-calendar-more', `calendar-start-${column}`, rowsClass(rows[moreKey]))}
                                    data-pack-key={moreKey}
                                    onClick={show}
                                  >
                                    {`另有 ${overflow} 项活动`}
                                  </Button>
                                )}
                              </CalendarList>
                            ) : null}
                            {!day.all.length && mode === 'week' ? (
                              <span
                                className={cn('activity-calendar-day__empty', `calendar-start-${column}`, rowsClass(rows[emptyKey]))}
                                data-pack-key={emptyKey}
                              >
                                暂无活动
                              </span>
                            ) : null}
                          </section>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {error ? <ErrorState title="活动日历无法加载" error={error} onRetry={() => void reload()} /> : null}
      {refreshError ? (
        <ErrorState title="更新失败，已保留上次结果" error={refreshError} onRetry={() => void reload()} />
      ) : null}

      <div className="activity-calendar-legend">
        {ACTIVITY_CATEGORY_OPTIONS.map((text) => (
          <span className="activity-calendar-legend__item" data-category={text} key={text}>
            {text}
          </span>
        ))}
      </div>
      <p className="t-caption">
        展示权限范围内审批已通过的活动，点击卡片进入活动管理。献血车、成分献血及常态值班等常态化项目不纳入本日历。
      </p>
    </div>
  );
}
