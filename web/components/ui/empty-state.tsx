import type { ReactNode } from 'react';
import { Inbox, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Empty is a designed state: what is missing, why, and the next action. */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description = '',
  actions,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div data-slot="empty-state" className={cn('flex flex-col items-center gap-3 rounded-lg border border-dashed border-line bg-surface px-6 py-10 text-center', className)}>
      <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-surface-muted text-faint">
        <Icon className="size-5" />
      </span>
      <div className="flex flex-col gap-1">
        <h3 className="t-h3 text-ink">{title}</h3>
        {description ? <p className="t-secondary t-muted max-w-prose">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center justify-center gap-2">{actions}</div> : null}
    </div>
  );
}