'use client';

/**
 * Shared pieces for the operations domain (overview / admin / audit).
 *
 * Everything here is either a native primitive the frozen React set does not
 * cover yet (definition list, timeline) or page-local native logic that is not
 * exported from `@njuredcross/shared` (board aggregation, audit range start).
 * The logic is ported, never re-invented: line references point at the native
 * source each piece mirrors.
 */
import { useCallback, useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { CONSOLE_SECTIONS } from '@njuredcross/shared/console-sections';
import type { LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants, type ButtonVariantProps } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { cn } from '@/lib/cn';
import { leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { fullDateTime } from '@njuredcross/shared/format';
import { ConsoleLink } from '../console-link';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import { isConsoleMigrated } from '../routes';
import type { TodoGroup, TodoPayload } from '../todos';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const CloseIcon = CONSOLE_ICONS.close ?? FALLBACK_ICON;
const ClockIcon = CONSOLE_ICONS.clock ?? FALLBACK_ICON;

/**
 * One `paint` phase per page: the first meaningful frame after the route's
 * content mounts (same double-rAF probe as the portal pilot).
 */
export function useOpsPaint(): void {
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

/**
 * Programmatic navigation: migrated console routes stay in the router, anything
 * else leaves through the single document boundary. Both are timed.
 */
export function useOpsGo(): (href: string) => void {
  const router = useRouter();
  const route = usePathname();
  return useCallback(
    (href: string) => {
      void timeBrowserPhase(route, 'navigation', () => {
        if (isConsoleMigrated(href)) router.push(href);
        else leaveTo(href);
      });
    },
    [route, router],
  );
}

/* ---- Region rendering ---------------------------------------------------- */

/**
 * The frozen `AsyncRegion` body driven by an *external* controller, so a page
 * head can reload several regions at once (native `refreshAll`). Loading,
 * empty, fatal and refresh-error states are identical to `AsyncRegion`: the
 * skeleton only shows before the first success, and a failed refresh keeps the
 * data on screen with its own retry below it.
 */
export function OpsRegion<T>({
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
    <div className={cn('flex flex-col gap-3', className)} aria-busy={region.loading || undefined} data-slot="region">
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

/**
 * A console destination rendered with the frozen button styling. `ButtonLink`
 * decides migration against the *portal* registry, so console links go through
 * `ConsoleLink` instead.
 */
export function OpsLinkButton({
  href,
  children,
  variant = 'ghost',
  size = 'sm',
  icon: Icon,
  iconAfter: IconAfter,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  icon?: LucideIcon;
  iconAfter?: LucideIcon;
} & Pick<ButtonVariantProps, 'variant' | 'size'>) {
  return (
    <ConsoleLink href={href} className={cn(buttonVariants({ variant, size }), className)}>
      {Icon ? <Icon aria-hidden className="size-4" /> : null}
      <span>{children}</span>
      {IconAfter ? <IconAfter aria-hidden className="size-4" /> : null}
    </ConsoleLink>
  );
}

/* ---- Definition list (primitives.js:854-868) ----------------------------- */

export interface OpsFact {
  label: string;
  value: ReactNode;
}

export function OpsFacts({ items, className }: { items: OpsFact[]; className?: string }) {
  return (
    <dl className={className ? `ops-facts ${className}` : 'ops-facts'}>
      {items.map((item) => (
        <div className="ops-facts__row" key={item.label}>
          <dt className="t-caption t-muted">{item.label}</dt>
          <dd className="t-secondary">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ---- Timeline (primitives.js:644-669) ------------------------------------ */

export interface OpsTimelineItem {
  key: string;
  title: string;
  description?: string;
  at?: string;
  state?: 'done' | 'blocked' | 'active' | 'pending';
  badge?: ReactNode;
}

export function OpsTimeline({ items }: { items: OpsTimelineItem[] }) {
  return (
    <div className="ops-timeline">
      {items.map((item) => {
        const state = item.state ?? 'pending';
        const Node = state === 'done' ? CheckIcon : state === 'blocked' ? CloseIcon : ClockIcon;
        return (
          <div className="ops-timeline__item" data-state={state} key={item.key}>
            <span className="ops-timeline__node" aria-hidden>
              <Node className="size-2.5" />
            </span>
            <div className="ops-timeline__body">
              <div className="row-2 row-wrap">
                <b className="t-secondary t-strong">{item.title}</b>
                {item.badge}
              </div>
              {item.description ? <p className="t-caption">{item.description}</p> : null}
              {item.at ? <p className="t-caption t-faint">{fullDateTime(item.at)}</p> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---- Permission denial (SPEC §4, main.js:108) ---------------------------- */

/**
 * Every console scope denial lands on `/console/overview?forbidden=<scope>`.
 * The query must produce a visible explanation, never a silent redirect.
 */
export function OpsForbiddenNotice({ scope }: { scope: string }) {
  const section = CONSOLE_SECTIONS.find((entry) => entry.scope === scope);
  const name = section?.label ?? scope;
  return (
    <Notice tone="warning" title="没有访问该板块的权限" className="ops-forbidden">
      <p>
        当前账号缺少「{name}」板块的访问权限（权限标识 <code className="ops-code">{scope}</code>），已返回运营总览。
      </p>
      <p className="t-caption t-muted">
        如需开通，请联系超级管理员在管理员中心调整账号权限；总览只展示当前账号可读取的数据。
      </p>
    </Notice>
  );
}

/** Result vocabulary shared by the audit table and the overview timeline. */
export function OpsResultBadge({ result }: { result?: string }) {
  if (!result) return <Badge tone="neutral">未记录</Badge>;
  return <Badge tone={result === 'success' ? 'success' : 'error'}>{result}</Badge>;
}

/* ---- Page-local native helpers ------------------------------------------ */

/**
 * overview.js:23-26 — the server nests board aggregation under `stats.groups`;
 * both shapes are accepted so a nesting change never blanks the overview.
 */
export function boardGroups(payload: TodoPayload | null | undefined): TodoGroup[] {
  const groups = payload?.groups ?? payload?.stats?.groups;
  return Array.isArray(groups) ? groups : [];
}

/** overview.js:29 — each board key counts once. */
export function boardCount(groups: TodoGroup[], keys: string[]): number {
  return keys.reduce((sum, key) => sum + (groups.find((group) => group.key === key)?.count || 0), 0);
}

/**
 * audit.js:22-27 — the range filter is an ISO timestamp computed client-side;
 * the server only ever receives `after`/`before`, never a `range` parameter.
 */
export function rangeStart(value: string): string | undefined {
  const days = Number(value);
  if (!Number.isSafeInteger(days) || days < 1) return undefined;
  return new Date(Date.now() - days * 86_400_000).toISOString();
}