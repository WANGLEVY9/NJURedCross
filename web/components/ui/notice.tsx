import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export type NoticeTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

const TONE: Record<NoticeTone, { box: string; icon: LucideIcon }> = {
  neutral: { box: 'border-line bg-surface-muted text-ink-secondary', icon: Info },
  info: { box: 'border-info/30 bg-info-soft text-info', icon: Info },
  success: { box: 'border-success/30 bg-success-soft text-success', icon: CheckCircle2 },
  warning: { box: 'border-warning/30 bg-warning-soft text-warning', icon: AlertTriangle },
  error: { box: 'border-error/30 bg-error-soft text-error', icon: XCircle },
};

/** Inline notice: icon + optional title + reading-aligned body. */
export function Notice({
  children,
  tone = 'neutral',
  title,
  icon: Icon,
  className,
}: {
  children: ReactNode;
  tone?: NoticeTone;
  title?: string;
  icon?: LucideIcon;
  className?: string;
}) {
  const preset = TONE[tone];
  const Glyph = Icon ?? preset.icon;
  return (
    <div data-slot="notice" data-tone={tone} className={cn('flex items-start gap-2.5 rounded-lg border px-3.5 py-3', preset.box, className)}>
      <Glyph aria-hidden className="mt-0.5 size-4 flex-none" />
      <div className="flex flex-col gap-0.5">
        {title ? <p className="t-title text-ink">{title}</p> : null}
        <div className="t-secondary text-ink-secondary">{children}</div>
      </div>
    </div>
  );
}