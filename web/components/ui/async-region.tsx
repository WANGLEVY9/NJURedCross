'use client';

/**
 * asyncRegion — the React counterpart of console/lib.js.
 *
 * Guarantees every data region implements loading / empty / error / retry:
 *  - a sequence guard drops out-of-order responses (poll + manual refresh);
 *  - the skeleton shows only before the first successful load, never over data;
 *  - on failure with data already on screen the data stays and a refresh error
 *    with its own retry is appended below it;
 *  - a failure with no data, or a 401/403, clears the region so a stale or
 *    unauthorised view is never left behind;
 *  - `lazy` defers the first load until `ensureLoaded()` (tab panels).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import type { ErrorLike } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from './button';
import { ErrorState } from './error-state';
import { Metric, type MetricProps } from './metric';
import { SkeletonRows } from './skeleton';

export interface AsyncRegionState<T> {
  data: T | undefined;
  /** Fatal error: nothing is displayed. */
  error: ErrorLike | null;
  /** Non-fatal error: data stays on screen, retry is offered below it. */
  refreshError: ErrorLike | null;
  loading: boolean;
  loaded: boolean;
  started: boolean;
}

export interface UseAsyncRegionOptions<T> {
  load: (context: { fresh: boolean }) => Promise<T>;
  lazy?: boolean;
}

export interface AsyncRegionController<T> extends AsyncRegionState<T> {
  reload: () => Promise<void>;
  ensureLoaded: () => void;
  redraw: () => void;
  redrawKey: number;
}

export function useAsyncRegion<T>({ load, lazy = false }: UseAsyncRegionOptions<T>): AsyncRegionController<T> {
  const [state, setState] = useState<AsyncRegionState<T>>({
    data: undefined,
    error: null,
    refreshError: null,
    loading: false,
    loaded: false,
    started: false,
  });
  const [redrawKey, setRedrawKey] = useState(0);
  const sequence = useRef(0);
  const loadedRef = useRef(false);
  const startedRef = useRef(false);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  const reload = useCallback(async () => {
    const fresh = startedRef.current;
    startedRef.current = true;
    const current = ++sequence.current;
    setState((previous) => ({ ...previous, loading: true, started: true, refreshError: null }));
    try {
      const data = await loadRef.current({ fresh });
      if (current !== sequence.current) return;
      loadedRef.current = true;
      setState({ data, error: null, refreshError: null, loading: false, loaded: true, started: true });
    } catch (error) {
      if (current !== sequence.current) return;
      const failure = error as ErrorLike;
      const mustClear = !loadedRef.current || failure?.status === 401 || failure?.status === 403;
      if (mustClear) {
        loadedRef.current = false;
        setState({ data: undefined, error: failure, refreshError: null, loading: false, loaded: false, started: true });
      } else {
        setState((previous) => ({ ...previous, loading: false, refreshError: failure }));
      }
    }
  }, []);

  const ensureLoaded = useCallback(() => {
    if (!startedRef.current) void reload();
  }, [reload]);

  const redraw = useCallback(() => setRedrawKey((value) => value + 1), []);

  useEffect(() => {
    if (!lazy) void reload();
  }, [lazy, reload]);

  return { ...state, reload, ensureLoaded, redraw, redrawKey };
}

export interface AsyncRegionProps<T> extends UseAsyncRegionOptions<T> {
  errorTitle?: string;
  skeleton?: ReactNode;
  children: (data: T, context: { reload: () => Promise<void>; redraw: () => void }) => ReactNode;
  className?: string;
}

export function AsyncRegion<T>({ load, lazy = false, errorTitle = '这个区域无法加载', skeleton, children, className }: AsyncRegionProps<T>) {
  const region = useAsyncRegion<T>({ load, lazy });
  return (
    <div className={cn('flex flex-col gap-3', className)} aria-busy={region.loading || undefined} data-slot="region">
      {region.loading && !region.loaded ? (skeleton ?? <SkeletonRows count={4} />) : null}
      {region.data !== undefined ? children(region.data, { reload: region.reload, redraw: region.redraw }) : null}
      {region.error ? <ErrorState title={errorTitle} error={region.error} onRetry={region.reload} /> : null}
      {region.refreshError ? (
        <div data-slot="region-refresh-error">
          <ErrorState title={errorTitle} error={region.refreshError} onRetry={region.reload} />
        </div>
      ) : null}
    </div>
  );
}

/** Refresh affordance bound to a region's own reload function. */
export function ReloadAction({ reload, label = '刷新' }: { reload: () => void | Promise<void>; label?: string }) {
  return (
    <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => void reload()}>
      {label}
    </Button>
  );
}

/** Operational counts must be correct immediately: no count-up animation. */
export function SummaryMetric(props: Omit<MetricProps, 'animate'>) {
  return <Metric {...props} animate={false} />;
}