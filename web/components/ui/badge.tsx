import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'accent';

const TONE: Record<BadgeTone, string> = {
  neutral: 'border-line bg-surface-muted text-ink-secondary',
  success: 'border-transparent bg-success-soft text-success',
  warning: 'border-transparent bg-warning-soft text-warning',
  error: 'border-transparent bg-error-soft text-error',
  info: 'border-transparent bg-info-soft text-info',
  accent: 'border-line-accent bg-accent-soft text-accent',
};

/** Compact label. Tone is decoration; the text always carries the meaning. */
export function Badge({
  children,
  tone = 'neutral',
  icon: Icon,
  count = false,
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  icon?: LucideIcon;
  count?: boolean;
  className?: string;
}) {
  return (
    <span
      data-slot="badge"
      data-tone={tone}
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 font-ui text-caption font-medium',
        count && 'min-w-5 justify-center px-1.5 font-data tabular-nums',
        TONE[tone],
        className,
      )}
    >
      {Icon ? <Icon aria-hidden className="size-3" /> : null}
      <span>{children}</span>
    </span>
  );
}

/** Toggleable filter chip (aria-pressed, never colour-only). */
export function Chip({
  children,
  selected = false,
  onClick,
  icon: Icon,
  count,
  className,
}: {
  children: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  icon?: LucideIcon;
  count?: number | null;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      data-slot="chip"
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 font-ui text-caption transition-colors duration-150 ease-out',
        selected ? 'border-line-accent bg-accent-soft text-accent' : 'border-line bg-surface-raised text-ink-secondary hover:border-line-hover hover:text-ink',
        className,
      )}
    >
      {Icon ? <Icon aria-hidden className="size-3.5" /> : null}
      <span>{children}</span>
      {count !== null && count !== undefined ? <span className="t-data t-faint">{count}</span> : null}
    </button>
  );
}