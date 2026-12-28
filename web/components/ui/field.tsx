'use client';

/**
 * Field — frozen contract: the returned handle exposes `.control` and
 * `.setError(message)`. Setting an error wires `aria-invalid` on the control and
 * `aria-describedby` to a `role="alert"` slot; clearing it removes both.
 * React equivalent: `ref.current.control` / `ref.current.setError(...)`, plus a
 * declarative `error` prop for form libraries.
 *
 * Choice fields render a SelectMenu combobox over a hidden native select, so
 * `.control` stays the select (value + validity) while `.focus()` lands on the
 * visible trigger.
 */
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { AlertCircle, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { SelectMenu } from './select-menu';

export type FieldOption = string | { value: string; label: string; disabled?: boolean; description?: string };

export interface FieldHandle {
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  setError: (message: string | null) => void;
  focus: () => void;
  value: string;
}

export interface FieldProps {
  label?: string;
  /** Keeps the label for assistive tech but hides it visually, as filter bars do. */
  labelHidden?: boolean;
  name: string;
  type?: string;
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  multiline?: boolean;
  rows?: number;
  options?: FieldOption[] | null;
  /** Choice fields are comboboxes; omit to let the option count decide (>7). */
  searchable?: boolean | null;
  disabled?: boolean;
  readOnly?: boolean;
  icon?: LucideIcon;
  min?: number | string | null;
  max?: number | string | null;
  step?: number | string | null;
  autoComplete?: string;
  inputMode?: 'text' | 'numeric' | 'decimal' | 'tel' | 'email' | 'url' | 'search';
  maxLength?: number;
  error?: string | null;
  onInput?: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  className?: string;
  children?: ReactNode;
}

const CONTROL =
  'w-full rounded-control border border-line bg-surface-raised px-3 font-ui text-secondary text-ink transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-faint hover:border-line-hover focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted aria-[invalid=true]:border-error';

export const Field = forwardRef<FieldHandle, FieldProps>(function Field(
  {
    label,
    labelHidden = false,
    name,
    type = 'text',
    value,
    defaultValue,
    placeholder,
    hint,
    required = false,
    multiline = false,
    rows = 4,
    options = null,
    searchable = null,
    disabled = false,
    readOnly = false,
    icon: Icon,
    min = null,
    max = null,
    step = null,
    autoComplete,
    inputMode,
    maxLength,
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
  const controlRef = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [message, setMessage] = useState<string | null>(error);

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
        // A choice field hides its select, so focus must land on the trigger.
        (triggerRef.current ?? controlRef.current)?.focus();
      },
      get value() {
        return controlRef.current?.value ?? '';
      },
    }),
    [],
  );

  const invalid = Boolean(message);
  const describedBy = [hint ? hintId : '', invalid ? errorId : ''].filter(Boolean).join(' ') || undefined;
  const shared = {
    id: controlId,
    name,
    required,
    disabled,
    'aria-describedby': describedBy,
    'aria-invalid': invalid || undefined,
    className: cn(CONTROL, 'h-10', invalid && 'border-error'),
  };

  let control: ReactNode;
  if (options) {
    control = (
      <SelectMenu
        ref={(node) => {
          controlRef.current = node;
        }}
        triggerRef={triggerRef}
        id={controlId}
        name={name}
        label={label || name}
        options={options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option))}
        searchable={searchable}
        required={required}
        disabled={disabled}
        invalid={invalid}
        describedBy={describedBy}
        placeholder={placeholder}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        onChange={onInput}
        className={cn(CONTROL, 'h-10', invalid && 'border-error')}
      />
    );
  } else if (multiline) {
    control = (
      <textarea
        {...shared}
        ref={(node) => {
          controlRef.current = node;
        }}
        className={cn(CONTROL, 'min-h-24 py-2', invalid && 'border-error')}
        rows={rows}
        readOnly={readOnly}
        placeholder={placeholder}
        maxLength={maxLength}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        onChange={onInput}
        data-slot="field-control"
      />
    );
  } else {
    control = (
      <input
        {...shared}
        ref={(node) => {
          controlRef.current = node;
        }}
        type={type}
        placeholder={placeholder}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        min={min ?? undefined}
        max={max ?? undefined}
        step={step ?? undefined}
        maxLength={maxLength}
        autoComplete={autoComplete}
        inputMode={inputMode}
        readOnly={readOnly}
        onChange={onInput}
        data-slot="field-control"
      />
    );
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)} data-field-name={name} data-slot="field">
      {label ? (
        <label htmlFor={options ? `${controlId}-trigger` : controlId} className={cn('t-label flex items-center gap-1.5 text-ink-secondary', labelHidden && 'sr-only')}>
          <span>{label}</span>
          {required ? <span className="text-caption font-normal text-error">必填</span> : null}
        </label>
      ) : null}
      {Icon && !multiline && !options ? (
        <div className="relative flex items-center">
          <Icon aria-hidden className="pointer-events-none absolute left-3 size-4 text-faint" />
          <div className="w-full [&_[data-slot=field-control]]:pl-9">{control}</div>
        </div>
      ) : (
        control
      )}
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

/**
 * Read-only information block — flat muted panel, not a disabled input, and not
 * in the tab order. Keeps `.control` / `.setError` for call-site parity.
 */
export const ReadonlyField = forwardRef<FieldHandle, { label?: string; name?: string; value: string; hint?: string; icon?: LucideIcon; className?: string }>(
  function ReadonlyField({ label, name = '', value, hint, icon: Icon, className }, ref) {
    const id = useId();
    useImperativeHandle(
      ref,
      () => ({
        control: null,
        setError() {
          /* read-only information is never validated */
        },
        focus() {
          /* intentionally out of the tab order */
        },
        value,
      }),
      [value],
    );
    return (
      <div className={cn('flex flex-col gap-1.5', className)} data-slot="readonly-field">
        {label ? <span className="t-label text-ink-secondary">{label}</span> : null}
        <div className="flex items-center gap-2 rounded-control bg-surface-muted px-3 py-2.5">
          {Icon ? <Icon aria-hidden className="size-4 text-faint" /> : null}
          <span id={id} className="t-body text-ink" data-field-name={name}>
            {value}
          </span>
        </div>
        {hint ? <p className="t-caption t-muted">{hint}</p> : null}
      </div>
    );
  },
);