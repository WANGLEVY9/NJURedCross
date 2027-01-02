'use client';

/**
 * The shell contract every console module page consumes.
 *
 * Native pages receive a `shell` object (public/app/console/shell.js:728-763)
 * with `openInspector`, `closeInspector`, `openNotifications`, `refreshTodos`
 * and the crumb/scroll lifecycle. In React the same surface is a context: the
 * shell owns the chrome, pages describe only their own content.
 *
 * Pages must NOT redeclare the rail, the topbar, the dock, the section map, the
 * theme/density controls or the permission gates — see CONSOLE_FOUNDATION_SPEC.md.
 */
import { createContext, useContext, useEffect, type ReactNode } from 'react';

export interface InspectorConfig {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  body: ReactNode;
  footer?: ReactNode;
  onClose?: () => void;
}

export type ConsoleLeaveGuard = () => Promise<boolean>;

export interface ConsoleChromeValue {
  registerLeaveGuard: (guard: ConsoleLeaveGuard) => () => void;
  runAfterLeave: (action: () => void) => void;
  /** Breadcrumb tail; null falls back to the owning section's label. */
  crumb: string | null;
  setCrumb: (crumb: string | null) => void;
  /**
   * Bumped by the topbar refresh control and ⌘K「重新加载当前页面数据」.
   * The shell keys the outlet on it, so a refresh rebuilds the page exactly as
   * native `refreshCurrent()` re-invokes the page module.
   */
  refreshToken: number;
  refreshPage: () => void;
  openNotifications: () => void;
  refreshTodos: () => Promise<void>;
  openInspector: (config: InspectorConfig) => void;
  closeInspector: () => void;
  inspector: InspectorConfig | null;
}

const ConsoleChromeContext = createContext<ConsoleChromeValue | null>(null);

export function ConsoleChromeProvider({ value, children }: { value: ConsoleChromeValue; children: ReactNode }) {
  return <ConsoleChromeContext.Provider value={value}>{children}</ConsoleChromeContext.Provider>;
}

/** Optional for links rendered in overlay roots outside the console. */
export function useConsoleLeaveAction() {
  return useContext(ConsoleChromeContext)?.runAfterLeave;
}

export function useConsoleLeaveGuard(guard: ConsoleLeaveGuard | null): void {
  const { registerLeaveGuard } = useConsoleChrome();
  useEffect(() => {
    if (guard) return registerLeaveGuard(guard);
  }, [guard, registerLeaveGuard]);
}

export function useConsoleChrome(): ConsoleChromeValue {
  const context = useContext(ConsoleChromeContext);
  if (!context) throw new Error('useConsoleChrome() must be used inside the console shell.');
  return context;
}

/**
 * Declarative page metadata: the document title and the breadcrumb tail.
 * Native pages return `{ title, crumb }`; a React page renders this instead.
 */
export function ConsoleMeta({ title, crumb }: { title: string; crumb?: string }) {
  const { setCrumb } = useConsoleChrome();
  useEffect(() => {
    document.title = `${title} · 南京大学红十字会`;
  }, [title]);
  useEffect(() => {
    setCrumb(crumb ?? title);
    return () => setCrumb(null);
  }, [crumb, title, setCrumb]);
  return null;
}