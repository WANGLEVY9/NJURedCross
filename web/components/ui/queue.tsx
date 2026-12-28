import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type QueuePriority = 'low' | 'medium' | 'high';

/** A vertical flow of actionable items — letters, tasks, approvals. */
export function Queue({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-slot="queue" className={cn('grid', className)}>
      {children}
    </div>
  );
}

/**
 * Port of primitives.js:614-639. The whole row is a button only when it has an
 * onClick and no inline actions; otherwise the actions carry the interaction.
 * The priority rail is decoration — the status text next to it carries meaning.
 */
export function QueueRow({
  type,
  title,
  detail = '',
  priority = 'low',
  meta,
  action,
  actionAlwaysVisible = false,
  onClick,
  ariaLabel,
  className,
}: {
  type: string;
  title: ReactNode;
  detail?: ReactNode;
  priority?: QueuePriority;
  meta?: ReactNode;
  action?: ReactNode;
  /** Rows whose actions are the primary affordance keep them visible at rest. */
  actionAlwaysVisible?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  className?: string;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      data-slot="row"
      data-priority={priority}
      data-actions={actionAlwaysVisible ? 'true' : undefined}
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      aria-label={ariaLabel}
      className={cn('queue-row', className)}
    >
      <span aria-hidden className="queue-row__rail" />
      <div className="queue-row__body">
        <div className="row-2 row-wrap">
          <span className="t-label">{type}</span>
          {meta}
        </div>
        <p className="t-secondary t-strong t-clamp-1">{title}</p>
        {detail ? <p className="t-caption t-clamp-1">{detail}</p> : null}
      </div>
      {action ? (
        <div data-slot="row-action" className="row-2 row-wrap">
          {action}
        </div>
      ) : null}
    </Tag>
  );
}