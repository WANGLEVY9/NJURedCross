'use client';

import { useEffect, useRef, type ReactElement } from 'react';
import { BLOOD_POINTS } from '@njuredcross/shared/blood-points';
import { scheduleBoardLayout } from '@njuredcross/shared/schedule-board-layout';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { openDrawer, type OverlayController } from '@/components/ui/overlay';
import { cn } from '@/lib/cn';
import { useCssVars } from '@/lib/use-css-vars';
import { bloodAttendanceMark } from './blood-attendance-mark';
import type { BloodBoardRow, BloodPhaseBoardProps } from './service-contract';
import type { ServiceEvent } from './service-state';

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const DEFAULT_NAMES = ['印象汇', '中央', '弘阳广场', '学则路'];
const DEFAULT_PERIODS = ['上午', '下午'];

function weekStart(value: string): Date {
  const start = new Date(value + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start;
}

function PersonLine({
  row,
  selecting,
  checked,
  onSelect,
}: {
  row: BloodBoardRow;
  selecting: boolean;
  checked: boolean;
  onSelect: (id: string, checked: boolean) => void;
}): ReactElement {
  return (
    <div>
      {selecting ? (
        <Checkbox
          className="blood-person-select"
          label={<span className="sr-only">{'选择 ' + row.name}</span>}
          aria-label={'选择 ' + row.name}
          checked={checked}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onCheckedChange={(next) => onSelect(row.id, next === true)}
        />
      ) : null}
      <span>{row.name + ' ' + row.studentId}</span>
      {bloodAttendanceMark(row.registration)}
    </div>
  );
}

export function BloodPhaseBoard({
  events,
  rows,
  selected,
  onSelect,
  onOpen,
  label,
  enabled,
  phase,
  batchMode = false,
  onBatchMode,
  scrollLeft,
  onScrollLeft,
}: BloodPhaseBoardProps): ReactElement {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef(scrollLeft ?? 0);
  const reportedRef = useRef<number | null>(null);

  const dates = events
    .map((event) => event['报名日期'])
    .filter((value): value is string => Boolean(value))
    .sort();
  const layout = dates.length ? scheduleBoardLayout([...events]) : null;
  const start = dates.length ? weekStart(dates[0]) : null;
  const days =
    layout?.days ??
    (start
      ? Array.from({ length: 7 }, (_, index) => {
          const day = new Date(start);
          day.setUTCDate(day.getUTCDate() + index);
          return day.toISOString().slice(0, 10);
        })
      : []);
  const gridRef = useCssVars<HTMLDivElement>({ '--schedule-columns': layout ? days.length : null });

  // 调用方回写的 scrollLeft 可能是我们自己刚上报的回声；只有外部改值才覆盖 ref，
  // 否则每次重绘都会把用户滚到的位置弹回旧值。
  useEffect(() => {
    if (scrollLeft === undefined) return;
    if (reportedRef.current !== null && reportedRef.current === scrollLeft) return;
    leftRef.current = scrollLeft;
  }, [scrollLeft]);

  // 原生在每次重绘后的 rAF 里恢复横向滚动；这里等价于「每次提交后」恢复。
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    if (node.scrollLeft !== leftRef.current) node.scrollLeft = leftRef.current;
  });

  const points = layout?.locations ?? [BLOOD_POINTS[1], BLOOD_POINTS[0], BLOOD_POINTS[3], BLOOD_POINTS[2]];
  const names = layout?.locations ?? DEFAULT_NAMES;

  const openCell = (day: string, point: string, event: ServiceEvent | undefined, records: BloodBoardRow[]) => {
    let drawer: OverlayController | null = null;
    drawer = openDrawer({
      title: phase + ' · 班次详情',
      body: (
        <div className="stack-4">
          <p>{day + ' ' + point + ' ' + (event?.['报名时段'] || '未排班')}</p>
          {records.map((row) => (
            <section className="stack-2" key={row.id}>
              <PersonLine row={row} selecting={batchMode && enabled(row)} checked={selected.has(row.id)} onSelect={onSelect} />
              <strong>{label(row)}</strong>
              <Button
                onClick={async () => {
                  await drawer?.close();
                  onOpen(row);
                }}
              >
                查看与处理
              </Button>
            </section>
          ))}
          {records.length ? null : <p>本班次暂无符合条件的记录</p>}
        </div>
      ),
    });
  };

  const cells: ReactElement[] = [];
  for (const [index, point] of points.entries()) {
    for (const period of layout ? layout.periods(point) : DEFAULT_PERIODS) {
      for (const day of days) {
        if (!layout && point === BLOOD_POINTS[2] && period === '上午') continue;
        if (batchMode && day === days[0]) {
          const ids = new Set(
            events.filter((event) => event['地点'] === point && String(event['报名时段']).startsWith(period)).map((event) => event['活动ID']),
          );
          const list = rows.filter((row) => ids.has(row.activityId) && enabled(row));
          cells.push(
            <Checkbox
              key={`select-${point}-${period}`}
              className="blood-row-select"
              label={<span className="sr-only">{'全选 ' + names[index] + ' ' + period}</span>}
              aria-label={'全选 ' + names[index] + ' ' + period}
              disabled={!list.length}
              checked={Boolean(list.length) && list.every((row) => selected.has(row.id))}
              onCheckedChange={(next) => {
                for (const row of list) onSelect(row.id, next === true);
              }}
            />,
          );
        }
        const event = events.find(
          (item) => item['地点'] === point && item['报名日期'] === day && String(item['报名时段']).startsWith(period),
        );
        const records = event ? rows.filter((row) => row.activityId === event['活动ID']) : [];
        const status = !event ? '未排班' : records.length ? (records.some(enabled) ? '待审核' : label(records[0])) : '暂无记录';
        const tone = /待审批|待审核/.test(status)
          ? 'pending'
          : status === '待签到'
            ? 'waiting'
            : /通过|入账|录入|已签到/.test(status)
              ? 'success'
              : 'ended';
        const open = () => openCell(day, point, event, records);
        cells.push(
          <article
            key={`${point}-${period}-${day}`}
            className={cn('blood-schedule-card', !event && 'is-unplanned')}
            role="button"
            tabIndex={0}
            aria-label={day + ' ' + names[index] + ' ' + phase}
            onClick={open}
            onKeyDown={(keyEvent) => {
              if (keyEvent.target === keyEvent.currentTarget && (keyEvent.key === 'Enter' || keyEvent.key === ' ')) {
                keyEvent.preventDefault();
                open();
              }
            }}
          >
            <div className="blood-schedule-card__title">
              <span className={`blood-schedule-status blood-schedule-status--${tone}`}>{status}</span>
              <strong>{names[index] + '·' + (layout ? layout.label(period) : period)}</strong>
            </div>
            <div className="blood-schedule-card__people">
              {layout ? <small className="t-caption">{layout.time(period)}</small> : null}
              {records.slice(0, 2).map((row) => (
                <PersonLine key={row.id} row={row} selecting={batchMode && enabled(row)} checked={selected.has(row.id)} onSelect={onSelect} />
              ))}
              {records.length ? null : <span className="t-muted">—</span>}
              {records.length > 2 ? <small>{`点击查看全部 ${records.length} 条记录`}</small> : null}
            </div>
          </article>,
        );
      }
    }
  }

  if (!dates.length) return <section className="blood-registration-board" aria-label={phase + '排班看板'} />;

  return (
    <section className="blood-registration-board" aria-label={phase + '排班看板'}>
      {/* 原生把批量开关渲染进调用方的 toolsHost；冻结 props 没有该宿主，只能就地渲染。 */}
      {onBatchMode ? (
        <div className="row-2 row-wrap">
          <Button onClick={() => onBatchMode(!batchMode)}>
            {batchMode ? '退出批量操作' : '批量操作'}
          </Button>
        </div>
      ) : null}
      <div className="blood-registration-board__grid" ref={scrollRef} onScroll={() => {
        const node = scrollRef.current;
        if (!node) return;
        leftRef.current = node.scrollLeft;
        reportedRef.current = node.scrollLeft;
        onScrollLeft?.(node.scrollLeft);
      }}>
        <div className={cn('blood-card-grid', batchMode && 'is-selecting', layout && 'special-schedule-grid')} ref={gridRef}>
          {batchMode ? <header className="blood-row-select">{layout ? '选择时段' : '选择岗位'}</header> : null}
          {days.map((day, index) => {
            const ids = new Set(events.filter((event) => event['报名日期'] === day).map((event) => event['活动ID']));
            const list = rows.filter((row) => ids.has(row.activityId) && enabled(row));
            return (
              <header className="blood-card-grid__heading" key={day}>
                <strong>{layout ? layout.weekday(day) : WEEKDAYS[index]}</strong>
                <small>{day}</small>
                {batchMode ? (
                  <Checkbox
                    className="blood-heading-select"
                    label={<span className="sr-only">{'全选 ' + day}</span>}
                    aria-label={'全选 ' + day}
                    disabled={!list.length}
                    checked={Boolean(list.length) && list.every((row) => selected.has(row.id))}
                    onCheckedChange={(next) => {
                      for (const row of list) onSelect(row.id, next === true);
                    }}
                  />
                ) : null}
              </header>
            );
          })}
          {cells}
        </div>
      </div>
    </section>
  );
}