'use client';

/**
 * Navigation rail + mobile dock — port of `public/app/console/shell.js:82-213`
 * and `:143-147`.
 *
 * The section map is never redeclared here: labels, groups, icons, scopes and
 * legacy-alias highlighting all come from `@njuredcross/shared/console-sections`
 * (a verbatim forward of `public/app/console/navigation.js`), and visibility is
 * `visibleConsoleSections(hasPermission)`.
 */
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { consoleSection, visibleConsoleSections, type ConsoleSection } from '@njuredcross/shared/console-sections';
import { Button } from '@/components/ui/button';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { Tooltip } from '@/components/ui/tooltip';
import { hasPermission } from '@/lib/console-access';
import { ConsoleLink, warmConsoleRoute } from './console-link';
import { CONSOLE_ICONS, FALLBACK_ICON } from './icons';
import { CONSOLE_DOCK_PATHS, CONSOLE_HOME, CONSOLE_WORKSPACE_NAME } from './routes';

const DoorIcon = CONSOLE_ICONS.door;
const ExternalIcon = CONSOLE_ICONS.external;
const CloseIcon = CONSOLE_ICONS.close;
const ChevronDownIcon = CONSOLE_ICONS.chevronDown;
const ChevronLeftIcon = CONSOLE_ICONS.chevronLeft;
const MenuIcon = CONSOLE_ICONS.menu;

export interface RailCount {
  count: number;
  alert: boolean;
}

/** Native `brandLockup({ className: 'nav__brand-text', href: '/console/overview' })`. */
function ConsoleBrand() {
  return (
    <ConsoleLink href={CONSOLE_HOME} className="brand-lockup nav__brand-text" aria-label="南京大学红十字会首页">
      {/* The emblem lives on the native asset origin (nginx serves /assets/*). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="brand-lockup__emblem" src="/assets/nju-red-cross-emblem-128.webp" alt="" width={52} height={52} decoding="async" />
      <span className="brand-lockup__text">
        <b className="brand-lockup__cn">南京大学红十字会</b>
        <span className="brand-lockup__en">Red Cross Society of Nanjing University</span>
      </span>
    </ConsoleLink>
  );
}

/**
 * One rail entry. Warming follows native exactly: a 180ms hover/focus dwell
 * fires once per destination, leaving cancels it, and the read stays gated on a
 * live session inside `warmConsoleRoute`.
 */
function RailItem({
  item,
  active,
  count,
  onNavigate,
}: {
  item: ConsoleSection;
  active: boolean;
  count?: RailCount;
  onNavigate?: () => void;
}) {
  const Icon = CONSOLE_ICONS[item.iconName] ?? FALLBACK_ICON;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warmed = useRef(false);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const start = useCallback(() => {
    if (warmed.current || timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      warmed.current = true;
      warmConsoleRoute(item.path);
    }, 180);
  }, [item.path]);

  useEffect(() => stop, [stop]);

  return (
    <Tooltip content={item.description}>
      <ConsoleLink
        href={item.path}
        className="nav__item"
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        data-alert={count?.count ? (count.alert ? 'true' : 'false') : undefined}
        onPointerEnter={start}
        onPointerDown={start}
        onFocus={start}
        onPointerLeave={stop}
        onBlur={stop}
        onClick={onNavigate}
      >
        <Icon aria-hidden className="ico ico--sm" />
        <span className="nav__item-label">{item.label}</span>
        <span className="nav__item-count" aria-hidden>
          {count?.count ? count.count : ''}
        </span>
      </ConsoleLink>
    </Tooltip>
  );
}

/** The grouped section list; group order and labels come from the section map. */
function ConsoleSections({ pathname, counts, onNavigate }: { pathname: string; counts: ReadonlyMap<string, RailCount>; onNavigate?: () => void }) {
  const activePath = consoleSection(pathname)?.path;
  const sections = visibleConsoleSections(hasPermission);

  return (
    <div className="nav__scroll">
      {sections.map((item, index) => {
        const group = item.group || '';
        const previous = index > 0 ? sections[index - 1].group || '' : '';
        const heading = group && group !== previous ? group : null;
        return (
          <div key={item.path} className="contents">
            {heading ? <p className="nav__group t-label">{heading}</p> : null}
            <RailItem item={item} active={activePath === item.path} count={counts.get(item.path)} onNavigate={onNavigate} />
          </div>
        );
      })}
    </div>
  );
}

/** The full rail: brand · workspace switcher · sections · health · collapse. */
export function ConsoleNav({
  pathname,
  counts,
  health,
  mobileOpen,
  onToggleCollapse,
  onWorkspaceMenu,
  onCloseMobile,
  onNavigate,
  navRef,
}: {
  pathname: string;
  counts: ReadonlyMap<string, RailCount>;
  health: ReactNode;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onWorkspaceMenu: (trigger: HTMLElement) => void;
  onCloseMobile: () => void;
  onNavigate?: () => void;
  navRef?: (node: HTMLElement | null) => void;
}) {
  return (
    <aside
      className="nav"
      id="console-navigation"
      aria-label="管理端导航"
      ref={navRef}
      role={mobileOpen ? 'dialog' : undefined}
      aria-modal={mobileOpen ? true : undefined}
    >
      <div className="nav__brand">
        <ConsoleBrand />
        <button type="button" className="icon-btn icon-btn--mobile nav__close" aria-label="关闭导航" onClick={onCloseMobile}>
          <CloseIcon aria-hidden className="ico ico--sm" />
        </button>
      </div>

      <button type="button" className="nav__workspace" onClick={(event) => onWorkspaceMenu(event.currentTarget)}>
        <span aria-hidden className="status-dot text-accent" />
        <span className="nav__workspace-text">
          <small>当前工作区</small>
          <b title={CONSOLE_WORKSPACE_NAME}>{CONSOLE_WORKSPACE_NAME}</b>
        </span>
        <ChevronDownIcon aria-hidden className="ico ico--sm" />
      </button>

      <ConsoleSections pathname={pathname} counts={counts} onNavigate={onNavigate} />

      <div className="nav__foot">
        <div className="nav__health">{health}</div>
        {/* Cross-surface: the portal is a different shell and style bundle, so
            this must stay a full document load (native shell.js:206). */}
        <ConsoleLink className="nav__item" href="/">
          <DoorIcon aria-hidden className="ico ico--sm" />
          <span className="nav__item-label">打开公众端</span>
          <ExternalIcon aria-hidden className="ico ico--sm" />
        </ConsoleLink>
      </div>

      <button type="button" className="nav__collapse" aria-label="折叠导航" onClick={onToggleCollapse}>
        <ChevronLeftIcon aria-hidden className="ico ico--sm" />
      </button>
    </aside>
  );
}

/** Mobile dock: three shortcuts plus 「全部模块」 (native shell.js:143-147). */
export function ConsoleDock({
  pathname,
  mobileOpen,
  onOpenAll,
  dockRef,
}: {
  pathname: string;
  mobileOpen: boolean;
  onOpenAll: () => void;
  dockRef?: (node: HTMLElement | null) => void;
}) {
  const activePath = consoleSection(pathname)?.path;
  const items = visibleConsoleSections(hasPermission).filter((item) => CONSOLE_DOCK_PATHS.includes(item.path));
  const quickActive = items.some((item) => item.path === activePath);

  return (
    <nav className="mobile-dock mobile-dock--console" aria-label="常用管理模块" ref={dockRef}>
      {items.map((item) => {
        const Icon = CONSOLE_ICONS[item.iconName] ?? FALLBACK_ICON;
        return (
          <ConsoleLink
            key={item.path}
            href={item.path}
            className="mobile-dock__item"
            aria-current={activePath === item.path ? 'page' : undefined}
            onPointerEnter={() => warmConsoleRoute(item.path)}
            onFocus={() => warmConsoleRoute(item.path)}
          >
            <Icon aria-hidden className="ico" />
            <span>{item.label}</span>
          </ConsoleLink>
        );
      })}
      <button
        type="button"
        className="mobile-dock__item"
        aria-label="全部模块"
        aria-controls="console-navigation"
        aria-expanded={mobileOpen}
        data-active={quickActive ? undefined : 'true'}
        onClick={onOpenAll}
      >
        <MenuIcon aria-hidden className="ico" />
        <span>全部模块</span>
      </button>
    </nav>
  );
}

/**
 * Rail foot health line (native shell.js:164, :684-698): connecting → checking →
 * connected, or an error state with its own retry. Never hidden on failure.
 */
export function RailHealth({
  label,
  tone,
  live,
  onRetry,
}: {
  label: string;
  tone: 'neutral' | 'warning' | 'success' | 'error';
  live?: boolean;
  onRetry?: () => void;
}) {
  return (
    <>
      <StatusIndicator label={label} tone={tone} live={live} />
      {onRetry ? (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          重试数据连接
        </Button>
      ) : null}
    </>
  );
}