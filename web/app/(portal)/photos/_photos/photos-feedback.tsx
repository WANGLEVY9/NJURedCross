'use client';

/**
 * Stacked notifications — port of public/app/core/toast.js.
 *
 * web has no toast primitive, so the native contract is re-established here on
 * top of the frozen `Notice`: per-tone default lifetimes, a four-item stack,
 * de-duplication by `tone:title` (a repeat replaces instead of stacking), hover
 * pauses the countdown, `duration: null` stays until dismissed, and an optional
 * action button runs then dismisses. Upload failures use the sticky variant so
 * the per-file reasons can be read before deciding to retry.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Button, IconButton } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { useCssVars } from '@/lib/use-css-vars';
import type { ErrorLike } from '@/lib/api';

const CloseIcon = shellIcon('close');

const DEFAULT_DURATION: Record<NoticeTone, number> = {
  success: 3600,
  info: 4200,
  warning: 6000,
  error: 8000,
  neutral: 4200,
};
const MAX_STACK = 4;
const LEAVE_GRACE_MS = 1200;

export interface FeedbackAction {
  label: string;
  onClick: () => void;
}

export interface FeedbackInput {
  tone: NoticeTone;
  title: string;
  message: string;
  action?: FeedbackAction | null;
  /** null keeps it until dismissed; omitted uses the per-tone default. */
  duration?: number | null;
}

export interface FeedbackItem extends FeedbackInput {
  id: string;
  key: string;
}

/** reportError (toast.js:141): an abort is silent, status 0 reads as a dropped link. */
export function errorFeedback(error: unknown, fallbackTitle: string): FeedbackInput | null {
  const failure = error as (ErrorLike & { name?: string }) | null;
  if (failure?.name === 'AbortError') return null;
  return {
    tone: 'error',
    title: failure?.status === 0 ? '网络连接中断' : fallbackTitle,
    message: failure?.message || '请稍后重试，或联系平台管理员。',
    duration: DEFAULT_DURATION.error,
  };
}

export function useFeedback() {
  const [items, setItems] = useState<FeedbackItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((previous) => previous.filter((item) => item.id !== id));
  }, []);

  const push = useCallback((next: FeedbackInput | null) => {
    if (!next?.title) return;
    setItems((previous) => {
      const key = `${next.tone}:${next.title}`;
      const item: FeedbackItem = { ...next, id: crypto.randomUUID(), key };
      return [...previous.filter((entry) => entry.key !== key), item].slice(-MAX_STACK);
    });
  }, []);

  return { items, push, dismiss };
}

function FeedbackRow({ item, onDismiss }: { item: FeedbackItem; onDismiss: (id: string) => void }) {
  const ttl = item.duration === undefined ? DEFAULT_DURATION[item.tone] : item.duration;
  const timer = useRef<number | null>(null);
  const bar = useCssVars<HTMLSpanElement>({ '--dur': `${ttl || 0}ms` });

  const start = useCallback(
    (ms: number) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = window.setTimeout(() => onDismiss(item.id), ms);
    },
    [item.id, onDismiss],
  );

  useEffect(() => {
    if (!ttl) return;
    start(ttl);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [ttl, start]);

  const pause = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const node = bar.current;
    if (node) node.style.animationPlayState = 'paused';
  };
  const resume = () => {
    const node = bar.current;
    if (node) node.style.animationPlayState = 'running';
    if (ttl) start(LEAVE_GRACE_MS);
  };

  return (
    <div
      className="photos-toast"
      data-tone={item.tone}
      role={item.tone === 'error' ? 'alert' : 'status'}
      onPointerEnter={pause}
      onPointerLeave={resume}
    >
      <Notice tone={item.tone} title={item.title}>
        {item.message}
      </Notice>
      <div className="photos-toast__actions">
        {item.action ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              item.action?.onClick();
              onDismiss(item.id);
            }}
          >
            {item.action.label}
          </Button>
        ) : null}
        <IconButton label="关闭通知" icon={CloseIcon} variant="ghost" size="sm" onClick={() => onDismiss(item.id)} />
      </div>
      {ttl ? <span className="photos-toast__bar" ref={bar} aria-hidden /> : null}
    </div>
  );
}

export function PhotosFeedback({ items, onDismiss }: { items: FeedbackItem[]; onDismiss: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="photos-feedback">
      {items.map((item) => (
        <FeedbackRow key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
}