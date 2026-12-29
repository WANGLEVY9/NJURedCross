'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Search, X } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import type { SessionState } from '@/lib/api';
import { cn } from '@/lib/cn';
import { PORTAL_NAV, isMigrated, leaveTo } from '@/lib/navigation';
import { PLAZA_GAMES } from '@njuredcross/shared/plaza-games';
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

// Keep the quick links on the very same routes as the service cards.
// No member data, record contents or access tokens are indexed here.
const services: Command[] = [
  { id: 'game-shelf', title: '校园桌游', subtitle: '在内建广场选一款游戏', group: '内建与同伴',
    iconName: 'sparkle', path: '/community#games', keywords: ['游戏', '桌游', '单人练习', '同屏聚会', '好友联机'] },
  ...PLAZA_GAMES.map(game => ({
    id: 'game:' + game.id, title: game.title, subtitle: `${game.kind} · ${game.seats}`, group: '校园桌游',
    iconName: 'sparkle', path: game.href, keywords: ['游戏', '桌游', ...game.keywords],
  })),
  { id: 'registration', title: '查报名', subtitle: '按报名编号查询报名状态', group: '参加活动', iconName: 'search',
    path: '/status', keywords: ['查询报名', '报名查询', '签到码'] },
  { id: 'blood', title: '献血车排班', subtitle: '选周次、点位与志愿班次', group: '参加活动', iconName: 'calendar',
    path: '/workflow-events?type=blood', keywords: ['献血车专项', '报名排班', '值班', '班表'] },
  { id: 'submit', title: '我要投稿', subtitle: '文字、图片和文创设计', group: '宣传与影像', iconName: 'edit',
    path: '/submit', keywords: ['投稿专栏', '文章', '内容投稿'] },
  { id: 'photos', title: '图片归档', subtitle: '个人影像库与活动文件夹', group: '宣传与影像', iconName: 'camera',
    path: '/photos', keywords: ['影像作品', '上传照片', '图片上传', '相册', '照片归档'] },
  { id: 'tasks', title: '任务申领', subtitle: '查看宣传任务与活动影像', group: '宣传与影像', iconName: 'inbox',
    path: '/tasks', keywords: ['任务专栏', '认领任务'] },
  { id: 'showcase', title: '宣传展示', subtitle: '公众号推送、影像与文创作品', group: '宣传与影像', iconName: 'image',
    path: '/showcase', keywords: ['作品展', '推文'] },
  { id: 'campus-plans', title: '同伴计划', subtitle: '参加生日祝福或早安晚安', group: '内建与同伴', iconName: 'heart',
    path: '/community#campus-plans', keywords: ['生日祝福', '生日计划', '写祝福', '生日信'] },
  { id: 'morning-enroll', title: '早安晚安报名', subtitle: '填写自己的同伴名片', group: '内建与同伴', iconName: 'heart',
    path: '/morning', keywords: ['名片发布'] },
  { id: 'morning-plaza', title: '早安晚安广场', subtitle: '浏览同伴名片与发出邀约', group: '内建与同伴', iconName: 'users',
    path: '/morning/plaza', keywords: ['名片广场', '找同伴', '邀约'] },
  { id: 'borrow', title: '物资借用', subtitle: '查看物资清单并提交借用申请', group: '物资服务', iconName: 'box',
    path: '/materials/borrow', keywords: ['借物资', '申请借用', '借马甲', '借急救箱', '出库'] },
  { id: 'return', title: '物资归还', subtitle: '按借用单登记归还', group: '物资服务', iconName: 'archive',
    path: '/materials/return', keywords: ['还物资', '归还物资', '还马甲', '入库', '物资归还登记'] },
  { id: 'reimburse', title: '财务报销', subtitle: '填写明细和提交材料', group: '物资服务', iconName: 'file',
    path: '/materials/reimburse', keywords: ['我要报销', '办理报销', '发票', '物资报销'] },
  { id: 'room', title: '场地借用', subtitle: '暂未开放，可查看相关说明', group: '物资服务', iconName: 'pin',
    path: '/materials/rooms', keywords: ['借教室', '借场地', '场地预约'] },
  { id: 'records', title: '参与记录', subtitle: '我的报名、投稿与申请', group: '会员服务', iconName: 'list',
    path: '/me?view=records', keywords: ['我的报名', '我的投稿', '我的申请', '我的借用', '报销记录'] },
  { id: 'skills', title: '我的技能', subtitle: '查看或登记志愿技能', group: '会员服务', iconName: 'star',
    path: '/me?view=skills', keywords: ['技能认证', '技能申请'] },
  { id: 'warmth', title: '温暖连接', subtitle: '同伴、邀约与收藏', group: '会员服务', iconName: 'heart',
    path: '/me?view=warmth', keywords: ['我的温暖连接', '同伴记录'] },
  { id: 'password', title: '修改密码', group: '账号', iconName: 'lock', path: '/change-password' },
  { id: 'about', title: '关于平台', subtitle: '平台介绍与使用说明', group: '平台', iconName: 'info', path: '/about', keywords: ['了解红会'] },
];

function commands(session: SessionState): Command[] {
  const consoleAccess = Boolean(session.user?.consoleAccess);
  return [
    ...PORTAL_NAV.map((item) => ({
      id: `portal:${item.path}`,
      title: item.label,
      subtitle: item.description,
      group: '前往',
      iconName: item.iconName,
      keywords: [
        item.path.slice(1), item.shortLabel,
        ...(item.path === '/me' ? ['志愿时长', '我的时长', '工时', '时长排名', '个人信息'] : []),
      ],
      path: item.path,
    })),
    { id: 'portal:/', title: '返回首页', group: '前往', iconName: 'door', path: '/', keywords: ['主页', '纸鹤', '寄语'] },
    ...services,
    {
      id: 'portal:me',
      title: session.authenticated ? '个人资料' : '登录活动平台',
      subtitle: '我的报名、投稿与温暖连接记录',
      group: '账号',
      iconName: 'user',
      path: session.authenticated ? '/me?view=profile' : '/login',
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

/** Direct actions and aliases win over incidental mentions in the descriptions. */
function score(item: Command, query: string): number {
  if (!query) return 1;
  const haystack = `${item.title} ${item.subtitle ?? ''} ${(item.keywords ?? []).join(' ')} ${item.group}`.toLowerCase();
  const needle = query.toLowerCase();
  if (item.title === needle) return 150;
  if (item.title.startsWith(needle)) return 140;
  if (item.title.includes(needle)) return 130;
  if (item.keywords?.includes(needle)) return 120;
  if (haystack.includes(needle)) return Math.max(20, 100 - haystack.indexOf(needle));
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

export function CommandPalette({ session, onLaunch }: { session: SessionState; onLaunch: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  // Scrolling a list underneath a stationary pointer can produce a pointermove
  // event in WebKit. Do not let it override the current keyboard selection.
  const pointer = useRef({ x: -1, y: -1, changed: false });
  useEffect(() => {
    const observe = (event: PointerEvent) => {
      const last = pointer.current;
      last.changed = last.x !== event.clientX || last.y !== event.clientY;
      last.x = event.clientX;
      last.y = event.clientY;
    };
    window.addEventListener('pointermove', observe, { capture: true, passive: true });
    return () => window.removeEventListener('pointermove', observe, true);
  }, []);
  const statusId = `${inputId}-status`;

  const changeOpen = useCallback((next: boolean) => {
    if (next) {
      const saved = readPref<unknown>(RECENT_KEY, []);
      setRecent(Array.isArray(saved) ? saved.filter((value): value is string => typeof value === 'string') : []);
      onLaunch();
    } else {
      setQuery('');
    }
    setOpen(next);
  }, [onLaunch]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey) return;
      const shortcut = event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey);
      const slash = event.key === '/' && !isEditable(event.target) && !event.metaKey && !event.ctrlKey;
      if (!shortcut && !slash) return;
      if (!open && document.querySelector('dialog[open], [role="dialog"][data-state="open"], [aria-modal="true"]')) return;
      event.preventDefault();
      if (open) inputRef.current?.focus();
      else changeOpen(true);
    };
    const onHistory = () => { if (open) changeOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onHistory);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onHistory);
    };
  }, [open, changeOpen]);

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

  useEffect(() => {
    setActive(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [items]);

  const run = useCallback(
    (item: Command) => {
      const next = [item.id, ...recent.filter((id) => id !== item.id)].slice(0, 6);
      writePref(RECENT_KEY, next);
      setRecent(next);
      setOpen(false);
      setQuery('');
      void timeBrowserPhase(item.path, 'navigation', () => {
        // Unmigrated targets must leave the Next router entirely.
        if (isMigrated(item.path)) router.push(item.path);
        else leaveTo(item.path);
      });
    },
    [router, recent],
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
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger asChild>
        <button type="button" className="pnav__find" aria-label="搜索服务" aria-keyshortcuts="Control+k Meta+k /"
          title="搜索服务 · Ctrl / ⌘ K" ref={triggerRef}>
          <Search aria-hidden className="ico ico--sm" />
          <span>搜索服务</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="palette-scrim" />
        <Dialog.Content
          className="palette"
          aria-label="命令面板"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            if (triggerRef.current?.getClientRects().length) return;
            event.preventDefault();
            document.querySelector<HTMLButtonElement>('.pmenu-btn')?.focus({ preventScroll: true });
          }}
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
              placeholder="找服务，如查报名、物资归还"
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
            <IconButton label="关闭命令面板" icon={X} variant="ghost" onClick={() => changeOpen(false)} />
          </div>
          <p id={statusId} className="sr-only" role="status" aria-live="polite">
            {items.length ? (trimmed ? "找到 " + items.length + " 项服务" : "可使用上下方向键选择，按回车打开") : "没有匹配结果"}
          </p>
          <div id="command-results" className="palette__list" role="listbox" aria-label="页面与服务" ref={listRef}>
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
                      onPointerMove={(event) => { if (event.pointerType === 'mouse' && pointer.current.changed && active !== index) setActive(index); }}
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
              <div className="stack-2" role="option" aria-selected="false" aria-disabled="true">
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
