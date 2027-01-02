'use client';

/**
 * Console command palette — port of `public/app/ui/palette.js` as registered by
 * `public/app/console/shell.js:577-651`.
 *
 * The frozen portal palette (`components/shell/command-palette.tsx`) hard-codes
 * portal commands and has no search-provider seam, so the console owns this
 * component. Markup, classes, scoring, recents and the 250ms remote-search
 * debounce are identical; only the command list and the provider differ.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConsoleChrome } from './chrome';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Search, X } from 'lucide-react';
import { visibleConsoleSections } from '@njuredcross/shared/console-sections';
import { IconButton } from '@/components/ui/button';
import { getSessionState, request } from '@/lib/api';
import { hasPermission } from '@/lib/console-access';
import { leaveTo } from '@/lib/navigation';
import { readPref, writePref } from '@/lib/preferences';
import { timeBrowserPhase } from '@/lib/telemetry';
import { taskRoute } from '@njuredcross/shared/task-route';
import { useModLabel } from './account-menu';
import { CONSOLE_ICONS, FALLBACK_ICON } from './icons';
import { isConsoleMigrated } from './routes';

const RECENT_KEY = 'palette.recent';

interface Command {
  id: string;
  title: string;
  subtitle?: string;
  group: string;
  iconName: string;
  keys?: string[];
  run: () => void;
}

interface SearchRecord {
  id?: string;
  view?: string;
  title?: string;
  detail?: string;
  target?: Record<string, unknown> | null;
}

interface SearchPayload {
  items?: SearchRecord[];
  unavailable?: string[];
  truncated?: boolean;
}

/** shell.js:585-593 — the view→scope projection used to filter business hits. */
const SCOPE_BY_VIEW: Readonly<Record<string, string>> = {
  materials: 'materials',
  activities: 'events',
  events: 'events',
  services: 'events',
  volunteers: 'events',
  outreach: 'outreach',
  community: 'community',
};

/** Substring first, then in-order fuzzy; identical to the native palette. */
function score(item: Command, query: string): number {
  if (!query) return 1;
  const haystack = `${item.title} ${item.subtitle ?? ''} ${item.group}`.toLowerCase();
  const needle = query.toLowerCase();
  if (haystack.includes(needle)) return 100 - haystack.indexOf(needle);
  let cursor = 0;
  for (const char of needle) {
    cursor = haystack.indexOf(char, cursor);
    if (cursor === -1) return 0;
    cursor += 1;
  }
  return 10;
}

function isEditable(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  return Boolean(node && (node.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName)));
}

/** palette.js:190-193 — the heading a row belongs to. */
function groupOf(item: Command, trimmed: string, recent: string[]): string {
  if (trimmed) return item.group === '业务记录' ? '业务记录' : '页面与操作';
  return recent.includes(item.id) ? '最近使用' : item.group;
}

export interface ConsolePaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route: string;
  onOpenNotifications: () => void;
  onRefresh: () => void;
  onToggleDensity: () => void;
}

export function ConsoleCommandPalette({ open, onOpenChange, route, onOpenNotifications, onRefresh, onToggleDensity }: ConsolePaletteProps) {
  const router = useRouter();
  const { runAfterLeave } = useConsoleChrome();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [remote, setRemote] = useState<Command[]>([]);
  const [status, setStatus] = useState('输入至少两个字，可搜索业务记录。');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const versionRef = useRef(0);
  const inputId = useId();
  const statusId = `${inputId}-status`;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        onOpenChange(true);
        return;
      }
      if (event.key === '/' && !isEditable(event.target) && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        onOpenChange(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenChange]);

  const go = useCallback(
    (path: string) => {
      void timeBrowserPhase(route, 'navigation', () => {
        if (isConsoleMigrated(path)) runAfterLeave(() => router.push(path));
        else leaveTo(path);
      });
    },
    [route, router, runAfterLeave],
  );

  const mod = useModLabel();
  const commands = useMemo<Command[]>(
    () => [
      ...visibleConsoleSections(hasPermission).map((item) => ({
        id: `console:${item.path}`,
        title: item.label,
        subtitle: item.description,
        group: '前往',
        iconName: item.iconName,
        run: () => go(item.path),
      })),
      { id: 'console:notifications', title: '打开通知中心', subtitle: '查看全部待办与高优先级风险', group: '操作', iconName: 'bell', run: onOpenNotifications },
      { id: 'console:refresh', title: '重新加载当前页面数据', group: '操作', iconName: 'refresh', run: onRefresh },
      {
        id: 'console:density',
        title: '切换信息密度',
        subtitle: '在标准与紧凑模式之间切换',
        group: '工作区',
        iconName: 'sidebar',
        keys: [mod, '⇧', 'D'],
        run: onToggleDensity,
      },
      // Cross-surface: always a full document load (native shell.js:495).
      { id: 'console:portal', title: '进入用户端门户', group: '工作区', iconName: 'door', run: () => leaveTo('/') },
    ],
    [go, mod, onOpenNotifications, onRefresh, onToggleDensity],
  );

  const trimmed = query.trim();

  useEffect(() => {
    const version = ++versionRef.current;
    setRemote([]);
    if (!open) return;
    if (trimmed.length < 2) {
      setStatus('输入至少两个字，可搜索业务记录。');
      return;
    }
    setStatus('正在搜索业务记录…');
    const timer = setTimeout(() => {
      const sessionBefore = JSON.stringify(getSessionState().user);
      void request<SearchPayload>(`/api/console/search?q=${encodeURIComponent(trimmed)}`)
        .then((payload) => {
          if (version !== versionRef.current) return;
          if (sessionBefore !== JSON.stringify(getSessionState().user)) {
            setRemote([]);
            setStatus('账号或权限已变化，请重新搜索。');
            return;
          }
          const items: Command[] = [];
          for (const record of payload.items ?? []) {
            const scope = record.view ? SCOPE_BY_VIEW[record.view] : undefined;
            if (!scope || !hasPermission(scope)) continue;
            const href = taskRoute(record);
            if (!href) continue;
            items.push({
              id: `business:${record.view}:${record.id}`,
              title: record.title ?? '',
              subtitle: record.detail,
              group: '业务记录',
              iconName: record.view === 'materials' ? 'box' : 'arrowRight',
              run: () => go(href),
            });
          }
          const messages: string[] = [];
          if (payload.unavailable?.length) messages.push('部分模块暂时无法读取，可修改关键词重试。');
          if (payload.truncated) messages.push('结果来自当前可检索范围，可前往对应模块继续查找。');
          setRemote(items);
          setStatus([...new Set(messages)].join(' ') || `找到 ${items.length} 条业务记录。`);
        })
        .catch(() => {
          if (version !== versionRef.current) return;
          setRemote([]);
          setStatus('业务搜索暂时不可用，可修改关键词重试。');
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [trimmed, open, go]);

  const items = useMemo(() => {
    const scored = [...commands, ...remote]
      .map((item) => ({ item, weight: score(item, trimmed) }))
      .filter((entry) => entry.weight > 0)
      .sort((a, b) => {
        if (!trimmed) {
          const ra = recent.indexOf(a.item.id);
          const rb = recent.indexOf(b.item.id);
          if (ra !== rb) return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb);
        }
        return b.weight - a.weight;
      })
      .map((entry) => entry.item);
    const seen = new Set<string>();
    return scored.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true))).slice(0, 40);
  }, [commands, remote, trimmed, recent]);

  useEffect(() => setActive(0), [items]);

  const run = useCallback(
    (item: Command) => {
      const next = [item.id, ...readPref<string[]>(RECENT_KEY, []).filter((id) => id !== item.id)].slice(0, 6);
      writePref(RECENT_KEY, next);
      setRecent(next);
      onOpenChange(false);
      setQuery('');
      item.run();
    },
    [onOpenChange],
  );

  const move = useCallback(
    (delta: number) => {
      if (!items.length) return;
      setActive((current) => {
        const next = (current + delta + items.length) % items.length;
        listRef.current?.querySelectorAll<HTMLElement>('.palette__item')[next]?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    },
    [items.length],
  );

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) setRecent(readPref<string[]>(RECENT_KEY, []));
        else setQuery('');
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="palette-scrim" />
        <Dialog.Content
          className="palette"
          aria-label="命令面板"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
            inputRef.current?.select();
          }}
        >
          <Dialog.Title className="sr-only">命令面板</Dialog.Title>
          <div className="palette__search">
            <span className="palette__search-icon" aria-hidden>
              <Search className="ico ico--sm" />
            </span>
            <label className="palette__search-label" htmlFor={inputId}>
              搜索
            </label>
            <input
              id={inputId}
              ref={inputRef}
              type="text"
              value={query}
              placeholder="搜索页面、操作或业务记录"
              autoComplete="off"
              spellCheck={false}
              role="combobox"
              aria-label="命令面板搜索"
              aria-expanded="true"
              aria-controls="console-command-results"
              aria-autocomplete="list"
              aria-describedby={statusId}
              aria-activedescendant={items.length ? `console-command-${active}` : undefined}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  move(1);
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  move(-1);
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const item = items[active];
                  if (item) run(item);
                }
              }}
            />
            <IconButton label="关闭命令面板" icon={X} variant="ghost" onClick={() => onOpenChange(false)} />
          </div>
          <p id={statusId} className="palette__group t-caption" role="status" aria-live="polite">
            {status}
          </p>
          <div id="console-command-results" className="palette__list" role="listbox" ref={listRef}>
            {items.length ? (
              items.map((item, index) => {
                const group = groupOf(item, trimmed, recent);
                const heading = index === 0 || groupOf(items[index - 1], trimmed, recent) !== group ? group : null;
                const Icon = CONSOLE_ICONS[item.iconName] ?? FALLBACK_ICON;
                return (
                  <div key={item.id} role="presentation">
                    {heading ? <p className="palette__group t-label">{heading}</p> : null}
                    <button
                      type="button"
                      id={`console-command-${index}`}
                      className="palette__item"
                      role="option"
                      aria-selected={index === active}
                      data-active={index === active ? 'true' : undefined}
                      onClick={() => run(item)}
                      onPointerEnter={() => setActive(index)}
                    >
                      <Icon aria-hidden className="ico ico--sm" />
                      <span className="palette__text">
                        <span className="t-secondary">{item.title}</span>
                        {item.subtitle ? <span className="t-caption t-clamp-1">{item.subtitle}</span> : null}
                      </span>
                      {item.keys?.length ? (
                        <span className="palette__keys">
                          {item.keys.map((key) => (
                            <span className="kbd" key={key}>
                              {key}
                            </span>
                          ))}
                        </span>
                      ) : null}
                      <span className="palette__go">
                        <ArrowRight aria-hidden className="ico ico--sm" />
                      </span>
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="stack-2" role="presentation">
                <p className="palette__group t-label">没有匹配结果</p>
                <p className="palette__item t-caption">没有与「{trimmed}」匹配的页面或操作，可尝试更短的关键词。</p>
              </div>
            )}
          </div>
          <footer className="palette__foot">
            <span className="row-2">
              <span className="kbd">↑</span>
              <span className="kbd">↓</span>
              <span className="t-caption">选择</span>
            </span>
            <span className="row-2">
              <span className="kbd">↵</span>
              <span className="t-caption">执行</span>
            </span>
            <span className="flex-1" />
            <span className="t-caption t-faint">南京大学红十字会平台</span>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}