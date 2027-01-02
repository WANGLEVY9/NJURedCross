'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { resolutionOf, type FeedbackResolution } from '@njuredcross/shared/feedback-resolution';
import { patchFeedback, type FeedbackItem } from './feedback-api';

const SendIcon = CONSOLE_ICONS.send;

const NARROW_QUERY = '(max-width: 720px)';

export interface ResolutionDrawerProps {
  item: FeedbackItem | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string, resolution: FeedbackResolution, mailOk: boolean) => void;
}

/** feedback.js:155-225 — the only write surface on this page. */
export function ResolutionDrawer({ item, onOpenChange, onSaved }: ResolutionDrawerProps) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const { notify } = useFlash();
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<FeedbackItem | null>(item);
  const [busy, setBusy] = useState(false);
  const [solution, setSolution] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const fieldRef = useRef<FieldHandle | null>(null);
  const draftRef = useRef('');
  const busyRef = useRef(false);

  // The body must survive the exit animation, so the subject is kept after the
  // parent clears `item`; the draft resets on open, never on close.
  useEffect(() => {
    if (!item) return;
    setSubject(item);
    setSolution('');
    setFieldError(null);
    setFormError(null);
    busyRef.current = false;
  }, [item]);

  useLayoutEffect(() => {
    draftRef.current = solution;
  });

  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  const submit = async () => {
    if (busyRef.current || !subject) return;
    const text = solution.trim();
    if (!text) {
      setFieldError('请填写解决方案。');
      fieldRef.current?.focus();
      return;
    }
    setFieldError(null);
    setFormError(null);
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await patchFeedback(subject.id, { resolved: true, solution: text, expectedVersion: subject.version });
      guard?.markSaved();
      onSaved(subject.id, resolutionOf(result), result.notification?.ok === true);
    } catch (error) {
      const failure = error as ApiError;
      setFormError(failure.message || '解决方案未保存。');
      notify({
        tone: 'error',
        title: failure.isOffline ? '网络连接中断' : '解决方案未保存',
        message: failure.message || '请稍后重试，或联系平台管理员。',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={item !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow="问题反馈处理"
      title="填写解决方案"
      description="请确认问题已经修正，再填写反馈人能够理解的解决方案。"
      width={560}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={() => void controller?.close()}>
            取消
          </Button>
          <span className="flex-1" />
          <Button variant="primary" icon={SendIcon} loading={busy} onClick={submit}>
            保存并发送结果
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="feedback-item__solution feedback-item__solution--original">
          <p className="t-label">反馈内容</p>
          <p>{subject?.content ?? ''}</p>
        </div>
        <Field
          ref={fieldRef}
          label="解决方案"
          name={subject ? `feedback-solution-${subject.id}` : 'feedback-solution'}
          multiline
          rows={6}
          required
          maxLength={500}
          placeholder="说明问题原因、已采取的措施和处理结果"
          hint="保存后会以邮件形式发送给反馈人，最多 500 字。"
          disabled={busy}
          value={solution}
          error={fieldError}
          onInput={(event) => {
            setSolution(event.target.value);
            if (event.target.value.trim()) setFieldError(null);
          }}
        />
        <div aria-live="polite">
          {formError ? (
            <Notice tone="error" title="保存未完成">
              {formError}
            </Notice>
          ) : null}
        </div>
      </div>
    </Surface>
  );
}
