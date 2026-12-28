'use client';

import type { ReactNode } from 'react';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { cn } from '@/lib/cn';

/** definitionList() — primitives.js:854. Empty pairs are dropped, as in native. */
export function DetailList({ rows, className }: { rows: ([string, ReactNode] | null | undefined)[]; className?: string }) {
  const kept = rows.filter((row): row is [string, ReactNode] => Boolean(row));
  return (
    <dl className={cn('rb-queue__dl', className)}>
      {kept.map(([term, description]) => (
        <div className="rb-queue__dl-row" key={term}>
          <dt className="t-caption t-muted">{term}</dt>
          <dd className="t-secondary text-ink">{description}</dd>
        </div>
      ))}
    </dl>
  );
}

/** materialSection() — material-ui.js:4. */
export function SectionHead({ title, description }: { title: string; description?: string }) {
  return (
    <div className="rb-queue__section-head">
      <h2 className="t-h3 text-ink">{title}</h2>
      {description ? <p className="t-caption t-muted">{description}</p> : null}
    </div>
  );
}

const BADGE_ICONS: Record<string, typeof CONSOLE_ICONS.check> = {
  matched: CONSOLE_ICONS.check,
  'not-applicable': CONSOLE_ICONS.minus,
  pending: CONSOLE_ICONS.clock,
};

/** checkBadge() — reimbursement-details.js:78. The title carries the caveat. */
export function VerificationBadge({ label, state, message }: { label: string; state: string; message: string }) {
  const Icon = BADGE_ICONS[state] ?? CONSOLE_ICONS.close;
  return (
    <span className={cn('rb-queue__verify', `is-${state}`)} title={message}>
      <Icon aria-hidden className="rb-queue__verify-ico" />
      <span>{label}</span>
    </span>
  );
}

export function Disclosure({ summary, children, className }: { summary: string; children: ReactNode; className?: string }) {
  return (
    <details className={cn('rb-queue__disclosure', className)}>
      <summary className="t-caption">{summary}</summary>
      <div className="rb-queue__disclosure-body">{children}</div>
    </details>
  );
}