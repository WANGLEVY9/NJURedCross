'use client';

/**
 * Shared furniture for the three materials subpages that own their markup
 * (借用 / 归还 / 场地). Every piece is a port of a native primitive that has no
 * frozen web counterpart yet:
 *
 *  - receipt()      ui/primitives.js:806-818
 *  - copyableCode() ui/primitives.js:872-896
 *  - notify.*       core/toast.js — web has no toast primitive, so the accepted
 *                   tasks-view pattern is reused: one fixed, self-dismissing
 *                   role="status" region per page.
 *  - fieldset / formpage / back link  public/styles/portal.css:441-455
 *
 * This file lives under borrow/_borrow because that is the only directory in
 * this slice the return and rooms routes may import from; it is not a shared
 * component and must not be moved into components/ui by this slice.
 */
import { useCallback, useEffect, type ReactNode } from 'react';
import { IconButton } from '@/components/ui/button';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';

const ChevronLeftIcon = shellIcon('chevronLeft');
const CheckIcon = shellIcon('check');
const CopyIcon = shellIcon('copy');
const CloseIcon = shellIcon('close');

export interface MaterialFeedback {
  tone: NoticeTone;
  title: string;
  message: string;
}

export type FeedbackSink = (next: MaterialFeedback) => void;

/** notify.success / notify.warning / reportError → one polite live region. */
export function MaterialFeedbackRegion({ feedback, onDismiss }: { feedback: MaterialFeedback | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(onDismiss, 7000);
    return () => clearTimeout(timer);
  }, [feedback, onDismiss]);
  if (!feedback) return null;
  return (
    <div className="msub-feedback" role="status" aria-live="polite" aria-atomic="true">
      <Notice tone={feedback.tone} title={feedback.title}>
        {feedback.message}
      </Notice>
      <IconButton label="关闭提示" icon={CloseIcon} variant="ghost" size="sm" onClick={onDismiss} />
    </div>
  );
}

/**
 * Native shows an info notice while a region loads. The frozen loading primitive
 * is a skeleton, so both are rendered: the verbatim copy stays visible and the
 * skeleton carries the structure-first loading state.
 */
export function LoadingNotice({ text, label }: { text: string; label: string }) {
  return (
    <div className="stack-4" role="status" aria-label={label}>
      <Notice tone="info">{text}</Notice>
      <SkeletonBlock className="msub-skeleton" />
    </div>
  );
}

export function BackToPlaza() {
  return (
    <ShellLink className="msub-back t-caption" href="/materials">
      <ChevronLeftIcon aria-hidden className="ico ico--sm" />
      <span>返回物资广场</span>
    </ShellLink>
  );
}

/** `.fieldset` + `.fieldset__head` (portal.css:451-455). */
export function FormSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="msub-fieldset">
      <div className="msub-fieldset__head">
        <h2 className="t-h3">{title}</h2>
        {description ? <p className="t-caption">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

export type ReceiptRow = readonly [string, string];

/** receipt({title, rows}) — success-soft card, mono values, 88px term column. */
export function MaterialReceipt({ title, rows }: { title: string; rows: readonly ReceiptRow[] }) {
  return (
    <div className="msub-receipt" data-slot="receipt">
      <div className="msub-receipt__head">
        <CheckIcon aria-hidden className="ico ico--sm" />
        <b className="t-title">{title}</b>
      </div>
      <dl className="msub-receipt__rows">
        {rows.map(([term, value]) => (
          <div className="msub-receipt__row" key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** copyableCode(value, {label}) — clipboard write with the native two outcomes. */
export function CopyCode({ value, label, onFeedback }: { value: string; label: string; onFeedback: FeedbackSink }) {
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
      onFeedback({ tone: 'success', title: '已复制到剪贴板', message: value });
    } catch {
      onFeedback({ tone: 'warning', title: '无法访问剪贴板', message: '请手动选择文本后复制。' });
    }
  }, [value, onFeedback]);
  return (
    <button type="button" className="msub-copy" title={label} aria-label={label + ' ' + value} onClick={() => void copy()}>
      <code className="t-data">{value}</code>
      <CopyIcon aria-hidden className="ico ico--sm t-faint" />
    </button>
  );
}
