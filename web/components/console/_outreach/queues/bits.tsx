'use client';

/**
 * queues 切片域内小件（SPEC §3）。
 *
 * 原生 `region()`（ui/primitives.js）不是卡片：结构靠排版与一条细线。冻结的
 * `Panel` 是带框卡片且没有 eyebrow 入口，形状不对，所以这里复用全局已接线的
 * `.wsregion*` 几何（app/styles/console-activity.css:239-249）做一次本域端口，
 * 不新建样式表、不 import 别域组件（§3 只允许冻结层 + components/ui）。
 *
 * 缩略图回填的「活值」问题：inspector 的 body 是由壳层渲染的 ReactNode，
 * `openInspector({ body: <MediaPreview backfill={…}/> })` 会把当时的 backfill
 * 对象固化在元素里，之后 hook 内部 `sources` 更新产生的新 `thumbSrc` 永远到不了
 * 预览。这里用一个 per-mount 的发布槽 + `useSyncExternalStore` 把最新对象送进
 * 浮层子树，从而**只保留一个** useThumbBackfill 实例（并发上限 3 不被突破）。
 */
import { useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { MediaPreview, type ThumbBackfill } from '../bits';
import type { MediaPhoto, SkillRow } from '../model';

/* --------------------------------------------------------------------------
   region() 端口
   -------------------------------------------------------------------------- */

export function QueueRegion({
  label,
  title,
  description,
  actions,
  dense = false,
  children,
  className,
}: {
  label?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  dense?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('wsregion', dense && 'wsregion--dense', className)} data-slot="queue-region">
      <div className="wsregion__head">
        <div className="wsregion__heading">
          {label ? <p className="t-label text-accent">{label}</p> : null}
          <h2 className="t-h3 text-ink">{title}</h2>
          {description ? <p className="t-secondary t-muted">{description}</p> : null}
        </div>
        {actions ? <div className="row-2 row-wrap">{actions}</div> : null}
      </div>
      <div className="wsregion__body">{children}</div>
    </section>
  );
}

/** 队列小节抬头：`h3` + 计数 Badge，右侧可挂批量操作（原生 row-3 row-wrap）。 */
export function QueueBlockHead({ title, badge, actions }: { title: ReactNode; badge?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="row-3 row-wrap">
      <p className="t-h3">{title}</p>
      {badge}
      {actions ? (
        <>
          <span className="flex-1" />
          {actions}
        </>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------------------
   技能队列共用的单元格 / 归一化
   -------------------------------------------------------------------------- */

/** 提交人：主行姓名（回落账号），实名且有账号时副行显示账号。 */
export function SubmitterCell({ row }: { row: SkillRow }) {
  return (
    <div className="stack-1">
      <span className="t-body">{row.submitterName || row.account || '—'}</span>
      {row.submitterIsRealName && row.account ? <span className="t-caption t-faint">{row.account}</span> : null}
    </div>
  );
}

/** `softwares` 在 model 里是 `string[] | string`：两种都要能读，空值给调用方兜底。 */
export function softwareText(row: SkillRow): string {
  const value = row.softwares;
  if (Array.isArray(value)) return value.filter(Boolean).join('、');
  return typeof value === 'string' ? value.trim() : '';
}

/* --------------------------------------------------------------------------
   缩略图回填发布槽（见文件头）
   -------------------------------------------------------------------------- */

export interface BackfillSlot {
  publish: (value: ThumbBackfill) => void;
  subscribe: (listener: () => void) => () => void;
  snapshot: () => ThumbBackfill | null;
}

/** 每次挂载一个槽；不存模块级可变状态，refreshToken 重挂载即重建。 */
export function useBackfillSlot(): BackfillSlot {
  const value = useRef<ThumbBackfill | null>(null);
  const listeners = useRef(new Set<() => void>());
  return useMemo(
    () => ({
      publish(next: ThumbBackfill) {
        value.current = next;
        for (const listener of listeners.current) listener();
      },
      subscribe(listener: () => void) {
        listeners.current.add(listener);
        return () => {
          listeners.current.delete(listener);
        };
      },
      snapshot() {
        return value.current;
      },
    }),
    [],
  );
}

export function useSlotBackfill(slot: BackfillSlot): ThumbBackfill | null {
  return useSyncExternalStore(slot.subscribe, slot.snapshot, slot.snapshot);
}

/** 浮层内的预览：订阅槽，因此回填画出的本地预览能实时替换占位图。 */
export function SlotMediaPreview({ photo, slot }: { photo: MediaPhoto; slot: BackfillSlot }) {
  const backfill = useSlotBackfill(slot);
  if (!backfill) return null;
  return <MediaPreview photo={photo} backfill={backfill} />;
}