'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ACTIVITY_CATEGORY_OPTIONS,
  ACTIVITY_FEEDBACK_ANSWER_LIMIT,
  ACTIVITY_FEEDBACK_FORMS,
} from '../../../public/app/shared/activity-taxonomy.js';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { Segmented } from '@/components/ui/segmented';
import { getSessionState, request, type ApiError } from '@/lib/api';
import { shellIcon } from './icons';

const CATEGORIES = ['活动', '物资', '内建', '宣传', '其他'];
const MAX_LENGTH = 200;

interface FeedbackActivity {
  id: string;
  name?: string;
  startAt?: string;
  status?: string;
  center?: string;
  location?: string;
  locations?: string[];
  feedbackTemplate?: string;
}

interface FeedbackFormSchema {
  label: string;
  fields: string[][];
}

export interface FeedbackResult {
  tone: 'success' | 'warning';
  title: string;
  message: string;
}

const centerOf = (activity: FeedbackActivity) => activity.center || '未分类';
const charCount = (value: string) => Array.from(value).length;

function activityLabel(activity: FeedbackActivity): string {
  return [activity.name, activity.startAt ? String(activity.startAt).slice(0, 10) : '', activity.status].filter(Boolean).join(' · ');
}

export function FeedbackDrawer({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (result: FeedbackResult) => void;
}) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [category, setCategory] = useState('');
  const [activityCenter, setActivityCenter] = useState('');
  const [activityId, setActivityId] = useState('');
  const [activities, setActivities] = useState<FeedbackActivity[]>([]);
  const [activityState, setActivityState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle');
  const [activityError, setActivityError] = useState('');
  const [content, setContent] = useState('');
  const [email, setEmail] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ title: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const categoryRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<FieldHandle | null>(null);
  const emailRef = useRef<FieldHandle | null>(null);
  const activityRef = useRef<FieldHandle | null>(null);
  const answerRefs = useRef(new Map<string, FieldHandle | null>());
  const busyRef = useRef(false);
  const draftRef = useRef<unknown>(null);
  const loadedRef = useRef(false);

  const session = getSessionState();
  const authenticated = session.authenticated;
  const selected = activities.find((activity) => activity.id === activityId);
  const template = category === '活动' ? selected?.feedbackTemplate : undefined;
  const schema: FeedbackFormSchema | null =
    template && Object.hasOwn(ACTIVITY_FEEDBACK_FORMS, template) ? (ACTIVITY_FEEDBACK_FORMS as Record<string, FeedbackFormSchema>)[template] : null;

  // Answers belong to one activity+template pair, so switching activities keeps
  // each draft instead of bleeding values across forms.
  const draftKey = `${activityId}:${template ?? ''}`;
  const answers = drafts[draftKey] ?? {};
  const setAnswer = (name: string, value: string) =>
    setDrafts((current) => ({ ...current, [draftKey]: { ...(current[draftKey] ?? {}), [name]: value } }));

  // Layout effect, not render: the draft guard baselines on the next frame and
  // must already see the current draft, or a pristine drawer looks dirty.
  useLayoutEffect(() => {
    draftRef.current = { category, activityCenter, activityId, content, email, drafts };
    busyRef.current = busy;
  });
  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  const setError = (key: string, message: string) => setErrors((current) => ({ ...current, [key]: message }));

  const loadActivities = useCallback(async () => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    setActivityState('loading');
    try {
      const result = await request<{ activities?: FeedbackActivity[] }>('/api/public/feedback/activities');
      const list = (result.activities ?? []).filter((activity) => activity?.id);
      setActivities(list);
      setActivityState(list.length ? 'ready' : 'empty');
    } catch (error) {
      loadedRef.current = false;
      setActivityError((error as ApiError).message || '活动列表暂时无法读取。');
      setActivityState('error');
    }
  }, []);

  // Reset on open, not on close: clearing the draft while the close guard is
  // still evaluating would make a dirty drawer look pristine (cancel skips the
  // discard confirmation) or a saved drawer look dirty (submit re-prompts).
  useEffect(() => {
    if (!open) return;
    loadedRef.current = false;
    setCategory('');
    setActivityCenter('');
    setActivityId('');
    setActivities([]);
    setActivityState('idle');
    setContent('');
    setEmail('');
    setDrafts({});
    setErrors({});
    setFormError(null);
    categoryRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
  }, [open]);

  useEffect(() => {
    if (open && category === '活动') void loadActivities();
  }, [open, category, loadActivities]);

  const inCenter = activityCenter ? activities.filter((activity) => centerOf(activity) === activityCenter) : activities;
  const centerNames = [...new Set(activities.map(centerOf))];
  const centers = [
    ...ACTIVITY_CATEGORY_OPTIONS.filter((center: string) => centerNames.includes(center)),
    ...centerNames.filter((center) => center !== '未分类' && !ACTIVITY_CATEGORY_OPTIONS.includes(center)),
    ...(centerNames.includes('未分类') ? ['未分类'] : []),
  ];

  const activityHint = !inCenter.length
    ? '该中心当前没有可反馈的活动。'
    : selected?.locations?.length
      ? `服务地点：${selected.locations.join('、')}`
      : !activityCenter
        ? '可不选中心，直接选择或搜索关联活动。'
        : '反馈提交后会直接发送给该活动的负责人。';

  const submit = async () => {
    setFormError(null);
    if (!category) {
      setError('category', '请先选择问题分类。');
      categoryRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
      return;
    }
    if (category === '活动' && !activityId) {
      setError('activity', '请选择反馈对应的活动。');
      activityRef.current?.focus();
      if (activityState !== 'ready') setFormError({ title: '活动列表尚未加载完成', message: '活动列表尚未加载完成，请稍后重试。' });
      return;
    }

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

    if (!authenticated) {
      const control = emailRef.current?.control as HTMLInputElement | null;
      if (!control?.reportValidity()) {
        control?.focus();
        return;
      }
    }

    setBusy(true);
    try {
      const result = await request<{ message?: string; notification?: { required?: boolean; ok?: boolean } }>('/api/public/feedback', {
        method: 'POST',
        body: {
          category,
          ...payload,
          ...(category === '活动' ? { activityId } : {}),
          ...(!authenticated ? { contactEmail: email } : {}),
        },
      });
      guard?.markSaved();
      const undelivered = result.notification?.required && !result.notification.ok;
      onSaved({
        tone: undelivered ? 'warning' : 'success',
        title: undelivered ? '反馈已记录，但负责人邮件暂未送达' : '反馈已提交',
        message: result.message ?? '',
      });
      onOpenChange(false);
    } catch (error) {
      setFormError({ title: '提交未完成', message: (error as ApiError).message || '反馈未提交，请稍后重试。' });
    } finally {
      setBusy(false);
    }
  };

  const Send = shellIcon('send');
  const count = charCount(content);

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow="南京大学红十字会 · 问题反馈"
      title="告诉我们哪里可以做得更好"
      description="请选择问题所属分类；活动反馈可先按中心筛选，也可直接选择或搜索活动。"
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <span className="spacer" />
          <Button variant="primary" icon={Send} loading={busy} onClick={submit}>
            提交反馈
          </Button>
        </>
      }
    >
      <div className="feedback-compose">
        <Notice tone="info">
          {authenticated
            ? '活动类反馈会直接发送给所选活动的负责人；管理员完成后，解决方案会发送到你在“会员中心 › 通知偏好”中设置的收信邮箱。'
            : '活动类反馈会直接发送给所选活动的负责人；管理员完成后，解决方案会发送到你填写的处理结果接收邮箱。请勿填写密码、身份证号等敏感信息。'}
        </Notice>

        <div className="feedback-compose__field" data-feedback-category="true">
          <p className="field__label">
            <span>问题分类</span>
            <span className="field__req">必选</span>
          </p>
          <div ref={categoryRef}>
            <Segmented
              role="radiogroup"
              layout="equal"
              ariaLabel="问题分类"
              describedBy="feedback-category-error"
              items={CATEGORIES.map((value) => ({ value, label: value }))}
              value={category}
              onChange={(value) => {
                setCategory(value);
                setError('category', '');
              }}
            />
          </div>
          <p id="feedback-category-error" role="alert" aria-live="polite" hidden={!errors.category} className="field__error">
            {errors.category}
          </p>
        </div>

        {category === '活动' ? (
          <div className="feedback-compose__activity">
            {activityState === 'loading' ? <Notice tone="neutral">正在读取可反馈的活动…</Notice> : null}
            {activityState === 'empty' ? <Notice tone="warning">当前没有可供选择的活动。</Notice> : null}
            {activityState === 'error' ? (
              <>
                <Notice tone="error" title="无法选择活动">
                  {activityError}
                </Notice>
                <Button variant="secondary" size="sm" onClick={() => void loadActivities()}>
                  重新读取活动
                </Button>
              </>
            ) : null}
            {activityState === 'ready' ? (
              <div className="feedback-compose__activity-fields">
                <Field
                  label="中心分类（可选）"
                  name="feedback-activity-center"
                  options={[{ value: '', label: '全部中心' }, ...centers.map((center: string) => ({ value: center, label: center }))]}
                  value={activityCenter}
                  onInput={(event) => {
                    setActivityCenter(event.target.value);
                    setActivityId('');
                  }}
                />
                <Field
                  ref={activityRef}
                  label="关联活动"
                  name="feedback-activity"
                  required
                  searchable
                  disabled={!inCenter.length}
                  error={errors.activity || null}
                  hint={activityHint}
                  value={activityId}
                  options={[
                    { value: '', label: inCenter.length ? '请选择或搜索活动' : '该中心暂无活动', disabled: true },
                    ...inCenter.map((activity) => ({
                      value: activity.id,
                      label: activityLabel(activity),
                      description: activity.locations?.length
                        ? activity.locations.join(' / ')
                        : [centerOf(activity), activity.location].filter(Boolean).join(' · '),
                    })),
                  ]}
                  onInput={(event) => {
                    setActivityId(event.target.value);
                    setError('activity', '');
                  }}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {schema ? (
          <div className="stack-3" aria-live="polite">
            <h3 className="t-h3">{schema.label}</h3>
            {schema.fields.map(([name, label], index) =>
              name === 'rating' ? (
                <Field
                  key={name}
                  ref={(node) => {
                    answerRefs.current.set(name, node);
                  }}
                  label={template === 'ihl' ? `${index + 1}. ${label}` : label}
                  name={`activity-feedback-${name}`}
                  required
                  error={errors[name] || null}
                  value={answers[name] ?? ''}
                  options={[{ value: '', label: '请选择评分' }, ...[1, 2, 3, 4, 5].map((value) => ({ value: String(value), label: `${value} 星` }))]}
                  onInput={(event) => {
                    setAnswer(name, event.target.value);
                    setError(name, '');
                  }}
                />
              ) : (
                <Field
                  key={name}
                  ref={(node) => {
                    answerRefs.current.set(name, node);
                  }}
                  label={template === 'ihl' ? `${index + 1}. ${label}` : label}
                  name={`activity-feedback-${name}`}
                  multiline
                  rows={3}
                  required={template !== 'simple-rating'}
                  error={errors[name] || null}
                  hint={`最多 ${ACTIVITY_FEEDBACK_ANSWER_LIMIT} 字`}
                  value={answers[name] ?? ''}
                  onInput={(event) => {
                    setAnswer(name, event.target.value);
                    setError(name, '');
                  }}
                />
              ),
            )}
          </div>
        ) : (
          <div className="stack-2">
            <Field
              ref={contentRef}
              label="反馈意见"
              name="feedback-content"
              multiline
              rows={6}
              required
              error={errors.content || null}
              placeholder="请具体描述你遇到的问题或建议，最多 200 字"
              value={content}
              onInput={(event) => {
                setContent(event.target.value);
                setError('content', charCount(event.target.value) > MAX_LENGTH ? `反馈意见不能超过 ${MAX_LENGTH} 字。` : '');
              }}
            />
            <p className="feedback-compose__counter t-caption" role="status" aria-live="polite" aria-atomic="true" data-limit={count >= MAX_LENGTH ? 'reached' : undefined}>
              {count} / {MAX_LENGTH} 字
            </p>
          </div>
        )}

        {!authenticated ? (
          <Field
            ref={emailRef}
            label="处理结果接收邮箱"
            name="feedback-result-email"
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            placeholder="name@smail.nju.edu.cn"
            hint="管理员完成处理后，解决方案会发送到该邮箱。"
            value={email}
            onInput={(event) => setEmail(event.target.value)}
          />
        ) : null}

        <div aria-live="polite">
          {formError ? (
            <Notice tone="error" title={formError.title}>
              {formError.message}
            </Notice>
          ) : null}
        </div>
      </div>
    </Drawer>
  );
}