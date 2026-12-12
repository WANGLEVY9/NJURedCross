'use client';

/**
 * Activity-scoped feedback composer for the personal progress card.
 *
 * `components/shell/feedback-drawer.tsx` is the shared shell drawer, but it only
 * creates a new feedback: it has no `existingFeedback` edit path and no activity
 * preselection, and it is outside this slice's ownership. Native
 * `portal/feedback-drawer.js` supports both, and `activity-personal-card.js`
 * calls it with `{category:'活动', activityId}` and with `{existingFeedback}`.
 * This local drawer ports exactly those two calls (validation, structured
 * template payload, `expectedVersion` optimistic lock, notification wording);
 * the handoff records it so the main agent can fold it into the shell drawer.
 *
 * The card only renders for an authenticated account, so native's anonymous
 * contact-email field is not reachable here and is not ported.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ACTIVITY_FEEDBACK_ANSWER_LIMIT,
  ACTIVITY_FEEDBACK_FORMS,
  type ActivityFeedbackFormSchema,
} from '@njuredcross/shared/activity-taxonomy';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { request, type ApiError } from '@/lib/api';
import { shellIcon } from '@/components/shell/icons';

const MAX_LENGTH = 200;
const SendIcon = shellIcon('send');
const charCount = (value: string) => Array.from(value).length;

export interface ActivityFeedback {
  id: string;
  content?: string;
  template?: string;
  answers?: Record<string, unknown>;
  version?: number;
  category?: string;
  activityId?: string;
}

export interface ActivityFeedbackResult {
  tone: 'success' | 'warning';
  title: string;
  message: string;
}

export function ActivityFeedbackDrawer({
  open,
  onOpenChange,
  activityId,
  activityTemplate,
  existing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activityId: string;
  activityTemplate?: string;
  existing?: ActivityFeedback | null;
  onSaved: (result: ActivityFeedbackResult) => void;
}) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [content, setContent] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ title: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const draftRef = useRef<unknown>(null);
  const contentRef = useRef<FieldHandle | null>(null);
  const answerRefs = useRef(new Map<string, FieldHandle | null>());

  const template = existing ? existing.template : activityTemplate;
  const schema: ActivityFeedbackFormSchema | null =
    template && Object.hasOwn(ACTIVITY_FEEDBACK_FORMS, template) ? ACTIVITY_FEEDBACK_FORMS[template] : null;

  // Reset on open, not on close: clearing the draft while the close guard is
  // still installed would make a dirty drawer look pristine.
  useEffect(() => {
    if (!open) return;
    setContent(existing?.content ?? '');
    const initial: Record<string, string> = {};
    for (const [name, value] of Object.entries(existing?.answers ?? {})) initial[name] = String(value ?? '');
    setAnswers(initial);
    setErrors({});
    setFormError(null);
    setBusy(false);
    busyRef.current = false;
  }, [open, existing]);

  useEffect(() => {
    draftRef.current = { content, answers };
  }, [content, answers]);
  const guard = useDrawerDraft(controller, {
    readFields: () => draftRef.current,
    isBusy: () => busyRef.current,
  });

  const setError = useCallback((name: string, message: string) => {
    setErrors((current) => ({ ...current, [name]: message }));
  }, []);

  const submit = useCallback(async () => {
    setFormError(null);
    let payload: Record<string, unknown>;
    if (schema) {
      const collected: Record<string, unknown> = {};
      for (const [name] of schema.fields) {
        const value = (answers[name] ?? '').trim();
        const required = template !== 'simple-rating' || name === 'rating';
        const message = !value && required ? '请填写此项。' : charCount(value) > ACTIVITY_FEEDBACK_ANSWER_LIMIT ? '此项回答超出字数限制。' : '';
        if (message) {
          setError(name, message);
          answerRefs.current.get(name)?.focus();
          return;
        }
        collected[name] = name === 'rating' ? Number(value) : value;
      }
      payload = { template, answers: collected };
    } else {
      const text = content.trim();
      if (!text || charCount(text) > MAX_LENGTH) {
        setError('content', !text ? '请填写反馈意见。' : `反馈意见不能超过 ${MAX_LENGTH} 字。`);
        contentRef.current?.focus();
        return;
      }
      payload = { content: text };
    }
    setBusy(true);
    busyRef.current = true;
    try {
      const result = await request<{ message?: string; notification?: { required?: boolean; ok?: boolean } }>(
        existing ? `/api/public/feedback/mine/${encodeURIComponent(existing.id)}` : '/api/public/feedback',
        {
          method: existing ? 'PATCH' : 'POST',
          body: existing
            ? { ...payload, expectedVersion: existing.version }
            : { category: '活动', ...payload, activityId },
        },
      );
      guard?.markSaved();
      const undelivered = result.notification?.required && !result.notification.ok;
      onSaved({
        tone: undelivered ? 'warning' : 'success',
        title: undelivered ? '反馈已记录，但负责人邮件暂未送达' : existing ? '反馈已更新' : '反馈已提交',
        message: result.message ?? '',
      });
      onOpenChange(false);
    } catch (error) {
      setFormError({ title: '提交未完成', message: (error as ApiError).message || '反馈未提交，请稍后重试。' });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [schema, answers, template, content, existing, activityId, guard, onSaved, onOpenChange, setError]);

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow="南京大学红十字会 · 问题反馈"
      title={existing ? '修改活动反馈' : '告诉我们哪里可以做得更好'}
      description="反馈提交后会直接发送给该活动的负责人。"
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <span className="spacer" />
          <Button variant="primary" icon={SendIcon} loading={busy} onClick={() => void submit()}>
            提交反馈
          </Button>
        </>
      }
    >
      <div className="stack-4 activity-feedback-compose">
        {formError ? (
          <Notice tone="error" title={formError.title}>
            {formError.message}
          </Notice>
        ) : null}
        {schema ? (
          <>
            <h3 className="t-h3">{schema.label}</h3>
            {schema.fields.map(([name, label], index) => {
              const rating = name === 'rating';
              return (
                <Field
                  key={name}
                  ref={(handle) => {
                    answerRefs.current.set(name, handle);
                  }}
                  label={template === 'ihl' ? `${index + 1}. ${label}` : label}
                  name={`activity-feedback-${name}`}
                  value={answers[name] ?? ''}
                  required={template !== 'simple-rating' || rating}
                  options={
                    rating
                      ? [
                          { value: '', label: '请选择评分' },
                          ...[1, 2, 3, 4, 5].map((value) => ({ value: String(value), label: `${value} 星` })),
                        ]
                      : null
                  }
                  multiline={!rating}
                  rows={3}
                  hint={rating ? undefined : `最多 ${ACTIVITY_FEEDBACK_ANSWER_LIMIT} 字`}
                  error={errors[name] || null}
                  onInput={(event) => {
                    const value = event.currentTarget.value;
                    setAnswers((current) => ({ ...current, [name]: value }));
                    setError(name, '');
                  }}
                />
              );
            })}
          </>
        ) : (
          <Field
            ref={contentRef}
            label="反馈意见"
            name="activity-feedback-content"
            multiline
            rows={4}
            required
            maxLength={MAX_LENGTH}
            value={content}
            hint={`最多 ${MAX_LENGTH} 字，当前 ${charCount(content)} 字。`}
            error={errors.content || null}
            onInput={(event) => {
              setContent(event.currentTarget.value);
              setError('content', '');
            }}
          />
        )}
      </div>
    </Drawer>
  );
}