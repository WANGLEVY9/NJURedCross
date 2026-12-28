'use client';

/**
 * 日期时间字段 —— `ui/date-time-picker.js`（256 行）的 React 重实现。
 *
 * 原生 `enhanceDateTimeField(fieldNode)` 把一个 `input[type=datetime-local]` 渐进增强
 * 成「原生输入 + 选择日期与时间触发器 + 日历面板」。`Field` 没有这个入口（它的 `options`
 * 会变成 SelectMenu），所以这里按同一份布局与皮肤重建，并保留 `FieldHandle` 契约，
 * 让调用方仍能 `handle.control.reportValidity()`。
 *
 * 覆盖层选型：原生面板是 `fieldNode.append(trigger, popover)`，CSS 里
 * `.date-time-picker__popover` **没有 position:absolute**，即普通流内的展开面板；
 * 它非模态（靠 focusout 关闭、靠 window capture 的 Escape 遮蔽外层抽屉）。
 * 因此这里用**内联展开面板**而不是 openDrawer/openModal：再叠一层 Radix 覆盖层会
 * inert 掉抽屉正文、把非模态选择变成模态流程，并破坏 focusout 关闭语义。
 * 面板仍在抽屉的 FocusScope 内，无需自建焦点陷阱。
 *
 * 提交值：与原生逐字一致 —— `YYYY-MM-DDTHH:mm:ss` 写入控件，由浏览器按
 * datetime-local 规则归一（秒为 00 时会被省略），再经 input 事件交给调用方。
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FieldHandle } from '@/components/ui/field';
import { cn } from '@/lib/cn';

/** Field 的单行控制皮肤（ui/field.tsx:60 + h-10）；CONTROL 未导出，按域内约定照抄。 */
const CONTROL =
  'w-full rounded-control border border-line bg-surface-raised px-3 font-ui text-secondary text-ink transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-faint hover:border-line-hover focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted aria-[invalid=true]:border-error';

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

const daysInMonth = (year: number, month: number) =>
  [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

export interface DateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const dateString = ({ year, month, day }: Pick<DateTimeParts, 'year' | 'month' | 'day'>) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

/** date-time-picker.js:10-16，逐字。秒可省略，省略即 0。 */
export function parseDateTimeLocal(value: string | null | undefined): DateTimeParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(value ?? ''));
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part || 0));
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  return { year, month, day, hour, minute, second };
}

// UTC 只用于公历算术，绝不用于解析或序列化本地值；setUTCFullYear 保住 0001–0099 年。
function calendarDate(value: Pick<DateTimeParts, 'year' | 'month' | 'day'>): Date {
  const date = new Date(0);
  date.setUTCFullYear(value.year, value.month - 1, value.day);
  return date;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const TIME_LABELS = ['时', '分', '秒'];
const TIME_INVALID = '请输入有效时间：时 0–23，分和秒 0–59。';
const OUT_OF_RANGE = '所选日期与时间不在允许范围内。';
const TRIGGER_LABEL = '选择日期与时间';
const MAX_YEAR = 9999;

/** 周一为首列；月外格子保留为空 gridcell（render() 的 start/offset 循环）。 */
function calendarWeeks(draft: DateTimeParts): number[][] {
  const offset = (calendarDate({ ...draft, day: 1 }).getUTCDay() + 6) % 7;
  const count = daysInMonth(draft.year, draft.month);
  const weeks: number[][] = [];
  for (let start = 0; start < offset + count; start += 7) {
    const week: number[] = [];
    for (let column = 0; column < 7; column++) week.push(start + column - offset + 1);
    weeks.push(week);
  }
  return weeks;
}

interface PickerState {
  draft: DateTimeParts;
  selected: string;
  /** 打开时的时/分/秒初值；面板内三个 input 自持后续编辑（原生同款）。 */
  time: [string, string, string];
  error: string | null;
}

export interface DateTimeFieldProps {
  label?: string;
  labelHidden?: boolean;
  name: string;
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  min?: string | null;
  max?: string | null;
  autoComplete?: string;
  error?: string | null;
  /** 与 Field 同形：手输与面板「应用」都会触发。 */
  onInput?: (event: ChangeEvent<HTMLInputElement>) => void;
  className?: string;
}

export const DateTimeField = forwardRef<FieldHandle, DateTimeFieldProps>(function DateTimeField(
  {
    label,
    labelHidden = false,
    name,
    value,
    defaultValue,
    placeholder,
    hint,
    required = false,
    disabled = false,
    readOnly = false,
    min = null,
    max = null,
    autoComplete,
    error = null,
    onInput,
    className,
  },
  ref,
) {
  const id = useId();
  const controlId = `${id}-control`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const panelId = `${id}-panel`;
  const controlRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const timeRefs = useRef<(HTMLInputElement | null)[]>([]);
  const openRef = useRef(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [message, setMessage] = useState<string | null>(error);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [focusToken, setFocusToken] = useState(0);

  useEffect(() => setMessage(error), [error]);

  useImperativeHandle(
    ref,
    () => ({
      get control() {
        return controlRef.current;
      },
      setError(next: string | null) {
        setMessage(next || null);
      },
      focus() {
        controlRef.current?.focus();
      },
      get value() {
        return controlRef.current?.value ?? '';
      },
    }),
    [],
  );

  const unavailable = disabled || readOnly;
  const isOpen = picker !== null;

  const close = useCallback((restore: boolean) => {
    if (!openRef.current) return;
    openRef.current = false;
    setPicker(null);
    const target = returnFocusRef.current;
    if (restore && target?.isConnected) target.focus();
  }, []);

  // 原生 syncDisabled：控件被禁用/只读时立即收起面板（不归还焦点）。
  useEffect(() => {
    if (unavailable) close(false);
  }, [unavailable, close]);

  // 原生 render(true) 把焦点交给 roving tabindex 的那一天。
  useEffect(() => {
    if (!focusToken) return;
    gridRef.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
  }, [focusToken]);

  // 应用级 Escape 在 window capture 上运行；这里遮蔽它，让外层抽屉保持打开。
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      event.preventDefault();
      close(true);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [isOpen, close]);

  const focusDay = () => setFocusToken((token) => token + 1);

  const open = () => {
    if (unavailable) return;
    if (openRef.current) {
      close(true);
      return;
    }
    const control = controlRef.current;
    const now = new Date();
    const draft =
      parseDateTimeLocal(control?.value) ||
      parseDateTimeLocal(min) || {
        year: Math.max(1, Math.min(MAX_YEAR, now.getFullYear())),
        month: now.getMonth() + 1,
        day: now.getDate(),
        hour: now.getHours(),
        minute: now.getMinutes(),
        second: now.getSeconds(),
      };
    returnFocusRef.current = document.activeElement === control ? control : triggerRef.current;
    openRef.current = true;
    setPicker({
      draft,
      selected: dateString(draft),
      time: [pad(draft.hour), pad(draft.minute), pad(draft.second)],
      error: null,
    });
    focusDay();
  };

  const moveMonth = (delta: number, focus: boolean) => {
    if (!picker) return;
    const { draft } = picker;
    const monthIndex = (draft.year - 1) * 12 + draft.month - 1 + delta;
    if (monthIndex < 0 || monthIndex >= MAX_YEAR * 12) return;
    const year = Math.floor(monthIndex / 12) + 1;
    const month = (monthIndex % 12) + 1;
    setPicker({ ...picker, draft: { ...draft, year, month, day: Math.min(draft.day, daysInMonth(year, month)) } });
    if (focus) focusDay();
  };

  const selectDay = (day: number) => {
    if (!picker) return;
    const draft = { ...picker.draft, day };
    setPicker({ ...picker, draft, selected: dateString(draft) });
    focusDay();
  };

  const onDayKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!picker || event.altKey || event.ctrlKey || event.metaKey) return;
    const { draft } = picker;
    const weekday = (calendarDate(draft).getUTCDay() + 6) % 7;
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    const page = event.key === 'PageUp' || event.key === 'PageDown';
    if (!(event.key in deltas) && !page) return;
    event.preventDefault();
    event.stopPropagation();
    if (page) {
      moveMonth((event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1), true);
      return;
    }
    const date = calendarDate(draft);
    date.setUTCDate(date.getUTCDate() + deltas[event.key]);
    if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > MAX_YEAR) return;
    // 方向键只移动游标，不改 selected —— 与原生 Object.assign(draft, …) 一致。
    setPicker({
      ...picker,
      draft: { ...draft, year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() },
    });
    focusDay();
  };

  const onControlKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.altKey && event.key === 'ArrowDown') || event.key === 'F4') {
      event.preventDefault();
      open();
    }
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!openRef.current) return;
    // 原生焦点转移期间 activeElement 可能短暂为 body，优先 relatedTarget。
    if (event.relatedTarget) {
      if (!event.currentTarget.contains(event.relatedTarget)) close(false);
      return;
    }
    queueMicrotask(() => {
      if (!rootRef.current?.contains(document.activeElement)) close(false);
    });
  };

  /**
   * React 的 value tracker 会吞掉程序化赋值，用原生 setter 写入后再派发 input，
   * 让受控/非受控两种调用方都能收到与原生 dispatchEvent 等价的一次变更。
   */
  const commit = (next: string) => {
    const control = controlRef.current;
    if (!control) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(control, next);
    control.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const apply = () => {
    if (unavailable) {
      close(false);
      return;
    }
    if (!picker) return;
    const times = timeRefs.current.filter((input): input is HTMLInputElement => Boolean(input));
    const invalid = times.find((input) => !input.validity.valid || !Number.isInteger(input.valueAsNumber));
    if (invalid) {
      setPicker({ ...picker, error: TIME_INVALID });
      invalid.focus();
      return;
    }
    const next = `${dateString(picker.draft)}T${times.map((input) => pad(input.valueAsNumber)).join(':')}`;
    const control = controlRef.current;
    if (!control) return;
    const probe = control.cloneNode() as HTMLInputElement;
    probe.value = next;
    if (!parseDateTimeLocal(next) || !probe.validity.valid) {
      setPicker({ ...picker, error: OUT_OF_RANGE });
      return;
    }
    const changed = control.value !== probe.value;
    close(true);
    if (changed) commit(next);
  };

  const onTimeKey = (event: KeyboardEvent<HTMLInputElement>) => {
    // 草稿时间字段里的 Enter 不得提交外层表单。
    if (event.key !== 'Enter') return;
    event.preventDefault();
    apply();
  };

  const invalid = Boolean(message);
  const describedBy = [hint ? hintId : '', invalid ? errorId : ''].filter(Boolean).join(' ') || undefined;
  const weeks = picker ? calendarWeeks(picker.draft) : [];

  return (
    <div
      ref={rootRef}
      className={cn('date-time-field relative flex min-w-0 flex-col gap-1.5', className)}
      data-field-name={name}
      data-slot="field"
      onBlur={onBlur}
    >
      {label ? (
        <label htmlFor={controlId} className={cn('t-label flex items-center gap-1.5 text-ink-secondary', labelHidden && 'sr-only')}>
          <span>{label}</span>
          {required ? <span className="text-caption font-normal text-error">必填</span> : null}
        </label>
      ) : null}
      <input
        ref={controlRef}
        id={controlId}
        name={name}
        type="datetime-local"
        step={1}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        min={min ?? undefined}
        max={max ?? undefined}
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className={cn(CONTROL, 'h-10 min-w-0 max-w-full [&::-webkit-calendar-picker-indicator]:hidden', invalid && 'border-error')}
        onChange={(event) => onInput?.(event)}
        onKeyDown={onControlKey}
        data-slot="field-control"
      />
      <Button
        ref={triggerRef}
        size="sm"
        variant="secondary"
        className="date-time-field__trigger self-start"
        disabled={unavailable}
        aria-haspopup="dialog"
        aria-controls={panelId}
        aria-expanded={isOpen}
        onClick={open}
      >
        {TRIGGER_LABEL}
      </Button>
      {picker ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={TRIGGER_LABEL}
          className="date-time-field__popover w-full max-w-[22rem] rounded-lg border border-line-strong bg-surface-raised p-3 text-ink shadow-e3 tabular-nums"
        >
          <div className="row-2 row-between mb-2">
            <Button
              size="sm"
              variant="secondary"
              aria-label="上个月"
              disabled={picker.draft.year === 1 && picker.draft.month === 1}
              onClick={() => moveMonth(-1, false)}
            >
              ‹
            </Button>
            <strong id={`${panelId}-title`} aria-live="polite" className="t-strong">
              {`${pad(picker.draft.year, 4)}年${picker.draft.month}月`}
            </strong>
            <Button
              size="sm"
              variant="secondary"
              aria-label="下个月"
              disabled={picker.draft.year === MAX_YEAR && picker.draft.month === 12}
              onClick={() => moveMonth(1, false)}
            >
              ›
            </Button>
          </div>
          <div ref={gridRef} className="date-time-field__grid" role="grid" aria-labelledby={`${panelId}-title`}>
            <div role="row" className="grid grid-cols-7">
              {WEEKDAYS.map((text) => (
                <span key={text} role="columnheader" className="py-2 text-center text-secondary text-ink-secondary">
                  {text}
                </span>
              ))}
            </div>
            {weeks.map((week, index) => (
              <div key={index} role="row" className="grid grid-cols-7">
                {week.map((day, column) => {
                  const inMonth = day > 0 && day <= daysInMonth(picker.draft.year, picker.draft.month);
                  const cellDate = dateString({ ...picker.draft, day });
                  return (
                    <div
                      key={column}
                      role="gridcell"
                      className="date-time-field__cell"
                      aria-selected={inMonth ? cellDate === picker.selected : undefined}
                    >
                      {inMonth ? (
                        <button
                          type="button"
                          data-day={day}
                          tabIndex={day === picker.draft.day ? 0 : -1}
                          aria-label={cellDate}
                          className="date-time-field__day"
                          onClick={() => selectDay(day)}
                          onKeyDown={onDayKey}
                        >
                          {day}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-3 border-t border-line py-3">
            {TIME_LABELS.map((labelText, index) => (
              <label key={labelText} htmlFor={`${panelId}-time-${index}`} className="grid gap-1 text-secondary text-ink-secondary">
                {labelText}
                <input
                  ref={(node) => {
                    timeRefs.current[index] = node;
                  }}
                  id={`${panelId}-time-${index}`}
                  type="number"
                  min={0}
                  max={index ? 59 : 23}
                  step={1}
                  required
                  inputMode="numeric"
                  aria-label={labelText}
                  defaultValue={picker.time[index]}
                  className={cn(CONTROL, 'h-9')}
                  onKeyDown={onTimeKey}
                />
              </label>
            ))}
          </div>
          <p id={`${panelId}-error`} role="alert" hidden={!picker.error} className="mb-3 text-body text-error">
            {picker.error}
          </p>
          <div className="row-2 row-end">
            <Button size="sm" variant="secondary" onClick={() => close(true)}>
              取消
            </Button>
            <Button size="sm" variant="primary" onClick={apply}>
              应用
            </Button>
          </div>
        </div>
      ) : null}
      {hint ? (
        <p id={hintId} className="t-caption t-muted">
          {hint}
        </p>
      ) : null}
      <p id={errorId} role="alert" aria-live="polite" hidden={!invalid} className="t-caption flex items-center gap-1.5 text-error">
        {invalid ? (
          <>
            <AlertCircle aria-hidden className="size-3.5" />
            <span>{message}</span>
          </>
        ) : null}
      </p>
    </div>
  );
});