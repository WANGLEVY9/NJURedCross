'use client';

/**
 * 时长字段组（切片 E 独占）—— 三个原生纯 DOM 工厂的 React 重实现：
 *  - `pages/hours-fields.js`（36 行）：单条明细的七字段三段式表单
 *  - `pages/service-date-fields.js`（35 行）：正式工作日期的「一行一次服务」列表
 *  - `pages/bulk-hours-fields.js`（41 行）：批量修改，逐字段勾选后才可编辑
 *
 * 它们都 `return node`（DOM 节点 + `.control`），§7.4 禁止转发，只能在 React 侧重写。
 *
 * 契约 7：原生靠闭包可变状态（`inputs[]`、`enabled Set`）；这里全部改成
 * **父组件持有的受控草稿** `HoursDraft`，子组件只发 `onChange`，不跨组件改状态。
 *
 * 日期为什么不是 `input[type=date]`：原生 service-date-fields.js:5 注明日期文本
 * 可能带服务时段（`2026-10-10 14:00–17:00`），必须原样保留，所以是文本行列表。
 * 行数组由父持有，`values.dates` 始终是 `joinDateLines(lines)` 的投影，避免两份真相。
 */
import { useId, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field } from '@/components/ui/field';
import { dateLines, hoursValuesError, HOUR_VALUE_KEYS, HOURS_FIELD_LIMITS, type HoursValueKey, type HoursValues } from './service-state';

/** 行数组 → 提交值：逐行 trim、丢空行、`\n` 连接（service-date-fields.js:22）。 */
export function joinDateLines(lines: string[]): string {
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

/** 一份可编辑草稿：七字段值 + 日期行数组。 */
export interface HoursDraft {
  values: HoursValues;
  lines: string[];
}

export function makeHoursDraft(values: HoursValues): HoursDraft {
  const lines = dateLines(values.dates);
  return { values, lines: lines.length ? lines : [''] };
}

/** 提交用的值：日期以行数组为准（清空多余行即移除）。 */
export function draftValues(draft: HoursDraft): HoursValues {
  return { ...draft.values, dates: joinDateLines(draft.lines) };
}

export function hoursDraftError(draft: HoursDraft): string | null {
  return hoursValuesError(draftValues(draft));
}

/** 只覆盖勾选字段（bulk-hours-fields.js:39）。 */
export function bulkPatch(enabled: readonly HoursValueKey[], draft: HoursDraft): Partial<HoursValues> {
  const values = draftValues(draft);
  const patch: Partial<HoursValues> = {};
  for (const key of HOUR_VALUE_KEYS) {
    if (enabled.includes(key)) patch[key] = values[key];
  }
  return patch;
}

interface FieldDefinition {
  key: HoursValueKey;
  label: string;
  numeric: boolean;
  multiline: boolean;
  rows: number;
  hint: string;
}

const HINTS: Partial<Record<HoursValueKey, string>> = {
  dates: '每个日期和时段单独一行。',
  work: '填写本次实际完成的服务内容。',
};

const LABELS: Record<HoursValueKey, string> = {
  location: '具体工作地点',
  dates: '正式工作日期',
  trainingHours: '培训时长',
  travelHours: '交通时长',
  serviceHours: '服务时长',
  work: '志愿者具体工作内容',
  remark: '备注',
};

export function hoursFieldLabel(key: HoursValueKey): string {
  return LABELS[key];
}

/** hours-fields.js:8-16 的定义序与 rows 规则，逐字。 */
const SINGLE_DEFINITIONS: FieldDefinition[] = HOUR_VALUE_KEYS.map((key) => ({
  key,
  label: LABELS[key],
  numeric: key.endsWith('Hours'),
  multiline: !key.endsWith('Hours'),
  rows: key === 'location' ? 2 : key === 'work' || key === 'remark' ? 4 : 2,
  hint: HINTS[key] ?? '',
}));

/** bulk-hours-fields.js:5-13：地点是单行，工作内容/备注是 2 行 textarea。 */
const BULK_DEFINITIONS: FieldDefinition[] = HOUR_VALUE_KEYS.map((key) => ({
  key,
  label: LABELS[key],
  numeric: key.endsWith('Hours'),
  multiline: key === 'dates' || key === 'work' || key === 'remark',
  rows: key === 'dates' ? 3 : 2,
  hint: key === 'work' ? '' : (HINTS[key] ?? ''),
}));

const HOUR_KEYS: HoursValueKey[] = ['trainingHours', 'travelHours', 'serviceHours'];

/* ------------------------------------------------------------------ *
 *  正式工作日期列表
 * ------------------------------------------------------------------ */

/** Field 的单行控制皮肤（ui/field.tsx:60 + h-10）；日期行是裸 input，照抄同一份。 */
const DATE_INPUT =
  'h-10 w-full rounded-control border border-line bg-surface-raised px-3 font-ui text-secondary text-ink transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-faint hover:border-line-hover focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted aria-[invalid=true]:border-error';

export interface ServiceDateListProps {
  lines: string[];
  onChange: (lines: string[]) => void;
  disabled?: boolean;
  error?: string | null;
  name?: string;
}

/**
 * service-date-fields.js 的受控版。第一行必填（原生 `required: index===1`），
 * 合计超过 4000 字由父级用 `hoursDraftError` 阻断，这里只负责显示。
 */
export function ServiceDateList({ lines, onChange, disabled = false, error = null, name = 'dates' }: ServiceDateListProps): ReactElement {
  const id = useId();
  const rows = lines.length ? lines : [''];

  const setLine = (index: number, value: string) => {
    const next = rows.slice();
    next[index] = value;
    onChange(next);
  };

  return (
    <div className="service-date-field flex flex-col gap-1.5" data-slot="field" data-field-name={name}>
      <span className="t-label flex items-center gap-1.5 text-ink-secondary" id={`${id}-label`}>
        <span>正式工作日期</span>
        <span className="text-caption font-normal text-error">必填</span>
      </span>
      <div className="service-date-list stack-2" role="group" aria-labelledby={`${id}-label`}>
        {rows.map((line, index) => (
          // 行没有稳定 id：新增/清空都按位置渲染，key 用下标与原生 inputs[] 一致。
          <label key={index} className="service-date-line row-2 row-top">
            <span className="t-caption w-14 flex-none pt-2.5">{`日期 ${index + 1}`}</span>
            <input
              className={DATE_INPUT}
              type="text"
              name={`${name}-${index + 1}`}
              value={line}
              maxLength={HOURS_FIELD_LIMITS.dates}
              disabled={disabled}
              required={index === 0}
              aria-label={`正式工作日期 ${index + 1}`}
              aria-invalid={error ? true : undefined}
              placeholder="2026-10-10 14:00–17:00"
              onChange={(event) => setLine(index, event.target.value)}
            />
          </label>
        ))}
      </div>
      <div>
        <Button
          size="sm"
          variant="secondary"
          disabled={disabled}
          onClick={() => {
            onChange([...rows, '']);
          }}
        >
          ＋ 添加日期
        </Button>
      </div>
      <p className="t-caption t-muted">每次服务一行，可保留日期后的时段。清空多余行即可移除。</p>
      <p role="alert" aria-live="polite" hidden={!error} className="t-caption flex items-center gap-1.5 text-error">
        {error ?? ''}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  单条明细字段组
 * ------------------------------------------------------------------ */

export interface HoursFieldsProps {
  draft: HoursDraft;
  onChange: (draft: HoursDraft) => void;
  disabled?: boolean;
  integerTraining?: boolean;
  /** 阻断性校验错误，显示在表单顶部（原生靠 reportValidity 的气泡）。 */
  error?: string | null;
  namePrefix?: string;
  className?: string;
}

/** hours-fields.js:23-26 的三段式：服务安排 / 时长记录 / 工作内容与备注。 */
export function HoursFields({ draft, onChange, disabled = false, error = null, namePrefix = 'hours', integerTraining = false, className }: HoursFieldsProps): ReactElement {
  const setValue = (key: HoursValueKey, value: string) => {
    onChange({ ...draft, values: { ...draft.values, [key]: value } });
  };
  const setLines = (lines: string[]) => {
    onChange({ ...draft, lines, values: { ...draft.values, dates: joinDateLines(lines) } });
  };

  const renderField = (definition: FieldDefinition) => {
    const { key, label, numeric, multiline, rows, hint } = definition;
    if (key === 'dates') {
      return (
        <ServiceDateList
          key={key}
          lines={draft.lines}
          onChange={setLines}
          disabled={disabled}
          error={error && error.includes('正式工作日期') ? error : null}
          name={`${namePrefix}-dates`}
        />
      );
    }
    return (
      <Field
        key={key}
        name={`${namePrefix}-${key}`}
        label={label}
        type={numeric ? 'number' : 'text'}
        value={draft.values[key]}
        required={key !== 'remark'}
        multiline={multiline}
        rows={rows}
        maxLength={numeric ? undefined : HOURS_FIELD_LIMITS[key]}
        min={numeric ? 0 : null}
        step={key === 'trainingHours' && integerTraining ? 1 : numeric ? 'any' : null}
        hint={hint}
        disabled={disabled}
        className={numeric ? 'hours-fields__hour' : undefined}
        data-hour-field={numeric ? key : undefined}
        onInput={(event) => setValue(key, event.target.value)}
      />
    );
  };

  const byKey = new Map(SINGLE_DEFINITIONS.map((definition) => [definition.key, definition]));

  return (
    <div className={`hours-fields stack-4${className ? ` ${className}` : ''}`}>
      {error ? (
        <p role="alert" className="t-caption text-error">
          {error}
        </p>
      ) : null}
      <section className="hours-fields__section stack-3">
        <h3 className="hours-fields__heading t-h4 text-ink">服务安排</h3>
        {renderField(byKey.get('location') as FieldDefinition)}
        {renderField(byKey.get('dates') as FieldDefinition)}
      </section>
      <section className="hours-fields__section stack-3">
        <h3 className="hours-fields__heading t-h4 text-ink">时长记录</h3>
        <div className="hours-fields__hours grid gap-3 sm:grid-cols-3">{HOUR_KEYS.map((key) => renderField(byKey.get(key) as FieldDefinition))}</div>
      </section>
      <section className="hours-fields__section stack-3">
        <h3 className="hours-fields__heading t-h4 text-ink">工作内容与备注</h3>
        {renderField(byKey.get('work') as FieldDefinition)}
        {renderField(byKey.get('remark') as FieldDefinition)}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  批量修改字段组
 * ------------------------------------------------------------------ */

export interface BulkHoursFieldsProps {
  draft: HoursDraft;
  onChange: (draft: HoursDraft) => void;
  enabled: HoursValueKey[];
  onEnabledChange: (enabled: HoursValueKey[]) => void;
  disabled?: boolean;
  error?: string | null;
  namePrefix?: string;
}

/**
 * bulk-hours-fields.js：未勾选的字段一律 disabled，`patch()` 只取勾选键。
 * 原生 `valid()` 在「一个都没勾」时报 '请至少勾选一个要批量修改的字段。'，
 * 这里由父级用同一个错误串驱动 `error`。
 */
export function BulkHoursFields({
  draft,
  onChange,
  enabled,
  onEnabledChange,
  disabled = false,
  error = null,
  namePrefix = 'bulk',
}: BulkHoursFieldsProps): ReactElement {
  const setValue = (key: HoursValueKey, value: string) => {
    onChange({ ...draft, values: { ...draft.values, [key]: value } });
  };
  const setLines = (lines: string[]) => {
    onChange({ ...draft, lines, values: { ...draft.values, dates: joinDateLines(lines) } });
  };
  const toggle = (key: HoursValueKey, checked: boolean) => {
    onEnabledChange(checked ? [...enabled, key] : enabled.filter((item) => item !== key));
  };

  return (
    <div className="stack-3">
      <p className="t-caption t-muted">只勾选需要统一修改的字段。</p>
      <p role="alert" aria-live="polite" hidden={!error} className="field__error t-caption text-error">
        {error ?? ''}
      </p>
      {BULK_DEFINITIONS.map((definition) => {
        const { key, label, numeric, multiline, rows, hint } = definition;
        const on = enabled.includes(key);
        const locked = disabled || !on;
        return (
          <div key={key} className={`service-bulk-field stack-2${on ? ' is-enabled' : ''}`}>
            <Checkbox
              className="service-bulk-toggle"
              label={`修改${label}`}
              checked={on}
              disabled={disabled}
              aria-label={`批量修改${label}`}
              onCheckedChange={(checked) => toggle(key, checked === true)}
            />
            {key === 'dates' ? (
              <ServiceDateList lines={draft.lines} onChange={setLines} disabled={locked} name={`${namePrefix}-dates`} />
            ) : (
              <Field
                name={`${namePrefix}-${key}`}
                label={label}
                labelHidden
                type={numeric ? 'number' : 'text'}
                value={draft.values[key]}
                multiline={multiline}
                rows={rows}
                maxLength={numeric ? undefined : HOURS_FIELD_LIMITS[key]}
                min={numeric ? 0 : null}
                step={numeric ? 'any' : null}
                hint={hint}
                disabled={locked}
                onInput={(event) => setValue(key, event.target.value)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export const BULK_FIELD_EMPTY_ERROR = '请至少勾选一个要批量修改的字段。';