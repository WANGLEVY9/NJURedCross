'use client';

/**
 * Native `notify.*` / `reportError` (core/toast.js). web has no toast primitive,
 * so the page owns a fixed live region with the same geometry, layer and
 * per-tone TTL as the frozen portal precedent (`_community/community-view.tsx`).
 * Native stacks up to MAX_STACK toasts; the stack is kept because a rejected
 * batch emits one warning per skipped file and only the last would survive a
 * single-message region.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';

const CloseIcon = shellIcon('close');

/** toast.js:10 — verbatim, including the longer error dwell. */
const TTL: Record<NoticeTone, number> = {
  success: 3600,
  info: 4200,
  warning: 6000,
  error: 8000,
  neutral: 4200,
};
const MAX_STACK = 4;

export interface SubmitFeedback {
  tone: NoticeTone;
  title: string;
  message?: string;
}

interface FeedbackItem extends SubmitFeedback {
  id: number;
}

export interface FeedbackSink {
  items: FeedbackItem[];
  push: (next: SubmitFeedback) => void;
  dismiss: (id: number) => void;
}

export function useSubmitFeedback(): FeedbackSink {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const seq = useRef(0);
  const push = useCallback((next: SubmitFeedback) => {
    seq.current += 1;
    const id = seq.current;
    setItems((previous) => [...previous, { ...next, id }].slice(-MAX_STACK));
  }, []);
  const dismiss = useCallback((id: number) => {
    setItems((previous) => previous.filter((item) => item.id !== id));
  }, []);
  return { items, push, dismiss };
}

function FeedbackToast({ item, onDismiss }: { item: FeedbackItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(item.id), TTL[item.tone]);
    return () => clearTimeout(timer);
  }, [item.id, item.tone, onDismiss]);
  return (
    <div className="submit-feedback__item" role={item.tone === 'error' ? 'alert' : 'status'}>
      <Notice tone={item.tone} title={item.title}>
        {item.message}
      </Notice>
      <IconButton label="关闭提示" icon={CloseIcon} variant="ghost" size="sm" onClick={() => onDismiss(item.id)} />
    </div>
  );
}

export function SubmitFeedbackRegion({ items, dismiss }: { items: FeedbackItem[]; dismiss: (id: number) => void }) {
  if (!items.length) return null;
  return (
    <div className="submit-feedback" aria-live="polite" data-slot="submit-feedback">
      {items.map((item) => (
        <FeedbackToast key={item.id} item={item} onDismiss={dismiss} />
      ))}
    </div>
  );
}