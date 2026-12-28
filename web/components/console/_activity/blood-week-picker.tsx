'use client';

/**
 * 献血车 / 排班「整周选择器」—— 原生 console/pages/blood-week-picker.js（28 行）逐字 parity。
 *
 * 保留的原生语义：
 *  - monday/end 一律纯 UTC 运算（周一为一周起点），只有「今天」用上海时区
 *    （shanghaiToday 与原生 `Date.now()+8h` 逐字等价，且是 house 共享口径）。
 *  - current 有时是场次 id（深链或从列表进入）：匹配不到周次时优先本周，
 *    不退回最早一周（原生 :10 注释）。
 *  - 触发器文案 `◷/▦ MM-DD ～ MM-DD[ · 历史 / 已归档周] ▾`，aria-label「选择排班周」。
 *  - 日历 6 行 × 7 格；非本月日期 t-muted；无对应周次的行 disabled；
 *    归档周 is-archived 紫色皮肤；选中行 is-selected + aria-pressed。
 *  - 点击周次：先关弹窗再 onChange(option.id)（原生 `await modal.close(); onChange(...)`）。
 *  - 月份导航在 `month+'-01T00:00:00Z'` 上 setUTCMonth，初始月 = 选中周起始月。
 *
 * 皮肤类名（blood-week-picker / blood-week-calendar / __row / __legend / __legend-dot /
 * is-selected / is-archived）见 /tmp/activity-css-d1.md；本文件不写任何 CSS。
 */
import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Modal } from '@/components/ui/overlay';
import { cn } from '@/lib/cn';
import { shanghaiToday } from './use-activity-workspace';
import type { BloodWeekOption } from './workspace-model';

export interface BloodWeekPickerProps {
  options: BloodWeekOption[];
  /** 原生 current=event._id：可能是周次 id，也可能是场次 id（深链）。 */
  current: string;
  onChange: (id: string) => void;
}

const ARCHIVE_LABEL = '历史 / 已归档周';
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

/** 原生 monday(value)：纯 UTC，周一为一周起点。 */
function mondayOf(value: string): string {
  const day = new Date(value + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** 原生 end(start)：起始日 + 6 天（UTC）。 */
function endOf(start: string): string {
  const day = new Date(start + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + 6);
  return day.toISOString().slice(0, 10);
}

interface PickerWeek extends BloodWeekOption {
  archived: boolean;
  start: string;
}

export function BloodWeekPicker({ options, current, onChange }: BloodWeekPickerProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState('');

  const weeks: PickerWeek[] = options.map((option) => ({
    ...option,
    archived: Boolean(option.archived),
    start: mondayOf([...option.dates].sort()[0] || option.date),
  }));
  // current 有时是场次 id（深链或从列表进入）：匹配不到周次时优先本周，不退回最早一周。
  const today = shanghaiToday();
  const selected =
    weeks.find((week) => week.id === current) ||
    weeks.find((week) => week.start <= today && today <= endOf(week.start)) ||
    weeks[0];
  if (!selected) return <div />;

  const move = (delta: number) => {
    const day = new Date(month + '-01T00:00:00Z');
    day.setUTCMonth(day.getUTCMonth() + delta);
    setMonth(day.toISOString().slice(0, 7));
  };

  const label =
    (selected.archived ? '◷ ' : '▦ ') +
    selected.start.slice(5) +
    ' ～ ' +
    endOf(selected.start).slice(5) +
    (selected.archived ? ' · ' + ARCHIVE_LABEL : '') +
    ' ▾';

  const first = month ? new Date(mondayOf(month + '-01') + 'T00:00:00Z') : null;
  const calendarRows = first
    ? Array.from({ length: 6 }, (_, index) => {
        const date = new Date(first);
        date.setUTCDate(date.getUTCDate() + index * 7);
        const start = date.toISOString().slice(0, 10);
        const option = weeks.find((week) => week.start === start);
        const cells = Array.from({ length: 7 }, (_, offset) => {
          const cell = new Date(date);
          cell.setUTCDate(cell.getUTCDate() + offset);
          return { key: offset, muted: cell.toISOString().slice(0, 7) !== month, text: String(cell.getUTCDate()) };
        });
        return { start, option, cells };
      })
    : [];

  return (
    <div className="blood-week-picker">
      <Button
        aria-label="选择排班周"
        onClick={() => {
          setMonth(selected.start.slice(0, 7));
          setOpen(true);
        }}
      >
        {label}
      </Button>
      <Modal open={open} title="选择排班周（整周选择）" onOpenChange={setOpen}>
        <Notice tone="neutral">带「历史 / 已归档周」标记的周次用于查看历史签到和最终时长表，数据只读。</Notice>
        <div className="blood-week-calendar">
          <div className="row-between">
            <Button onClick={() => move(-1)}>上个月</Button>
            <strong>{month.replace('-', '年')}月</strong>
            <Button onClick={() => move(1)}>下个月</Button>
          </div>
          <div>
            <div className="blood-week-calendar__row">
              {WEEKDAYS.map((text) => (
                <span key={text}>{text}</span>
              ))}
            </div>
            <div className="blood-week-calendar__legend">
              <span className="blood-week-calendar__legend-dot" aria-hidden="true" />
              <span>{ARCHIVE_LABEL}</span>
            </div>
            {calendarRows.map(({ start, option, cells }) => (
              <button
                key={start}
                type="button"
                className={cn(
                  'blood-week-calendar__row',
                  start === selected.start && 'is-selected',
                  option?.archived && 'is-archived',
                )}
                disabled={!option}
                aria-label={`${start} 至 ${endOf(start)}${option?.archived ? ' · ' + ARCHIVE_LABEL : ''}`}
                aria-pressed={start === selected.start}
                onClick={() => {
                  if (!option) return;
                  setOpen(false);
                  onChange(option.id);
                }}
              >
                {cells.map((cell) => (
                  <span key={cell.key} className={cell.muted ? 't-muted' : undefined}>
                    {cell.text}
                  </span>
                ))}
              </button>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}