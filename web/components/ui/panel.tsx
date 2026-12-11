import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Panel — the framed surface used by both portal and console. */
export function Panel({
  id,
  title,
  description,
  actions,
  children,
  footer,
  flush = false,
  className,
}: {
  id?: string;
  title?: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  flush?: boolean;
  className?: string;
}) {
  return (
    <section id={id} data-slot="panel" className={cn('rounded-xl border border-line bg-surface-raised shadow-e1', className)}>
      {title || description || actions ? (
        <header className={cn('flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4', flush && 'px-0')}>
          <div className="flex flex-col gap-1">
            {title ? <h2 className="t-h3 text-ink">{title}</h2> : null}
            {description ? <p className="t-secondary t-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn(flush ? '' : 'p-5')}>{children}</div>
      {footer ? <footer className={cn('border-t border-line px-5 py-3', flush && 'px-0')}>{footer}</footer> : null}
    </section>
  );
}

export function SectionHead({ label, title, description, actions }: { label?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        {label ? <p className="t-label text-accent">{label}</p> : null}
        <h2 className="t-h2 text-ink">{title}</h2>
        {description ? <p className="t-secondary t-muted max-w-prose">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function PageHead({
  label,
  title,
  description,
  actions,
  meta,
}: {
  label?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          {label ? <p className="t-label text-accent">{label}</p> : null}
          <h1 className="t-h1 text-ink">{title}</h1>
          {description ? <p className="t-body t-muted max-w-prose">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {meta ? <div className="flex flex-wrap items-center gap-3">{meta}</div> : null}
    </header>
  );
}