'use client';

/**
 * Port of `public/app/portal/activity-personal-card.js` (37 lines).
 *
 * `personalActivityCard` is the 我的参与进度 panel; `withPersonalActivity` is the
 * authenticated-only loader that prepends it to a closed activity page. In React
 * the loader becomes `<PersonalActivitySlot>`: it owns the skeleton, the warning
 * notice and the retry button, so no section is ever hidden while data is in
 * flight or unavailable.
 *
 * Identity matching stays account-scoped (`/api/portal/workflow/me`); a
 * participant is never matched by name.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { request } from '@/lib/api';
import { usePortalSession } from '@/components/portal/session-gate';
import { DefinitionList, FeedbackRegion, type Feedback } from './activity-bits';
import { ActivityFeedbackDrawer, type ActivityFeedback, type ActivityFeedbackResult } from './activity-feedback';
import { registrationOutcome, type WorkflowRegistration } from './activity-semantics';
import type { DetailEvent } from './event-detail-model';

interface MinePayload {
  registrations: WorkflowRegistration[];
}

interface FeedbackPayload {
  feedbacks: (ActivityFeedback & { content?: string })[];
}

export function PersonalActivityCard({
  records,
  ended = false,
  feedbacks = [],
  activityId = '',
  activityTemplate,
  onRefresh,
  onFeedback,
}: {
  records: WorkflowRegistration[];
  ended?: boolean;
  feedbacks?: ActivityFeedback[] | null;
  activityId?: string;
  activityTemplate?: string;
  onRefresh: () => void | Promise<void>;
  onFeedback?: (feedback: Feedback) => void;
}) {
  const [compose, setCompose] = useState<{ existing: ActivityFeedback | null } | null>(null);
  const onSaved = useCallback(
    (result: ActivityFeedbackResult) => {
      onFeedback?.({ tone: result.tone, title: result.title, message: result.message });
      void onRefresh();
    },
    [onFeedback, onRefresh],
  );
  return (
    <Panel title="我的参与进度" className="personal-activity-card">
      <div className="stack-3">
        {records.map((row) => {
          const outcome = registrationOutcome(row);
          return (
            <article className="stack-2" key={row.code}>
              <DefinitionList
                rows={[
                  ['我的报名状态', outcome.label],
                  ['岗位与时间', [row.position, row.date, row.slot].filter(Boolean).join(' · ') || '以活动安排为准'],
                  ['我的时长', row.hours?.summarySynced ? '已入账' : row.hours?.hours ? '处理中 · 已核定' : '处理中'],
                  row.hours?.hours
                    ? [
                        '核定时长',
                        `服务 ${row.hours.hours.serviceHours} 小时 · 培训 ${row.hours.hours.trainingHours} 小时 · 交通 ${row.hours.hours.travelHours} 小时`,
                      ]
                    : null,
                  ['时长进度', row.hours?.label || row.entryStatus || '待负责人确认'],
                  ['下一步', outcome.next],
                ]}
              />
              {row.reason ? <Notice tone="neutral">{row.reason}</Notice> : null}
            </article>
          );
        })}
        {!records.length ? <p>暂无本活动的报名记录。</p> : null}
        {ended && records.length ? (
          <>
            {feedbacks === null ? (
              <>
                <Notice tone="warning">反馈记录暂时无法读取，请重试后核对。</Notice>
                <Button variant="secondary" onClick={() => void onRefresh()}>
                  重试加载反馈
                </Button>
              </>
            ) : (
              feedbacks.map((item) => (
                <article className="stack-2" key={item.id}>
                  <p>已填写反馈，可修改</p>
                  <p className="feedback-item__content">{item.content}</p>
                  <Button variant="secondary" onClick={() => setCompose({ existing: item })}>
                    修改反馈
                  </Button>
                </article>
              ))
            )}
            <Button variant="secondary" onClick={() => setCompose({ existing: null })}>
              提交活动反馈
            </Button>
            <p className="t-caption">可选择本次活动，向负责人反馈现场体验。</p>
          </>
        ) : null}
      </div>
      <ActivityFeedbackDrawer
        open={compose !== null}
        onOpenChange={(open) => {
          if (!open) setCompose(null);
        }}
        activityId={activityId}
        activityTemplate={activityTemplate}
        existing={compose?.existing ?? null}
        onSaved={onSaved}
      />
    </Panel>
  );
}

/** The ids a closed activity may be referenced by, with `workflow:` stripped. */
export function personalActivityIds(event: DetailEvent): Set<string> {
  const sessions = event.sessions ?? [];
  return new Set(
    [
      event.workflowId,
      event.eventId,
      (event as { id?: string }).id,
      ...sessions.flatMap((session) => [
        (session as { workflowId?: string }).workflowId,
        session.sessionId,
      ]),
    ]
      .filter(Boolean)
      .map((id) => String(id).replace(/^workflow:/, '')),
  );
}

export function PersonalActivitySlot({ event }: { event: DetailEvent }) {
  const { authenticated, ready } = usePortalSession();
  const [state, setState] = useState<{
    records: WorkflowRegistration[];
    feedbacks: ActivityFeedback[] | null;
    ended: boolean;
    failed: boolean;
    loading: boolean;
  }>({ records: [], feedbacks: [], ended: false, failed: false, loading: true });
  const [tick, setTick] = useState(0);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const load = useCallback(async () => {
    const ids = personalActivityIds(event);
    const ended = event.status === '已结束';
    try {
      const [data, ownFeedback] = await Promise.all([
        request<MinePayload>('/api/portal/workflow/me'),
        ended ? request<FeedbackPayload>('/api/public/feedback/mine').catch(() => null) : Promise.resolve(null),
      ]);
      const feedbacks = ownFeedback
        ? ownFeedback.feedbacks.filter(
            (item) => item.category === '活动' && ids.has(String(item.activityId).replace(/^workflow:/, '')),
          )
        : null;
      setState({
        records: data.registrations.filter((row) => ids.has(row.eventId)),
        feedbacks,
        ended,
        failed: false,
        loading: false,
      });
    } catch {
      setState((current) => ({ ...current, failed: true, loading: false }));
    }
  }, [event]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    void load();
  }, [ready, authenticated, load, tick]);

  if (!ready || !authenticated) return null;
  if (state.loading) return <SkeletonBlock className="personal-activity-skeleton" />;
  if (state.failed) {
    return (
      <div className="stack-3">
        <Notice tone="warning">个人参与进度暂时无法加载</Notice>
        <Button
          variant="secondary"
          onClick={() => {
            setState((current) => ({ ...current, loading: true, failed: false }));
            setTick((value) => value + 1);
          }}
        >
          重试加载参与进度
        </Button>
      </div>
    );
  }
  return (
    <>
      <PersonalActivityCard
        records={state.records}
        ended={state.ended}
        feedbacks={state.feedbacks}
        activityId={event.eventId || (event.workflowId ? `workflow:${event.workflowId}` : '')}
        activityTemplate={event.feedbackTemplate}
        onRefresh={load}
        onFeedback={setFeedback}
      />
      {feedback ? <FeedbackRegion feedback={feedback} onDismiss={() => setFeedback(null)} /> : null}
    </>
  );
}