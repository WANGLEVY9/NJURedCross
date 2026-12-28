'use client';

/**
 * Segmented — frozen contract: `role="tablist"` (aria-selected) when the choice
 * drives a panel, `role="radiogroup"` (aria-checked) when it is a plain choice.
 * Roving tabindex, Arrow/Home/End navigation, and a sliding thumb positioned
 * through CSSOM (CSP-safe, no SSR style attribute).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';
import { setCssVars } from '@/lib/use-css-vars';

export interface SegmentedItem {
  value: string;
  label: string;
  compactLabel?: string;
  /** 视觉角标（如待审批计数），不计入无障碍名。 */
  badge?: string;
  /** 覆盖无障碍名；缺省沿用 label（equal 布局）或按钮文本。 */
  ariaLabel?: string;
}

export interface SegmentedProps {
  items: SegmentedItem[];
  value: string;
  onChange?: (value: string) => void;
  ariaLabel?: string;
  describedBy?: string | null;
  role?: 'tablist' | 'radiogroup';
  layout?: 'inline' | 'equal';
  className?: string;
}

export function Segmented({ items, value, onChange, ariaLabel = '视图切换', describedBy = null, role = 'tablist', layout = 'inline', className }: SegmentedProps) {
  const equal = layout === 'equal';
  const isRadioGroup = role === 'radiogroup';
  const rootRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const activeIndex = Math.max(0, items.findIndex((item) => item.value === value));

  const position = useCallback(() => {
    const active = buttonsRef.current[activeIndex];
    if (!active) return;
    if (equal) {
      setCssVars(rootRef.current, { '--choice': activeIndex, '--choices': items.length });
      return;
    }
    setCssVars(thumbRef.current, { '--thumb-x': `${active.offsetLeft - 2}px`, '--thumb-w': `${active.offsetWidth}px` });
  }, [activeIndex, equal, items.length]);

  useLayoutEffect(position, [position]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(position);
    observer.observe(root);
    return () => observer.disconnect();
  }, [position]);

  const select = (next: string, focus = false) => {
    onChange?.(next);
    if (focus) buttonsRef.current[items.findIndex((item) => item.value === next)]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (activeIndex + delta + items.length) % items.length;
    const next = items[index];
    if (next) select(next.value, true);
  };

  return (
    <div
      ref={rootRef}
      role={role}
      aria-label={ariaLabel}
      aria-describedby={describedBy ?? undefined}
      onKeyDown={onKeyDown}
      data-slot="segmented"
      data-layout={layout}
      className={cn(
        'relative inline-flex items-center gap-0.5 rounded-control border border-line bg-surface-muted p-0.5',
        equal && 'grid w-full grid-cols-[repeat(var(--choices,2),minmax(0,1fr))]',
        className,
      )}
    >
      <span
        ref={thumbRef}
        aria-hidden
        data-slot="segmented-thumb"
        className={cn(
          'pointer-events-none absolute rounded-[calc(var(--control-radius)-2px)] bg-surface-raised shadow-e1 transition-[transform,width] duration-200 ease-out',
          equal
            ? 'inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/var(--choices,2))] translate-x-[calc(var(--choice,0)*100%)]'
            : 'inset-y-0.5 left-0 w-[var(--thumb-w,0px)] translate-x-[var(--thumb-x,0px)]',
        )}
      />
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            ref={(node) => {
              buttonsRef.current[index] = node;
            }}
            type="button"
            role={isRadioGroup ? 'radio' : 'tab'}
            data-value={item.value}
            aria-checked={isRadioGroup ? selected : undefined}
            aria-selected={isRadioGroup ? undefined : selected}
            aria-label={item.ariaLabel ?? (equal ? item.label : undefined)}
            tabIndex={selected || (activeIndex === 0 && index === 0) ? 0 : -1}
            onClick={() => select(item.value)}
            className={cn(
              'relative z-1 inline-flex h-8 items-center justify-center gap-1 rounded-[calc(var(--control-radius)-2px)] px-3 font-ui text-caption font-medium transition-colors duration-150 ease-out',
              selected ? 'text-ink' : 'text-muted hover:text-ink-secondary',
            )}
          >
            {equal && item.compactLabel ? (
              <>
                <span className="hidden sheet:inline">{item.label}</span>
                <span aria-hidden className="sheet:hidden">{item.compactLabel}</span>
              </>
            ) : (
              item.label
            )}
            {item.badge ? (
              <span aria-hidden className="segmented-badge">
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}