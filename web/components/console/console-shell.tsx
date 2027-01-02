'use client';

/**
 * Operations-console shell — port of `public/app/console/shell.js`.
 *
 * Owns chrome only: rail, mobile drawer + dock, topbar (crumbs, omni, refresh,
 * density, notifications, theme, account), workspace canvas, inspector,
 * shortcuts, connection health and todo counts. Module pages render inside
 * `.wsmain` and consume `useConsoleChrome()`; they must not redeclare any of it.
 *
 * Shared primitives (`.ico`, `.kbd`, `.brand-lockup`, `.palette`, `.mobile-dock`)
 * come from the frozen `components/shell/shell.css`; console geometry lives in
 * `app/styles/console.css`.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { consoleSection } from '@njuredcross/shared/console-sections';
import '@/components/shell/shell.css';
import { Button, IconButton } from '@/components/ui/button';
import { Drawer, menuFromTrigger, type MenuItem } from '@/components/ui/overlay';
import { ThemePicker } from '@/components/ui/theme-picker';
import { getSessionState, onSessionChange, request, type SessionState } from '@/lib/api';
import { leaveTo } from '@/lib/navigation';
import { readPref, writePref } from '@/lib/preferences';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { useTheme } from '@/lib/themes';
import { ConsoleAccount, useModLabel } from './account-menu';
import { ConsoleChromeProvider, type ConsoleChromeValue, type ConsoleLeaveGuard, type InspectorConfig } from './chrome';
import { ConsoleCommandPalette } from './command-palette';
import { ConsoleLink, resetConsoleWarm } from './console-link';
import { ConsoleDock, ConsoleNav, RailHealth, type RailCount } from './console-nav';
import { FlashProvider, useFlash } from './flash';
import { ConsoleInspector, INSPECTOR_QUERY } from './inspector';
import { CONSOLE_ICONS } from './icons';
import { NotificationsDrawer } from './notifications-drawer';
import { CONSOLE_HOME, CONSOLE_WORKSPACE_NAME, isConsoleMigrated } from './routes';
import { clearTodoCache, readNotifications, todoCounts, type TodoPayload } from './todos';
import { useMediaQuery } from './use-media';

const MOBILE_QUERY = '(max-width: 960px)';
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';

/** Scroll restore must land before paint in the browser, and never warn on the server. */
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const MenuIcon = CONSOLE_ICONS.menu;
const SearchIcon = CONSOLE_ICONS.search;
const RefreshIcon = CONSOLE_ICONS.refresh;
const SidebarIcon = CONSOLE_ICONS.sidebar;
const BellIcon = CONSOLE_ICONS.bell;
const PaletteIcon = CONSOLE_ICONS.palette;
const CheckIcon = CONSOLE_ICONS.check;
const ActivityIcon = CONSOLE_ICONS.activity;
const DoorIcon = CONSOLE_ICONS.door;

interface HealthState {
  label: string;
  tone: 'neutral' | 'warning' | 'success' | 'error';
  live?: boolean;
  retry?: boolean;
}

/** shell.js:660 — the identity of the chrome's permission scope. */
function sessionKey(session: SessionState): string {
  return JSON.stringify([
    session.user?.username,
    session.user?.role,
    session.user?.consoleAccess,
    [...(session.user?.permissions ?? [])].sort(),
    [...(session.user?.financePermissions ?? [])].sort(),
  ]);
}

/** Native `ui/focus.js trapFocus`, scoped to the mobile rail dialog. */
function trapFocus(container: HTMLElement): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const nodes = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => node.offsetParent !== null);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const current = document.activeElement;
    if (event.shiftKey && (current === first || !container.contains(current))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (current === last || !container.contains(current))) {
      event.preventDefault();
      first.focus();
    }
  };
  container.addEventListener('keydown', onKey);
  return () => container.removeEventListener('keydown', onKey);
}

export function ConsoleShell({ children }: { children: ReactNode }) {
  return (
    <FlashProvider>
      <ConsoleChrome>{children}</ConsoleChrome>
    </FlashProvider>
  );
}

function ConsoleChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { notify } = useFlash();
  const { density, setDensity } = useTheme();
  const mobile = useMediaQuery(MOBILE_QUERY);
  const narrowInspector = useMediaQuery(INSPECTOR_QUERY);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mod = useModLabel();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [crumb, setCrumb] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [inspector, setInspector] = useState<InspectorConfig | null>(null);
  const [todos, setTodos] = useState<TodoPayload | null>(null);
  const [health, setHealth] = useState<HealthState>({ label: '连接中', tone: 'warning', live: true });

  const navRef = useRef<HTMLElement | null>(null);
  const dockRef = useRef<HTMLElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const outletRef = useRef<HTMLDivElement | null>(null);
  const mobileButtonRef = useRef<HTMLButtonElement | null>(null);
  const releaseTrap = useRef<(() => void) | null>(null);
  const collapsedRef = useRef(false);
  const chromeLoaded = useRef(false);
  const chromeVersion = useRef(0);
  const chromeKey = useRef(sessionKey(getSessionState()));
  const scrollState = useRef(new Map<string, number>());
  const displayedPath = useRef<string | null>(null);

  const counts = useMemo<ReadonlyMap<string, RailCount>>(() => todoCounts(todos), [todos]);
  const highTodos = todos?.stats?.high ?? 0;

  useEffect(() => observePageResources(), []);

  /* ---- Connection health + todo counts (shell.js:684-698) -------------- */
  const loadChromeData = useCallback(() => {
    if (chromeLoaded.current || !getSessionState().user?.consoleAccess) return;
    chromeLoaded.current = true;
    const version = chromeVersion.current;
    setHealth({ label: '检查数据连接', tone: 'warning' });
    void request('/api/health?summary=true')
      .then(() => {
        if (version === chromeVersion.current) setHealth({ label: '已连接', tone: 'success' });
      })
      .catch(() => {
        if (version !== chromeVersion.current) return;
        chromeLoaded.current = false;
        setHealth({ label: '数据连接检查失败', tone: 'error', retry: true });
      });
    void readNotifications({})
      .then((payload) => {
        if (version === chromeVersion.current) setTodos(payload);
      })
      .catch(() => {
        /* The notification centre owns the visible error state; the rail keeps
           its last counts rather than hiding the modules (owner red line). */
      });
  }, []);

  useEffect(() => {
    loadChromeData();
  }, [loadChromeData]);

  useEffect(
    () =>
      onSessionChange((next) => {
        const key = sessionKey(next);
        if (key !== chromeKey.current) {
          chromeKey.current = key;
          chromeVersion.current += 1;
          chromeLoaded.current = false;
          clearTodoCache();
          resetConsoleWarm();
          scrollState.current.clear();
          displayedPath.current = null;
          setTodos(null);
          setPaletteOpen(false);
          setInspector(null);
          setHealth({ label: next.authenticated ? '连接中' : '未登录', tone: 'neutral' });
        }
        if (next.authenticated) loadChromeData();
      }),
    [loadChromeData],
  );

  /* ---- Rail collapse (shell.js:166-179) -------------------------------- */
  useEffect(() => {
    const stored = readPref<boolean>('navCollapsed', false);
    collapsedRef.current = stored;
    setCollapsed(stored);
  }, []);

  const toggleCollapse = useCallback(() => {
    const next = !collapsedRef.current;
    collapsedRef.current = next;
    writePref('navCollapsed', next);
    setCollapsed(next);
  }, []);

  /* ---- Mobile rail dialog (shell.js:285-320) --------------------------- */
  const closeMobile = useCallback(() => {
    setMobileOpen(false);
    if (window.matchMedia(MOBILE_QUERY).matches) mobileButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!mobile) setMobileOpen(false);
  }, [mobile]);

  useEffect(() => {
    const open = mobileOpen && mobile;
    const nav = navRef.current;
    if (workspaceRef.current) workspaceRef.current.inert = open;
    if (dockRef.current) dockRef.current.inert = open;
    if (nav) nav.inert = mobile && !open;
    releaseTrap.current?.();
    releaseTrap.current = null;
    if (open && nav) {
      releaseTrap.current = trapFocus(nav);
      nav.querySelector<HTMLElement>('.nav__close')?.focus();
    }
    return () => {
      releaseTrap.current?.();
      releaseTrap.current = null;
    };
  }, [mobileOpen, mobile]);

  /* ---- Density (shell.js:229-238) -------------------------------------- */
  const toggleDensity = useCallback(() => {
    const next = density === 'compact' ? 'comfortable' : 'compact';
    setDensity(next);
    notify({
      tone: 'info',
      title: '已切换信息密度',
      message: next === 'compact' ? '紧凑模式：适合大批量数据核对。' : '标准模式：适合日常操作。',
    });
  }, [density, setDensity, notify]);

  const leaveGuard = useRef<ConsoleLeaveGuard | null>(null);
  const checkingLeave = useRef(false);
  const registerLeaveGuard = useCallback((guard: ConsoleLeaveGuard) => {
    leaveGuard.current = guard;
    return () => {
      if (leaveGuard.current === guard) leaveGuard.current = null;
    };
  }, []);

  // A refresh remounts the same subtree as navigation. Ask the current editor
  // first, then ignore any late decision for a different route or account.
  const runAfterLeave = useCallback((action: () => void) => {
    const guard = leaveGuard.current;
    if (!guard) {
      action();
      return;
    }
    if (checkingLeave.current) return;
    checkingLeave.current = true;
    const href = window.location.href;
    const version = chromeVersion.current;
    void guard().then((allowed) => {
      if (allowed && leaveGuard.current === guard && window.location.href === href && chromeVersion.current === version) action();
    }).catch(() => {
      notify({ tone: 'warning', title: '暂时无法离开', message: '请核对正在编辑的内容后重试。' });
    }).finally(() => {
      checkingLeave.current = false;
    });
  }, [notify]);

  const refreshPage = useCallback(() => runAfterLeave(() => {
    setInspector(null);
    setRefreshToken((token) => token + 1);
  }), [runAfterLeave]);

  const refreshTodos = useCallback(async () => {
    const payload = await readNotifications({ fresh: true });
    setTodos(payload);
  }, []);

  const openInspector = useCallback((config: InspectorConfig) => setInspector(config), []);
  const closeInspector = useCallback(() => setInspector(null), []);

  /* ---- Shortcuts (shell.js:652-656) ------------------------------------ */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'i') {
        event.preventDefault();
        setNotificationsOpen(true);
        return;
      }
      if (mod && key === 'b') {
        event.preventDefault();
        toggleCollapse();
        return;
      }
      if (mod && event.shiftKey && key === 'd') {
        event.preventDefault();
        toggleDensity();
        return;
      }
      if (event.key === 'Escape') {
        if (mobileOpen) {
          event.preventDefault();
          closeMobile();
          return;
        }
        // Below 1240px the inspector is a Drawer and the overlay host owns Esc.
        if (inspector && !narrowInspector) {
          event.preventDefault();
          inspector.onClose?.();
          setInspector(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleCollapse, toggleDensity, mobileOpen, closeMobile, inspector, narrowInspector]);

  /* ---- Scroll memory + navigation reset (shell.js:735-762) ------------- */
  useEffect(() => {
    const outlet = outletRef.current;
    if (!outlet) return;
    const onScroll = () => {
      if (displayedPath.current) scrollState.current.set(displayedPath.current, outlet.scrollTop);
    };
    outlet.addEventListener('scroll', onScroll, { passive: true });
    return () => outlet.removeEventListener('scroll', onScroll);
  }, []);

  useBrowserLayoutEffect(() => {
    const outlet = outletRef.current;
    if (outlet) outlet.scrollTop = scrollState.current.get(pathname) ?? 0;
    displayedPath.current = pathname;
  }, [pathname, refreshToken]);

  useEffect(() => {
    setMobileOpen(false);
    setInspector(null);
  }, [pathname]);

  /* ---- Workspace menu (shell.js:488-497) ------------------------------- */
  const go = useCallback(
    (href: string) => {
      void timeBrowserPhase(pathname, 'navigation', () => {
        if (isConsoleMigrated(href)) runAfterLeave(() => router.push(href));
        else leaveTo(href);
      });
    },
    [pathname, router, runAfterLeave],
  );

  const openWorkspaceMenu = useCallback(
    (trigger: HTMLElement) => {
      const items: MenuItem[] = [
        { label: '工作区', heading: true },
        { label: CONSOLE_WORKSPACE_NAME, icon: CheckIcon },
        { separator: true },
        { label: '查看数据源与连接状态', icon: ActivityIcon, onSelect: () => go('/console/settings') },
        // Cross-surface navigation is always a full document load.
        { label: '进入用户端页面', icon: DoorIcon, onSelect: () => leaveTo('/') },
      ];
      menuFromTrigger(trigger, items);
    },
    [go],
  );

  const chrome = useMemo<ConsoleChromeValue>(
    () => ({
      crumb,
      setCrumb,
      refreshToken,
      refreshPage,
      registerLeaveGuard,
      runAfterLeave,
      openNotifications: () => setNotificationsOpen(true),
      refreshTodos,
      openInspector,
      closeInspector,
      inspector,
    }),
    [crumb, refreshToken, refreshPage, registerLeaveGuard, runAfterLeave, refreshTodos, openInspector, closeInspector, inspector],
  );

  const section = consoleSection(pathname);

  return (
    <ConsoleChromeProvider value={chrome}>
      <div className="console-root">
        <a className="console-skip" href="#main">跳到工作区</a>
        <div className="console" data-nav={collapsed ? 'collapsed' : 'expanded'} data-drawer={mobileOpen && mobile ? 'open' : 'closed'}>
          {mobileOpen && mobile ? <button type="button" className="nav-backdrop" tabIndex={-1} aria-label="关闭导航" onClick={closeMobile} /> : null}
          <ConsoleNav
            pathname={pathname}
            counts={counts}
            mobileOpen={mobileOpen && mobile}
            navRef={(node) => {
              navRef.current = node;
            }}
            onToggleCollapse={toggleCollapse}
            onWorkspaceMenu={openWorkspaceMenu}
            onCloseMobile={closeMobile}
            onNavigate={() => setMobileOpen(false)}
            health={
              <RailHealth
                label={health.label}
                tone={health.tone}
                live={health.live}
                onRetry={health.retry ? loadChromeData : undefined}
              />
            }
          />
          <div className="workspace" ref={workspaceRef}>
            <header className="topbar">
              <IconButton
                ref={mobileButtonRef}
                label={mobileOpen ? '关闭导航' : '展开导航'}
                icon={MenuIcon}
                variant="secondary"
                className="icon-btn--mobile"
                aria-controls="console-navigation"
                aria-expanded={mobileOpen && mobile}
                onClick={() => (mobileOpen ? closeMobile() : setMobileOpen(true))}
              />
              <nav className="crumbs" aria-label="面包屑">
                <ConsoleLink className="crumbs__item" href={CONSOLE_HOME}>
                  管理端
                </ConsoleLink>
                <span className="crumbs__sep">/</span>
                <span className="crumbs__current">{crumb ?? section?.label ?? '总览'}</span>
              </nav>
              <span className="flex-1" />
              <button className="omni" type="button" aria-labelledby="console-omni-label console-omni-keys" aria-keyshortcuts="Control+k Meta+k" onClick={() => setPaletteOpen(true)}>
                <SearchIcon aria-hidden className="ico ico--sm" />
                <span id="console-omni-label">搜索页面、对象与操作</span>
                <span className="omni__hint" id="console-omni-keys">
                  <span className="kbd">{mod}</span>
                  <span className="kbd">K</span>
                </span>
              </button>
              <IconButton label="重新加载当前页面数据" icon={RefreshIcon} variant="secondary" className="topbar__refresh" onClick={refreshPage} />
              <IconButton
                label="切换信息密度"
                icon={SidebarIcon}
                variant="secondary"
                className="topbar__density"
                aria-keyshortcuts="Control+Shift+d Meta+Shift+d"
                title={'切换信息密度（' + mod + ' ⇧ D）'}
                onClick={toggleDensity}
              />
              <span className="topbar__notify">
                <IconButton label="通知中心" icon={BellIcon} variant="secondary" aria-keyshortcuts="Control+i Meta+i" title={'通知中心（' + mod + ' I）'} onClick={() => setNotificationsOpen(true)} />
                {highTodos ? <span className="icon-btn__dot" /> : null}
              </span>
              <IconButton label="外观主题" icon={PaletteIcon} variant="secondary" className="theme-trigger" onClick={() => setThemeOpen(true)} />
              <span className="divider-v" />
              <ConsoleAccount onOpenPalette={() => setPaletteOpen(true)} />
            </header>
            <div className="wsbody" data-inspector={inspector && !narrowInspector ? 'open' : 'closed'}>
              <div className="wsmain" id="main" role="main" tabIndex={-1} ref={outletRef}>
                {/* Keyed so the topbar refresh rebuilds the page module exactly
                    as native `refreshCurrent()` re-invokes it. */}
                <div className="wsview" key={`${pathname}:${refreshToken}`}>
                  {children}
                </div>
              </div>
              <ConsoleInspector />
            </div>
          </div>
          <ConsoleDock
            pathname={pathname}
            mobileOpen={mobileOpen && mobile}
            onOpenAll={() => setMobileOpen(true)}
            dockRef={(node) => {
              dockRef.current = node;
            }}
          />
        </div>
      </div>

      <ConsoleCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        route={pathname}
        onOpenNotifications={() => {
          setPaletteOpen(false);
          setNotificationsOpen(true);
        }}
        onRefresh={() => {
          setPaletteOpen(false);
          refreshPage();
        }}
        onToggleDensity={() => {
          setPaletteOpen(false);
          toggleDensity();
        }}
      />
      <NotificationsDrawer open={notificationsOpen} onOpenChange={setNotificationsOpen} route={pathname} onPayload={setTodos} />
      <Drawer
        open={themeOpen}
        onOpenChange={setThemeOpen}
        title="管理平台外观"
        description="选择即刻预览，下次打开时保留。两个平台可分别设置。"
        width={540}
        footer={
          <Button variant="primary" onClick={() => setThemeOpen(false)}>
            完成
          </Button>
        }
      >
        <ThemePicker />
      </Drawer>
    </ConsoleChromeProvider>
  );
}
