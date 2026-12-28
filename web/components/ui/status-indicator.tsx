import type { IndicatorTone } from '@njuredcross/shared';
import { statusFor } from '@njuredcross/shared';
import { cn } from '@/lib/cn';

const TONE: Record<IndicatorTone, string> = {
  idle: 'text-muted',
  neutral: 'text-muted',
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-error',
  info: 'text-info',
  accent: 'text-accent',
};

/**
 * Status is always colour + text (+ a pulsing dot when live), never colour
 * alone — the frozen accessibility contract from primitives.js.
 */
export function StatusIndicator({
  label,
  tone = 'idle',
  live = false,
  className,
}: {
  label: string;
  tone?: IndicatorTone;
  live?: boolean;
  className?: string;
}) {
  return (
    <span data-slot="status" data-tone={tone} className={cn('inline-flex items-center gap-1.5 font-ui text-caption font-medium', TONE[tone], className)}>
      <span aria-hidden className="status-dot" data-live={live ? 'true' : undefined} />
      <span className="text-ink-secondary">{label}</span>
    </span>
  );
}

/**
 * Generic vocabulary status (审核中 / 已通过 / 已驳回 …) mapped through the
 * shared pure helper, so native and React agree on tone and label.
 */
export function StatusFor({ value, live = false, className }: { value: unknown; live?: boolean; className?: string }) {
  const descriptor = statusFor(value, { live });
  return <StatusIndicator label={descriptor.label} tone={descriptor.tone} live={descriptor.live} className={className} />;
}