'use client';

/**
 * SelectMenu — port of the native `selectMenu()` contract.
 *
 * A combobox trigger sits over a visually hidden native <select>. The select
 * stays the value and validity source, so form submission, `reportValidity()`
 * and reading `.control.value` keep working exactly as they do natively.
 * Search only filters the visible choices; it never changes the stable values.
 */
import { forwardRef, useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface SelectMenuOption {
  value: string;
  label: string;
  disabled?: boolean;
  description?: string;
}

export interface SelectMenuProps {
  options: readonly SelectMenuOption[];
  id: string;
  name?: string;
  /** Names the trigger, the listbox and the search box, as the native label does. */
  label: string;
  value?: string;
  defaultValue?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Omit to let the choice count decide: search appears above seven options. */
  searchable?: boolean | null;
  placeholder?: string;
  className?: string;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
}

const SEARCH_THRESHOLD = 7;
const TYPEAHEAD_RESET_MS = 700;

const fold = (text: string) => text.normalize('NFKC').trim().toLocaleLowerCase();

/**
 * React remembers the value it last wrote to a controlled control and swallows
 * events that look like duplicates. Assigning through the prototype setter
 * leaves that tracker stale, so the dispatched event is delivered as a real
 * change and `event.target.value` is already the new value.
 */
function commitValue(select: HTMLSelectElement, next: string) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, next);
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

export const SelectMenu = forwardRef<HTMLSelectElement, SelectMenuProps>(function SelectMenu(
  {
    options,
    id,
    name,
    label,
    value,
    defaultValue,
    required = false,
    disabled = false,
    invalid = false,
    describedBy,
    searchable = null,
    placeholder,
    className,
    triggerRef,
    onChange,
  },
  ref,
) {
  const uid = useId();
  const listId = `${uid}-list`;
  const optionId = useCallback((index: number) => `${listId}-${index}`, [listId]);

  const selectRef = useRef<HTMLSelectElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const prefixRef = useRef('');
  const lastKeyRef = useRef(0);

  const [current, setCurrent] = useState(value ?? defaultValue ?? '');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [keyboard, setKeyboard] = useState(false);
  const [validityInvalid, setValidityInvalid] = useState(false);

  useEffect(() => {
    if (value !== undefined) setCurrent(value);
  }, [value]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const searchEnabled = searchable ?? options.length > SEARCH_THRESHOLD;
  const selectedIndex = options.findIndex((option) => option.value === current);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const rows = useMemo(() => {
    const needle = fold(query);
    return options.flatMap((option, index) => (!needle || fold(option.label).includes(needle) ? [{ option, index }] : []));
  }, [options, query]);

  const allowed = useMemo(() => rows.filter(({ option }) => !option.disabled).map(({ index }) => index), [rows]);
  const highlighted = allowed.includes(active) ? active : allowed.includes(selectedIndex) ? selectedIndex : (allowed[0] ?? -1);

  useEffect(() => {
    if (!open || highlighted < 0) return;
    listRef.current?.querySelector<HTMLElement>('[data-highlighted="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, highlighted]);

  const openMenu = useCallback(
    (viaKeyboard: boolean) => {
      if (disabled) return;
      setQuery('');
      setKeyboard(viaKeyboard);
      setOpen(true);
    },
    [disabled],
  );

  const choose = useCallback(
    (index: number) => {
      const option = options[index];
      if (!option || option.disabled) return;
      setCurrent(option.value);
      setValidityInvalid(false);
      if (selectRef.current) commitValue(selectRef.current, option.value);
      setOpen(false);
      triggerBtnRef.current?.focus();
    },
    [options],
  );

  const navigate = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    const inSearch = event.currentTarget === searchRef.current;
    const key = event.key;

    if (key === 'ArrowDown' || key === 'ArrowUp' || ((key === 'Home' || key === 'End') && !inSearch)) {
      event.preventDefault();
      const pool = open ? allowed : options.flatMap((option, index) => (option.disabled ? [] : [index]));
      const base = open ? highlighted : pool.includes(selectedIndex) ? selectedIndex : (pool[0] ?? -1);
      const position = pool.indexOf(base);
      const next =
        key === 'Home'
          ? pool[0]
          : key === 'End'
            ? pool[pool.length - 1]
            : pool[Math.max(0, Math.min(pool.length - 1, position + (key === 'ArrowDown' ? 1 : -1)))];
      if (!open) openMenu(true);
      setActive(next ?? -1);
      return;
    }
    if (key === 'Escape') {
      if (!open) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerBtnRef.current?.focus();
      return;
    }
    if (key === 'Tab') {
      setOpen(false);
      return;
    }
    if (key === 'Enter' || (key === ' ' && !inSearch)) {
      event.preventDefault();
      if (open) choose(highlighted);
      else openMenu(true);
      return;
    }
    if (inSearch) return;
    if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      if (!open) openMenu(true);
      if (searchEnabled) {
        setQuery((text) => text + key);
        return;
      }
      const stamp = Date.now();
      prefixRef.current = stamp - lastKeyRef.current > TYPEAHEAD_RESET_MS ? key : prefixRef.current + key;
      lastKeyRef.current = stamp;
      const target = fold(prefixRef.current);
      const index = options.findIndex((option) => !option.disabled && fold(option.label).startsWith(target));
      if (index >= 0) setActive(index);
    }
  };

  const invalidState = invalid || validityInvalid;

  return (
    <div className="select-menu" data-slot="select-menu">
      <select
        ref={(node) => {
          selectRef.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) ref.current = node;
        }}
        id={id}
        name={name}
        required={required}
        disabled={disabled}
        value={current}
        onChange={(event) => {
          // The select is always controlled by `current`, so it needs a handler even
          // when the call site is uncontrolled and passes no onChange.
          setCurrent(event.target.value);
          onChange?.(event);
        }}
        onInvalid={(event) => {
          event.preventDefault();
          setValidityInvalid(true);
          triggerBtnRef.current?.focus();
        }}
        aria-hidden="true"
        tabIndex={-1}
        className="select-menu__native"
        data-slot="field-control"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>

      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery('');
        }}
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            ref={(node) => {
              triggerBtnRef.current = node;
              if (triggerRef) triggerRef.current = node;
            }}
            id={`${id}-trigger`}
            role="combobox"
            className={cn('select-menu__trigger', className, invalidState && 'border-error')}
            aria-label={label}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-required={required}
            aria-invalid={invalidState || undefined}
            aria-describedby={describedBy}
            aria-activedescendant={open && highlighted >= 0 ? optionId(highlighted) : undefined}
            disabled={disabled}
            data-slot="field-trigger"
            onPointerDown={() => setKeyboard(false)}
            onKeyDown={navigate}
          >
            <span className="select-menu__value">{selected?.label || placeholder || '请选择'}</span>
            <ChevronDown aria-hidden className="ico ico--sm flex-none text-faint" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            role="presentation"
            className={cn('select-menu__popup', searchEnabled && 'is-searchable')}
            data-keyboard={keyboard ? 'true' : undefined}
            align="start"
            sideOffset={6}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              if (searchEnabled) searchRef.current?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              // Radix runs this after dismissal. A click or Tab may already
              // have moved the user into the next field. Keep that focus.
              const active = document.activeElement;
              if (!active || active === document.body || (event.target instanceof Element && event.target.contains(active))) {
                triggerBtnRef.current?.focus({ preventScroll: true });
              }
            }}
          >
            {searchEnabled ? (
              <div className="select-menu__search-wrap">
                <Search aria-hidden className="ico ico--sm flex-none text-faint" />
                <input
                  ref={searchRef}
                  type="search"
                  className="select-menu__search"
                  placeholder="输入关键词筛选"
                  autoComplete="off"
                  aria-label={`搜索${label}`}
                  aria-controls={listId}
                  aria-activedescendant={highlighted >= 0 ? optionId(highlighted) : undefined}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={navigate}
                />
              </div>
            ) : null}
            <div id={listId} ref={listRef} role="listbox" aria-label={label} className="select-menu__list">
              {rows.map(({ option, index }) => (
                <div
                  key={option.value || `option-${index}`}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === selectedIndex}
                  aria-disabled={option.disabled || undefined}
                  aria-label={option.label}
                  className="select-menu__option"
                  data-highlighted={index === highlighted ? 'true' : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(index)}
                  onPointerEnter={() => {
                    if (!option.disabled) setActive(index);
                  }}
                >
                  <span>{option.label}</span>
                  {option.description ? (
                    <span className="select-menu__description" aria-hidden="true">
                      {option.description}
                    </span>
                  ) : null}
                  {index === selectedIndex ? <Check aria-hidden className="ico ico--sm flex-none" /> : null}
                </div>
              ))}
            </div>
            <p className="select-menu__empty" role="status" hidden={rows.length > 0}>
              没有匹配项，试试其他关键词
            </p>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
});
