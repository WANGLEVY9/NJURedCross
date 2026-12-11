'use client';

/**
 * Small shared pieces of the morning family: the two list surfaces native draws
 * with `definitionList` / `receipt` (primitives.js:806-818, :854-868), the status
 * badge, the card metadata pair, and the first-paint telemetry hook.
 *
 * The React design system has no receipt primitive yet, and the blessing layer's
 * receipt belongs to another agent (§12 D10) — so morning carries its own pair,
 * skinned by app/styles/morning.css.
 */
import { useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { shellIcon } from '@/components/shell/icons';
import { cn } from '@/lib/cn';
import type { ErrorLike } from '@/lib/api';
import { timeBrowserPhase } from '@/lib/telemetry';
import type { MorningCardView } from '../_lib/morning-api';
import { morningStatusLabel, morningStatusTone } from './morning-format';

const CheckIcon = shellIcon('check');

export type MorningRow = [string, ReactNode];

export function MorningDefinitionList({ rows, className }: { rows: (MorningRow | null | undefined | false)[]; className?: string }) {
  return (
    <dl className={cn('morning-dl', className)}>
      {rows.filter(Boolean).map((row) => {
        const [term, description] = row as MorningRow;
        return (
          <div key={term} className="morning-dl__row">
            <dt className="t-caption t-muted">{term}</dt>
            <dd className="t-secondary text-ink-secondary">{description}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function MorningReceipt({ title, rows = [], actions, className }: { title: string; rows?: MorningRow[]; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('morning-receipt', className)}>
      <div className="row-2 items-center">
        <CheckIcon className="ico ico--sm text-success" />
        <b className="t-title text-ink">{title}</b>
      </div>
      <dl className="morning-receipt__rows">
        {rows.map(([term, description]) => (
          <div key={term} className="morning-receipt__row">
            <dt className="t-caption t-muted">{term}</dt>
            <dd className="t-secondary text-ink-secondary">{description}</dd>
          </div>
        ))}
      </dl>
      {actions ? <div className="row-2 flex-wrap items-center">{actions}</div> : null}
    </div>
  );
}

/**
 * morningCardSummary (morning-form.js:57-68). 提交时间 stays the raw stored ISO
 * string — native does not format it here.
 */
export function MorningCardSummary({ card }: { card: MorningCardView }) {
  return (
    <MorningDefinitionList
      rows={[
        ['昵称', card.nickname || '—'],
        ['性别', card.gender || '—'],
        ['学院', card.showDepartment ? card.department || '未填写' : '不公开'],
        ['年级', card.showGrade ? card.grade || '未填写' : '不公开'],
        ['兴趣标签', card.interestTags.length ? card.interestTags.join('、') : '未填写'],
        ['留言', card.note || '未填写'],
        ['提交时间', card.submittedAt || '—'],
        ['审核意见', card.reviewNote || '—'],
      ]}
    />
  );
}

export function MorningStatusBadge({ status }: { status: string | null | undefined }) {
  return <Badge tone={morningStatusTone(status)}>{morningStatusLabel(status)}</Badge>;
}

/**
 * morningCardMetadata (morning-card-detail.js:18-32): the underlined profile
 * chips, then the interest badges. The tags row stays in the DOM even when empty.
 */
export function MorningCardMetadata({ card }: { card: { gender: string; department: string; grade: string; interestTags: string[] } }) {
  const profile = [card.gender, card.department, card.grade].filter(Boolean);
  const tags = Array.isArray(card.interestTags) ? card.interestTags : [];
  return (
    <>
      <div className="morning-plaza-card__tags">
        {profile.map((tag) => (
          <span key={tag} className="morning-plaza-card__tag">
            {tag}
          </span>
        ))}
      </div>
      <div className="morning-plaza-card__profile row-2 row-wrap">
        {tags.length ? (
          tags.map((tag) => (
            <Badge key={tag} tone="neutral">
              {tag}
            </Badge>
          ))
        ) : (
          <span className="t-caption t-muted">暂未填写兴趣标签</span>
        )}
      </div>
    </>
  );
}

/**
 * Inline stand-in for the native toast: the same verbatim copy, announced through
 * a polite live region. There is no toast primitive in web yet (spec §5.0 R2).
 */
export function MorningLiveRegion({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn('flex flex-col gap-3', className)}>
      {children}
    </div>
  );
}

/**
 * reportError (core/toast.js:141-147) as an inline notice: an offline failure
 * renames the title, an aborted one stays silent, and the body keeps the server
 * wording verbatim.
 */
export function morningErrorNotice(error: ErrorLike | null | undefined, fallbackTitle: string): { tone: 'error'; title: string; body: string } | null {
  if ((error as { name?: string } | null)?.name === 'AbortError') return null;
  return {
    tone: 'error',
    title: error?.status === 0 ? '网络连接中断' : fallbackTitle,
    body: error?.message || '请稍后重试，或联系平台管理员。',
  };
}

/**
 * First paint, timed on the actual pathname: the four routes share components, so
 * the route must never be hardcoded to `/morning` (spec §9). Session, module and
 * resource telemetry belong to the shell; `request()` already reports each api
 * call, so this hook only owns `paint`.
 */
export function useMorningPaint(): void {
  const route = usePathname();
  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);
}