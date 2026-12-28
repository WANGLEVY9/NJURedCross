'use client';

/**
 * 原生 `region()`（ui/primitives.js）的等价物：结构靠排版与一条细线，不是嵌套卡片。
 *
 * `components/ui` 的 `Panel` 是带框卡片、且没有 eyebrow 入口，形状不对；
 * 这里复用共享的 `.wsregion*` 几何（app/styles/console-activity.css:239-249，
 * 已在 globals.css 全局接线），不新建样式表、不重声明别域几何。
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function ShowcaseSection({
  label,
  title,
  description,
  actions,
  children,
  className,
}: {
  label?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('wsregion', className)} data-slot="showcase-section">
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