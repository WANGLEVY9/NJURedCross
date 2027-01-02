'use client';

/**
 * community-bits.tsx — Slice A frozen domain primitives (CONSOLE_COMMUNITY_SPEC.md §6.2).
 *
 * Shared by the complete legacy branch and the birthday tab shell / B·C regions.
 * Models the house precedents `_support/support-bits.tsx` (paint / region /
 * failure) and `_materials/bits.tsx` (CopyableCode + flash relay). Nothing here
 * re-declares shell geometry or another domain's classes.
 *
 * CSP: dynamic values go through CSSOM (`useCssVars`) or SVG presentation
 * attributes; never a visible `style={{…}}` attribute.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { int } from '@njuredcross/shared/format';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { cn } from '@/lib/cn';
import { timeBrowserPhase } from '@/lib/telemetry';
import { prefersReducedMotion } from '@/lib/motion';
import { useCssVars } from '@/lib/use-css-vars';
import type { ApiError } from '@/lib/api';
import type { ConsoleFlash } from '../flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';

const CopyIcon = CONSOLE_ICONS.copy ?? FALLBACK_ICON;

/* --------------------------------------------------------------------------
   Paint telemetry — one 'paint' phase per route mount (never an 'api' wrapper).
   -------------------------------------------------------------------------- */

export function useCommunityPaint(): void {
  const route = usePathname();
  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);
}

/* --------------------------------------------------------------------------
   CommunityRegion — loading / empty / error / retry contract (§4.6).
   Skeleton only on first load; refresh failure keeps data + appends ErrorState.
   -------------------------------------------------------------------------- */

export function CommunityRegion<T>({
  region,
  errorTitle,
  skeleton,
  children,
  className,
}: {
  region: AsyncRegionController<T>;
  errorTitle: string;
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-4', className)} aria-busy={region.loading || undefined} data-slot="region">
      {region.loading && !region.loaded ? (skeleton ?? <SkeletonRows count={4} />) : null}
      {region.data !== undefined ? children(region.data) : null}
      {region.error ? <ErrorState title={errorTitle} error={region.error} onRetry={region.reload} /> : null}
      {region.refreshError ? (
        <div data-slot="region-refresh-error">
          <ErrorState title={errorTitle} error={region.refreshError} onRetry={region.reload} />
        </div>
      ) : null}
    </div>
  );
}

/** Native `reportError(error, title)` — offline gets its own headline (§4.6). */
export function communityFailure(error: unknown, title: string): ConsoleFlash {
  const failure = error as ApiError;
  return {
    tone: 'error',
    title: failure?.isOffline ? '网络连接中断' : title,
    message: failure?.message || '请稍后重试，或联系平台管理员。',
  };
}

/* --------------------------------------------------------------------------
   Flash relay — OverlayHost renders drawer bodies outside FlashProvider, so a
   drawer-body component cannot call useFlash(). The branch (inside the shell)
   binds notify once; domain bits relay through it (same pattern as materials).
   -------------------------------------------------------------------------- */

let flashRelay: ((flash: ConsoleFlash) => void) | null = null;

export function bindCommunityFlash(notify: ((flash: ConsoleFlash) => void) | null): void {
  flashRelay = notify;
}

export function notifyCommunity(flash: ConsoleFlash): void {
  flashRelay?.(flash);
}

/* --------------------------------------------------------------------------
   patchQuery — URL-addressable tab / subview writes via history.replaceState
   (§4.4 / A4: browsing must NOT add history entries, never a Next navigation).
   -------------------------------------------------------------------------- */

export function patchQuery(patch: Record<string, string | null>): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  // Let the App Router merge its own state and update useSearchParams listeners.
  window.history.replaceState(null, '', url.pathname + url.search + url.hash);
}

/* --------------------------------------------------------------------------
   DefinitionList — read-only term/description rows (native definitionList).
   -------------------------------------------------------------------------- */

export function DefinitionList({ rows, className }: { rows: ([string, ReactNode] | null | false)[]; className?: string }) {
  const items = rows.filter(Boolean) as [string, ReactNode][];
  return (
    <dl className={cn('grid gap-2', className)} data-slot="definition-list">
      {items.map(([term, value]) => (
        <div key={term} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2 last:border-b-0 last:pb-0">
          <dt className="t-caption t-muted">{term}</dt>
          <dd className="t-secondary text-right text-ink-secondary">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* --------------------------------------------------------------------------
   CopyableCode — native copyableCode; awaits the clipboard and reports success
   / failure (materials D9 parity). Falls back to selecting the text.
   -------------------------------------------------------------------------- */

export function CopyableCode({ value, label = '编号', className }: { value: string; label?: string; className?: string }) {
  const codeRef = useRef<HTMLElement | null>(null);
  const [status, setStatus] = useState('');
  const text = String(value ?? '');

  const selectText = useCallback(() => {
    const node = codeRef.current;
    const selection = typeof window === 'undefined' ? null : window.getSelection();
    if (!node || !selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  }, []);

  const copy = useCallback(async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setStatus(`已复制${label} ${text}`);
      notifyCommunity({ tone: 'success', title: `已复制${label}`, message: text });
    } catch {
      selectText();
      setStatus(`复制失败，请手动选择${label} ${text}`);
      notifyCommunity({ tone: 'warning', title: `复制失败，请手动选择${label}`, message: text });
    }
  }, [label, selectText, text]);

  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <button
        type="button"
        onClick={() => void copy()}
        title="复制"
        aria-label={`复制${label} ${text}`}
        className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface-muted px-2 py-0.5 transition-colors duration-150 ease-out hover:border-line-hover"
      >
        <code className="t-data" ref={codeRef}>{text}</code>
        <CopyIcon aria-hidden className="size-3.5 text-faint" />
      </button>
      <span className="sr-only" role="status" aria-live="polite">{status}</span>
    </span>
  );
}

/* --------------------------------------------------------------------------
   DonutChart — matching composition (native ui/chart.js donutChart, §7 F5).
   Frozen here so the legacy matching region AND slice C's matching-region share
   one implementation; no cross-domain import of `_activity/charts.tsx` and no
   re-declaration of activity's `.donut` classes (Tailwind + CSSOM only).
   -------------------------------------------------------------------------- */

export interface DonutSegment {
  label: string;
  value: number;
  color?: string;
}

const DONUT_SIZE = 148;
const DONUT_THICKNESS = 14;

function DonutArc({
  segment,
  index,
  radius,
  circumference,
  center,
  thickness,
  offset,
  total,
  onHover,
}: {
  segment: DonutSegment;
  index: number;
  radius: number;
  circumference: number;
  center: number;
  thickness: number;
  offset: number;
  total: number;
  onHover: (index: number | null) => void;
}) {
  const [grown, setGrown] = useState(false);
  const portion = total > 0 ? (Number(segment.value) || 0) / total : 0;
  const arc = circumference * portion;

  useEffect(() => {
    const timer = window.setTimeout(() => setGrown(true), prefersReducedMotion() ? 0 : index * 90);
    return () => window.clearTimeout(timer);
  }, [index]);

  if (portion <= 0) return null;
  return (
    <circle
      cx={center}
      cy={center}
      r={radius}
      fill="none"
      stroke={segment.color || 'var(--accent)'}
      strokeWidth={thickness}
      strokeLinecap="butt"
      strokeDasharray={`${(grown ? arc : 0).toFixed(2)} ${circumference.toFixed(2)}`}
      strokeDashoffset={`${(-circumference * offset).toFixed(2)}`}
      transform={`rotate(-90 ${center} ${center})`}
      className="cursor-pointer transition-[stroke-width,stroke-dasharray] duration-200 ease-out"
      onPointerEnter={() => onHover(index)}
      onPointerLeave={() => onHover(null)}
    />
  );
}

function LegendRow({ segment, color }: { segment: DonutSegment; color: string }) {
  const swatchRef = useCssVars<HTMLSpanElement>({ '--swatch': color });
  return (
    <div className="flex items-center gap-2">
      <span ref={swatchRef} className="size-2 flex-none rounded-xs bg-[var(--swatch)]" />
      <span className="t-caption flex-1 line-clamp-1">{segment.label}</span>
      <span className="t-data">{int(segment.value)}</span>
    </div>
  );
}

export function DonutChart({
  segments,
  centerValue,
  centerLabel = '',
  size = DONUT_SIZE,
  thickness = DONUT_THICKNESS,
}: {
  segments: DonutSegment[];
  centerValue?: string | number;
  centerLabel?: string;
  size?: number;
  thickness?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = segments.reduce((sum, segment) => sum + (Number(segment.value) || 0), 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  const shown = active === null ? null : segments[active];
  const fallback = centerValue === undefined ? int(total) : String(centerValue);
  const portions = segments.map((segment) => (total > 0 ? (Number(segment.value) || 0) / total : 0));

  return (
    <div className="flex flex-wrap items-center gap-6" data-slot="donut">
      <div className="relative grid flex-none place-items-center">
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={centerLabel || '构成图'}>
          <circle cx={center} cy={center} r={radius} fill="none" stroke="var(--skeleton-base)" strokeWidth={thickness} />
          {segments.map((segment, index) =>
            portions[index] <= 0 ? null : (
              <DonutArc
                key={`${segment.label}:${index}`}
                segment={segment}
                index={index}
                radius={radius}
                circumference={circumference}
                center={center}
                thickness={active === index ? thickness + 3 : thickness}
                offset={portions.slice(0, index).reduce((sum, portion) => sum + portion, 0)}
                total={total}
                onHover={setActive}
              />
            ),
          )}
        </svg>
        <div className="absolute flex flex-col items-center">
          <b className="t-h2 t-data">{shown ? int(shown.value) : fallback}</b>
          <span className="t-caption">{shown ? shown.label : centerLabel}</span>
        </div>
      </div>
      <div className="grid min-w-40 flex-1 gap-2">
        {segments.map((segment, index) => (
          <LegendRow key={`${segment.label}:${index}`} segment={segment} color={segment.color || 'var(--accent)'} />
        ))}
      </div>
    </div>
  );
}