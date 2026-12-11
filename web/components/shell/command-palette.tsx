'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Search, X } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import type { SessionState } from '@/lib/api';
import { cn } from '@/lib/cn';
import { PORTAL_NAV, isMigrated } from '@/lib/navigation';
import { readPref, writePref } from '@/lib/preferences';
import { timeBrowserPhase } from '@/lib/telemetry';
import { shellIcon } from './icons';

const RECENT_KEY = 'palette.recent';

interface Command {
  id: string;
  title: string;
  subtitle?: string;
  group: string;
  iconName: string;
  keywords?: string[];
  path: string;
}

function commands(session: SessionState): Command[] {
  const consoleAccess = Boolean(session.user?.consoleAccess);
  return [
    ...PORTAL_NAV.map((item) => ({
      id: `portal:${item.path}`,
      title: item.label,
      subtitle: item.description,
      group: '前往',
      iconName: item.iconName,
      keywords: [item.path.slice(1)],
      path: item.path,
    })),
    { id: 'portal:/', title: '返回首页', group: '前往', iconName: 'door', path: '/' },
    {
      id: 'portal:me',
      title: session.authenticated ? '会员中心' : '登录活动平台',
      subtitle: '我的报名、投稿与温暖连接记录',
      group: '账号',
      iconName: 'user',
      path: session.authenticated ? '/me' : '/login',
    },
    {
      id: 'portal:console',
      title: consoleAccess ? '进入运营管理端' : '登录运营管理端',
      subtitle: '物资、活动、志愿服务与内容审核的内部工作区',
      group: '账号',
      iconName: 'lock',
      path: consoleAccess ? '/console/overview' : '/console/login',
    },
  ];
}

/** Substring first, then in-order fuzzy; identical to the native palette. */
function score(item: Command, query: string): number {
  if (!query) return 1;
  const haystack = `${item.title} ${item.subtitle ?? ''} ${(item.keywords ?? []).join(' ')} ${item.group}`.toLowerCase();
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

export function CommandPalette({ session }: { session: SessionState }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputId = useId();
  const statusId = `${inputId}-status`;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen(true);
        return;
      }
      if (event.key === '/' && !isEditable(event.target) && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const collected = useMemo(() => commands(session), [session]);

  const items = useMemo(() => {
    const trimmed = query.trim();
    return collected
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
      .map((entry) => entry.item)
      .slice(0, 40);
  }, [collected, query, recent]);

  useEffect(() => setActive(0), [items]);

  const run = useCallback(
    (item: Command) => {
      const next = [item.id, ...readPref<string[]>(RECENT_KEY, []).filter((id) => id !== item.id)].slice(0, 6);
      writePref(RECENT_KEY, next);
      setRecent(next);
      setOpen(false);
      setQuery('');
      void timeBrowserPhase(item.path, 'navigation', () => {
        // Unmigrated targets must leave the Next router entirely.
        if (isMigrated(item.path)) router.push(item.path);
        else window.location.assign(item.path);
      });
    },
    [router],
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

  const trimmed = query.trim();
  let lastGroup = '';

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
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
              aria-controls="command-results"
              aria-autocomplete="list"
              aria-describedby={statusId}
              aria-activedescendant={items.length ? `command-result-${active}` : undefined}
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
            <IconButton label="关闭命令面板" icon={X} variant="ghost" onClick={() => setOpen(false)} />
          </div>
          <p id={statusId} className="palette__group t-caption" role="status" aria-live="polite" hidden>
            输入至少两个字，可搜索业务记录。
          </p>
          <div id="command-results" className="palette__list" role="listbox" ref={listRef}>
            {items.length ? (
              items.map((item, index) => {
                const group = trimmed ? '页面与操作' : recent.includes(item.id) ? '最近使用' : item.group;
                const heading = group !== lastGroup ? group : null;
                lastGroup = group;
                const Icon = shellIcon(item.iconName);
                return (
                  <div key={item.id} role="presentation">
                    {heading ? <p className="palette__group t-label">{heading}</p> : null}
                    <button
                      type="button"
                      id={`command-result-${index}`}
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
                <p className={cn('palette__item', 't-caption')}>没有与「{trimmed}」匹配的页面或操作，可尝试更短的关键词。</p>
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
            <span className="spacer" />
            <span className="t-caption t-faint">南京大学红十字会平台</span>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}