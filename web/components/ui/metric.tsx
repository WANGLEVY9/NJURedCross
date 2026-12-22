'use client';

/**
 * Metric — frozen contract: numeric values count up on first paint and on
 * `setValue`, `animate: false` renders the final number immediately (console
 * summary metrics use this so polling never re-animates). Numbers use the data
 * role (sans + tabular figures), never the editorial serif.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { DUR, prefersReducedMotion } from '@/lib/motion';
import { useCssVars } from '@/lib/use-css-vars';

export interface MetricHandle {
  setValue: (next: number) => void;
}

export interface MetricProps {
  label: string;
  value: number | string;
  unit?: string;
  hint?: ReactNode;
  tone?: '' | 'success' | 'warning' | 'error' | 'info' | 'accent';
  onClick?: () => void;
  decimals?: number;
  animate?: boolean;
  className?: string;
}

const TONE: Record<string, string> = {
  '': 'text-ink',
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-error',
  info: 'text-info',
  accent: 'text-accent',
};

function format(value: number, decimals: number): string {
  return new Intl.NumberFormat('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
}

export const Metric = forwardRef<MetricHandle, MetricProps>(function Metric(
  { label, value, unit = '', hint = null, tone = '', onClick, decimals = 0, animate = true, className },
  ref,
) {
  const numeric = typeof value === 'number' && Number.isFinite(value);
  const [display, setDisplay] = useState<number>(numeric && animate ? 0 : Number(value));
  const frameRef = useRef<number | null>(null);
  const fromRef = useRef<number>(numeric && animate ? 0 : Number(value));

  const countTo = useCallback(
    (target: number) => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      if (!animate || prefersReducedMotion()) {
        fromRef.current = target;
        setDisplay(target);
        return;
      }
      const from = fromRef.current;
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / DUR.crossfade);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = from + (target - from) * eased;
        fromRef.current = current;
        setDisplay(current);
        if (progress < 1) frameRef.current = requestAnimationFrame(step);
        else {
          frameRef.current = null;
          fromRef.current = target;
          setDisplay(target);
        }
      };
      frameRef.current = requestAnimationFrame(step);
    },
    [animate],
  );

  useEffect(() => {
    if (numeric) countTo(value as number);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [numeric, value, countTo]);

  useImperativeHandle(ref, () => ({ setValue: (next: number) => countTo(next) }), [countTo]);

  const text = numeric ? format(display, decimals) : String(value);
  const body = (
    <>
      <p className="t-label text-muted">{label}</p>
      <div className="mt-1 flex items-baseline gap-1">
        <span className={cn('font-data text-h2 font-semibold tabular-nums', TONE[tone] ?? TONE[''])} data-slot="metric-value">
          {text}
        </span>
        {unit ? <span className="t-caption text-muted">{unit}</span> : null}
      </div>
      <div className="mt-1 min-h-4">{hint ? <span className="t-caption t-muted">{hint}</span> : null}</div>
      {onClick ? <ArrowRight aria-hidden className="absolute right-3 top-3 size-4 text-faint" /> : null}
    </>
  );

  const classes = cn(
    'relative flex flex-col rounded-lg border border-line bg-surface-raised p-4 text-left transition-[border-color,box-shadow] duration-200 ease-out',
    onClick && 'cursor-pointer hover:border-line-hover hover:shadow-e1',
    className,
  );

  return onClick ? (
    <button type="button" onClick={onClick} className={classes} data-clickable="true" data-slot="metric">
      {body}
    </button>
  ) : (
    <div className={classes} data-slot="metric">
      {body}
    </div>
  );
});

export function MetricRow({ children, columns }: { children: ReactNode; columns?: number }) {
  const ref = useCssVars<HTMLDivElement>({ '--metric-cols': columns ?? null });
  return (
    <div ref={ref} data-slot="metric-row" className="grid gap-3 grid-cols-[repeat(var(--metric-cols,2),minmax(0,1fr))] max-sheet:grid-cols-2 max-sheet:gap-2.5">
      {children}
    </div>
  );
}