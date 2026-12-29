'use client';

/**
 * Jump-to-week dialog for the booking calendar — port of
 * `public/app/portal/blood-week-picker.js` (299 lines).
 *
 * Overlay kind: native mounts a centered 540px dialog through `mountOverlay`
 * (:291-292) that previews a week range and commits no write, so the frozen
 * `Modal` is the matching surface. The console's own week chooser already set
 * that precedent (components/console/_activity/blood-week-picker.tsx:115).
 *
 * Class names are prefixed `booking-week-picker`, not `blood-week-picker`: the
 * latter already belongs to a different console component and its stylesheet
 * (app/styles/console-activity.css), and the two must not share selectors.
 *
 * Kept verbatim: the 6x7 grid anchored on the Monday of the week containing day
 * 1 (:40-46), the month-change day clamp (:182-194), focus spilling into the
 * adjacent month (:202-226), the full key map (:228-238), every aria-label
 * fragment (:154-162) and the preview sentence (:179).
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { Modal } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { shiftDay, weekStart } from '@/components/portal/events/activity-semantics';

const ChevronLeftIcon = shellIcon('chevronLeft');
const ChevronRightIcon = shellIcon('chevronRight');

const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function partsOf(date: string): { y: number; m: number; d: number } {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)), d: Number(date.slice(8)) };
}

function monthOffset(monthKeyValue: string, offset: number): string {
  const [y, m] = monthKeyValue.split('-').map(Number);
  const total = y * 12 + (m - 1) + offset;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}`;
}

function formatRange(week: string): string {
  return `${week.replaceAll('-', '/')} — ${shiftDay(week, 6).slice(5).replace('-', '/')}`;
}

/** 6 rows x 7 days, anchored on the Monday of the week containing day 1. */
function buildMonthGrid(monthAnchor: string): string[] {
  const start = weekStart(`${monthAnchor.slice(0, 7)}-01`);
  return Array.from({ length: 42 }, (_, index) => shiftDay(start, index));
}

export function BookingWeekPicker({
  open,
  currentWeek,
  eventDates,
  today,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  currentWeek: string;
  eventDates: readonly string[];
  today: string;
  onOpenChange: (open: boolean) => void;
  onSelect: (week: string) => void;
}) {
  // Seeded with the same month the open effect picks: starting empty would paint
  // one frame of " 年  月" before the effect runs.
  const [viewingMonth, setViewingMonth] = useState(() => weekStart(currentWeek || today).slice(0, 7));
  const [pendingWeek, setPendingWeek] = useState('');
  const [focusedDate, setFocusedDate] = useState('');
  const gridRef = useRef<HTMLDivElement | null>(null);
  const dates = new Set(eventDates);

  // Reset on open so a second jump never inherits the previous pending week.
  useEffect(() => {
    if (!open) return;
    const initialWeek = weekStart(currentWeek || today);
    setViewingMonth(initialWeek.slice(0, 7));
    setPendingWeek(initialWeek);
    setFocusedDate(initialWeek);
  }, [open, currentWeek, today]);

  const focusCell = useCallback((date: string) => {
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${date}"]`)?.focus({ preventScroll: true });
  }, []);

  // Native focuses the roving cell after every redraw (:296, :193, :219, :225).
  useEffect(() => {
    if (!open || !focusedDate) return;
    const frame = requestAnimationFrame(() => focusCell(focusedDate));
    return () => cancelAnimationFrame(frame);
  }, [open, focusedDate, viewingMonth, focusCell]);

  const changeMonth = useCallback(
    (offset: number) => {
      const target = monthOffset(viewingMonth, offset);
      const year = Number(target.slice(0, 4));
      if (year < 1 || year > 9999) return;
      const next = `${monthOffset(target, 1)}-01`;
      const lastDay = partsOf(shiftDay(next, -1)).d;
      const clamped = `${target}-${String(Math.min(partsOf(focusedDate).d, lastDay)).padStart(2, '0')}`;
      setViewingMonth(target);
      setFocusedDate(clamped);
      setPendingWeek(weekStart(clamped));
    },
    [viewingMonth, focusedDate],
  );

  const confirm = useCallback(() => {
    onOpenChange(false);
    onSelect(pendingWeek);
  }, [onOpenChange, onSelect, pendingWeek]);

  const cellAt = (row: number, col: number): HTMLElement | null => {
    if (row < 0 || row > 5 || col < 0 || col > 6) return null;
    return gridRef.current?.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`) ?? null;
  };

  const moveFocus = (dr: number, dc: number) => {
    const grid = gridRef.current;
    if (!grid) return;
    const current =
      grid.querySelector<HTMLElement>('.booking-week-picker__cell:focus') ??
      grid.querySelector<HTMLElement>('[data-col="0"][data-row="0"]');
    if (!current) return;
    const row = Number(current.dataset.row);
    const col = Number(current.dataset.col);
    const next = cellAt(row + dr, col + dc);
    if (!next) {
      // Move into the next/previous month: shift the focus by ±7 days and reload.
      const offset = (dc === 0 ? dr : 0) * 7 + (dc === 0 ? 0 : dc);
      const candidate = shiftDay(current.dataset.date ?? '', offset);
      setViewingMonth(candidate.slice(0, 7));
      setFocusedDate(candidate);
      setPendingWeek(weekStart(candidate));
      return;
    }
    const date = next.dataset.date ?? '';
    setFocusedDate(date);
    setPendingWeek(weekStart(date));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); moveFocus(0, -1); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); moveFocus(0, 1); return; }
    if (event.key === 'ArrowUp') { event.preventDefault(); moveFocus(-1, 0); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); moveFocus(1, 0); return; }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const edge = event.key === 'Home' ? cellAt(0, 0) : cellAt(5, 6);
      const date = edge?.dataset.date;
      if (!date) return;
      setFocusedDate(date);
      setPendingWeek(weekStart(date));
      return;
    }
    if (event.key === 'PageUp') { event.preventDefault(); changeMonth(event.shiftKey ? -12 : -1); return; }
    if (event.key === 'PageDown') { event.preventDefault(); changeMonth(event.shiftKey ? 12 : 1); return; }
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); confirm(); }
  };

  const cells = viewingMonth ? buildMonthGrid(viewingMonth) : [];
  const [year, month] = viewingMonth.split('-').map(Number);

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      className="booking-week-picker"
      width={540}
      eyebrow="跳转周次"
      title="选择目标周"
      description="点击任意日期，将跳转到该日期所在周（周一至周日）。"
      footer={
        <>
          <span className="booking-week-picker__legend">
            <span className="booking-week-picker__legend-dot" aria-hidden />
            <span>当天有献血车班次</span>
          </span>
          <p className="booking-week-picker__preview" role="status" aria-live="polite">
            {`将跳转至：${formatRange(pendingWeek || weekStart(today))}`}
          </p>
          <span className="spacer" />
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" onClick={confirm}>
            前往这一周
          </Button>
        </>
      }
    >
      <div className="stack-3">
        <div className="booking-week-picker__nav">
          <div className="booking-week-picker__month-wrap">
            <IconButton label="上个月" icon={ChevronLeftIcon} variant="ghost" onClick={() => changeMonth(-1)} />
            <strong className="booking-week-picker__month">{`${year} 年 ${month} 月`}</strong>
            <IconButton label="下个月" icon={ChevronRightIcon} variant="ghost" onClick={() => changeMonth(1)} />
          </div>
          {/* Native uses variant `quiet`, which the frozen Button does not offer. */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setViewingMonth(today.slice(0, 7));
              setPendingWeek(weekStart(today));
              setFocusedDate(today);
            }}
          >
            今天
          </Button>
        </div>
        <div className="booking-week-picker__weekdays" aria-hidden>
          {WEEKDAY_LABELS.map((label) => (
            <span className="booking-week-picker__weekday" key={label}>
              {label}
            </span>
          ))}
        </div>
        <div
          className="booking-week-picker__grid"
          role="grid"
          aria-label="日历日期"
          aria-multiselectable="true"
          ref={gridRef}
          onKeyDown={onKeyDown}
        >
          {Array.from({ length: 6 }, (_, row) => {
            const rowStart = cells[row * 7] ?? '';
            const rowIsPending = Boolean(rowStart) && rowStart === pendingWeek;
            return (
              <div className="booking-week-picker__row" role="row" key={rowStart || row}>
                {Array.from({ length: 7 }, (_, col) => {
                  const date = cells[row * 7 + col] ?? '';
                  const inMonth = date.slice(0, 7) === viewingMonth;
                  const hasEvent = dates.has(date);
                  const parts = partsOf(date);
                  return (
                    <button
                      type="button"
                      role="gridcell"
                      className="booking-week-picker__cell"
                      key={date || `${row}-${col}`}
                      data-date={date}
                      data-today={String(date === today)}
                      data-other={String(!inMonth)}
                      data-row={String(row)}
                      data-col={String(col)}
                      data-event={String(hasEvent)}
                      tabIndex={date === focusedDate ? 0 : -1}
                      aria-selected={rowIsPending}
                      aria-label={[
                        parts.y + ' 年 ' + parts.m + ' 月 ' + parts.d + ' 日',
                        inMonth ? '' : '（非本月）',
                        hasEvent ? '，当天有献血车班次' : '',
                        rowIsPending ? '，当前所选周次' : '',
                      ]
                        .filter(Boolean)
                        .join('')}
                      onClick={() => {
                        setFocusedDate(date);
                        setPendingWeek(rowStart);
                      }}
                    >
                      <span className="booking-week-picker__cell-num">{parts.d}</span>
                      {hasEvent ? <span className="booking-week-picker__cell-dot" aria-hidden /> : null}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
