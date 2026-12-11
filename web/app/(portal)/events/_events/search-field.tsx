'use client';

/**
 * Search field — port of ui/search-field.js:4-23.
 *
 * One input contract: 180ms debounce, IME composition never emits half a word,
 * Enter emits immediately, the clear button restores focus and emits at once,
 * and `setValue` writes the box silently (chip removal / 清除筛选 must not
 * re-trigger a search). The pending timer is cleared on unmount.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ChangeEvent, type CompositionEvent, type KeyboardEvent } from 'react';
import { shellIcon } from '@/components/shell/icons';
import { cn } from '@/lib/cn';

const SearchIcon = shellIcon('search');
const CloseIcon = shellIcon('close');
const DELAY_MS = 180;

const INPUT =
  'h-10 w-full rounded-control border border-line bg-surface-raised pl-9 pr-10 font-ui text-secondary text-ink transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-faint hover:border-line-hover focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring';

export interface SearchFieldHandle {
  /** Writes the box without emitting, as the native node.setValue does. */
  setValue: (value: string) => void;
  focus: () => void;
}

export interface SearchFieldProps {
  value: string;
  label: string;
  placeholder?: string;
  onSearch: (value: string) => void;
  className?: string;
}

export const SearchField = forwardRef<SearchFieldHandle, SearchFieldProps>(function SearchField(
  { value, label, placeholder, onSearch, className },
  ref,
) {
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composingRef = useRef(false);
  const searchRef = useRef(onSearch);

  useEffect(() => {
    searchRef.current = onSearch;
  }, [onSearch]);

  // An external write (chip removal, 清除筛选, a history entry) adopts the new
  // value silently; typing keeps its own local text until the debounce fires.
  if (lastValue !== value) {
    setLastValue(value);
    setText(value);
  }

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const setValue = useCallback(
    (next: string) => {
      clearTimer();
      setText(next);
    },
    [clearTimer],
  );

  useImperativeHandle(ref, () => ({ setValue, focus: () => inputRef.current?.focus() }), [setValue]);

  useEffect(() => clearTimer, [clearTimer]);

  const emit = (next: string) => {
    clearTimer();
    searchRef.current(next);
  };

  const schedule = () => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      searchRef.current(inputRef.current?.value ?? '');
    }, DELAY_MS);
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    setText(event.target.value);
    clearTimer();
    if (!composingRef.current && !(event.nativeEvent as InputEvent).isComposing) schedule();
  };

  const onCompositionStart = () => {
    composingRef.current = true;
    clearTimer();
  };

  const onCompositionEnd = (event: CompositionEvent<HTMLInputElement>) => {
    composingRef.current = false;
    setText(event.currentTarget.value);
    schedule();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !composingRef.current && !event.nativeEvent.isComposing) emit(event.currentTarget.value);
  };

  const onClear = () => {
    setValue('');
    inputRef.current?.focus();
    emit('');
  };

  return (
    <div className={cn('search-field', className)}>
      <SearchIcon className="ico ico--sm" />
      <input
        ref={inputRef}
        className={cn('input', INPUT)}
        type="search"
        value={text}
        placeholder={placeholder ?? label}
        autoComplete="off"
        aria-label={label}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onCompositionStart={onCompositionStart}
        onCompositionEnd={onCompositionEnd}
      />
      <button type="button" className="search-field__clear" aria-label="清除搜索" hidden={!text} onClick={onClear}>
        <CloseIcon className="ico ico--sm" />
      </button>
    </div>
  );
});