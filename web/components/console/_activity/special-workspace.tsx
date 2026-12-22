'use client';

/**
 * 排班专项工作台的统一外壳组件（2026-12-22 统一重构）。
 *
 * 「省血液献血车 / 成分献血」（长期登记项目，registry-detail.tsx）与「省红会组宣部值班 /
 * 献血车排班」（常态排班，legacy-detail.tsx 的 parallel 分支）原先各自拼装头部、阶段
 * 切换、待办与工具条，导致同为「进行中/报名中」却呈现完全不同的视觉层次。这里抽出
 * 三块共享骨架，两类专项都按同一顺序渲染：
 *
 *   1. SpecialWorkspaceHeader —— 专项类型 · 地区/地点 · 状态徽标（不重复活动名，
 *      活动名已由 pane heading 承担）；
 *   2. SpecialTaskBar —— 左：周次选择 + 阶段分段（带待办计数），右：统一顺序的
 *      「查看活动信息 → 修改活动信息 → 导出/下载 → 归档 → 更多操作」；
 *   3. SpecialTodo —— 待办事项提示条 + 一键跳转快捷入口。
 *
 * 只负责结构与无障碍语义；业务动作、权限判断全部由调用方传入，组件不读任何接口。
 * 阶段切换保持 `<button aria-pressed>`（浏览器回归用 getByRole('button') 定位），
 * 视觉上由 console-activity.css 的 `.special-*` 规则渲染成分段控件。
 */
import type { ReactElement, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight } from 'lucide-react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { cn } from '@/lib/cn';

export interface SpecialWorkspaceHeaderProps {
  kind: string;
  meta?: ReactNode;
  status?: string;
  statusTone?: BadgeTone;
  className?: string;
  stateClassName?: string;
  children?: ReactNode;
}

export function SpecialWorkspaceHeader({
  kind,
  meta,
  status,
  statusTone = 'neutral',
  className,
  stateClassName,
  children,
}: SpecialWorkspaceHeaderProps): ReactElement {
  return (
    <header className={cn('special-head', className)}>
      <div className="special-head__identity">
        <span className="special-head__kind">{kind}</span>
        {meta ? <span className="special-head__meta">{meta}</span> : null}
      </div>
      {children}
      {status ? (
        <div className={cn('special-head__state', stateClassName)}>
          <Badge tone={statusTone}>{status}</Badge>
        </div>
      ) : null}
    </header>
  );
}

export interface SpecialTab<Key extends string = string> {
  key: Key;
  label: string;
  icon?: LucideIcon;
  /** 待办计数：> 0 时在分段上显示小红点数字，与待办提示条口径一致。 */
  count?: number;
  dataTask?: string;
}

export interface SpecialTaskBarProps<Key extends string = string> {
  ariaLabel: string;
  className?: string;
  /** 分段之前的前置控件，例如排班周次选择器。 */
  leading?: ReactNode;
  tabs: readonly SpecialTab<Key>[];
  active: Key;
  onSelect: (key: Key) => void;
  /** 右侧动作区：按「查看 → 修改 → 导出/下载 → 归档 → 更多」顺序传入。 */
  actions?: ReactNode;
}

export function SpecialTaskBar<Key extends string = string>({
  ariaLabel,
  className,
  leading,
  tabs,
  active,
  onSelect,
  actions,
}: SpecialTaskBarProps<Key>): ReactElement {
  return (
    <div className={cn('special-taskbar', className)} aria-label={ariaLabel}>
      <div className="special-taskbar__nav">
        {leading ? <div className="special-taskbar__leading">{leading}</div> : null}
        <div className="special-tabs" role="group" aria-label="工作阶段">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const pressed = tab.key === active;
            return (
              <button
                key={tab.key}
                type="button"
                data-slot="button"
                data-task={tab.dataTask ?? tab.key}
                className="special-tabs__item"
                aria-pressed={pressed}
                onClick={() => onSelect(tab.key)}
              >
                {Icon ? <Icon aria-hidden className="special-tabs__icon" /> : null}
                <span>{tab.label}</span>
                {tab.count ? (
                  // aria-hidden：保持按钮可访问名恰为阶段名（回归用 exact 匹配），计数已在待办条朗读。
                  <span className="special-tabs__count" aria-hidden>
                    {tab.count > 99 ? '99+' : tab.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      {actions ? <div className="special-taskbar__actions">{actions}</div> : null}
    </div>
  );
}

export interface SpecialTodoShortcut {
  key: string;
  label: string;
  onClick: () => void;
}

export function SpecialTodo({
  items,
  shortcuts = [],
  children,
}: {
  items: readonly string[];
  shortcuts?: readonly SpecialTodoShortcut[];
  children?: ReactNode;
}): ReactElement | null {
  if (!items.length) return null;
  return (
    <section className="activity-pending-tasks special-todo" aria-label="待办事项">
      <div className="special-todo__head">
        <strong>{'待办事项：' + items.join(' · ')}</strong>
        {shortcuts.length ? (
          <div className="row-2 row-wrap activity-pending-tasks__shortcuts special-todo__shortcuts">
            {shortcuts.map((shortcut) => (
              <button key={shortcut.key} type="button" className="special-todo__shortcut" onClick={shortcut.onClick}>
                <span>{shortcut.label}</span>
                <ArrowRight aria-hidden className="size-3.5" />
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  );
}
