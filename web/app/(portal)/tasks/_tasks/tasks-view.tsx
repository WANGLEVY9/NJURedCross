'use client';

/**
 * 任务申领 (`/tasks`) — port of public/app/portal/pages/task-claim.js.
 *
 * No route guard: main.js registers this path without one, and task-claim.js:201
 * swaps the *list region* for `loginRequiredPanel` while the header stays. So the
 * page never redirects and never mounts `PortalGate`; an anonymous visitor gets a
 * 200 with the full intro and the sign-in panel. The React equivalent of
 * `loginRequiredPanel` is the morning family's panel (auth-gate.js:38-58), reused
 * here rather than re-worded.
 *
 * Two data regions, both frozen `useAsyncRegion`: the wish-list (tasks + stats +
 * dictionaries) and 我的申领. They are lazy so a signed-out visit issues no
 * request at all (task-claim.js:203), and they reload when the session flips to
 * authenticated — signing in elsewhere hydrates this page in place.
 *
 * Deliberate deviation from native: a 401 mid-page does not `leaveTo('/login')`.
 * `request()` already clears the session, `onSessionChange` flips this page to
 * its signed-out face, and the visitor keeps the intro instead of a full document
 * load. Same outcome, no navigation.
 */
import { Letterhead } from '@/components/portal/service-letterhead';
import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { requestText } from '@/components/ui/overlay';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { MetricRow } from '@/components/ui/metric';
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';
import { ApiError, type ErrorLike } from '@/lib/api';
import { useReducedMotion } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import { PortalLoginPanel, usePortalSession } from '@/components/portal/session-gate';
import { ClaimCard } from './claim-card';
import { TaskCard } from './task-card';
import { claimTask, EMPTY_TASKS, loadClaims, loadTasks, type TasksModel } from './tasks-data';
import { isOpen, type Claim, type Task } from './tasks-model';

const ChevronLeftIcon = shellIcon('chevronLeft');
const TargetIcon = shellIcon('target');
const StarIcon = shellIcon('star');
const InfoIcon = shellIcon('info');
const InboxIcon = shellIcon('inbox');
const CloseIcon = shellIcon('close');

const INTRO =
  '这里是红会宣传工作的「心愿清单」：谁需要帮忙、需要什么技能，都写在上面。按星级排序，看得上就认领，认领后发布人会收到通知。';
const CLAIM_HINT = '可以留一句话给发布人（可留空）。提交后需管理员审核，通过才正式接单。';

interface Feedback {
  tone: NoticeTone;
  title: string;
  message: string;
}

/** Native toast → a fixed, self-dismissing role="status" region (no toast primitive in web). */
function TasksFeedback({ feedback, onDismiss }: { feedback: Feedback | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(onDismiss, 7000);
    return () => clearTimeout(timer);
  }, [feedback, onDismiss]);
  if (!feedback) return null;
  return (
    <div className="tasks-feedback" role="status" aria-live="polite" aria-atomic="true">
      <Notice tone={feedback.tone} title={feedback.title}>
        {feedback.message}
      </Notice>
      <IconButton label="关闭提示" icon={CloseIcon} variant="ghost" size="sm" onClick={onDismiss} />
    </div>
  );
}

export function TasksView() {
  const pathname = usePathname();
  const route = pathname || '/tasks';
  const { authenticated, ready } = usePortalSession();
  const reduced = useReducedMotion();

  const [tab, setTab] = useState('wishlist');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const push = useCallback((next: Feedback) => setFeedback(next), []);
  const dismiss = useCallback(() => setFeedback(null), []);

  const tasks = useAsyncRegion<TasksModel>({ load: loadTasks, lazy: true });
  const claims = useAsyncRegion<Claim[]>({ load: loadClaims, lazy: true });
  const reloadTasks = tasks.reload;
  const reloadClaims = claims.reload;

  // task-claim.js:203 — `if (isSignedIn()) await load()`. Nothing is requested
  // before the session resolved, and nothing at all when it resolved to anonymous.
  useEffect(() => {
    if (!authenticated) return;
    void reloadTasks();
    void reloadClaims();
  }, [authenticated, reloadTasks, reloadClaims]);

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

  const model = tasks.data ?? EMPTY_TASKS;
  const myClaims = claims.data ?? [];
  const open = model.tasks.filter(isOpen);
  const done = model.tasks.filter((task) => !isOpen(task));

  const claim = useCallback(
    async (task: Task) => {
      if (!isOpen(task)) {
        push({ tone: 'info', title: '这个任务已不可认领', message: `${task.title}：当前状态「${task.status}」。` });
        return;
      }
      const note = await requestText({
        title: `申领任务「${task.title}」`,
        label: '申领备注',
        description: CLAIM_HINT,
      });
      // Cancellation resolves null; an empty note is a distinct, valid answer.
      if (note === null) return;
      try {
        const receipt = await claimTask(task.id, note);
        push({ tone: 'success', title: '已提交申领', message: receipt.message || task.title });
        await Promise.all([reloadTasks(), reloadClaims()]);
      } catch (error) {
        const failure = error as ErrorLike;
        if (failure?.isAuth) return; // the session flip already swapped in the signed-out face
        if (error instanceof ApiError && error.isConflict) {
          push({ tone: 'info', title: '没抢到', message: error.message || '这个任务刚被申领。' });
          await Promise.all([reloadTasks(), reloadClaims()]);
          return;
        }
        push({ tone: 'warning', title: '申领未成功', message: failure?.message || '请稍后重试。' });
      }
    },
    [push, reloadTasks, reloadClaims],
  );

  const tasksFailure = tasks.refreshError ?? tasks.error;
  const claimsFailure = claims.refreshError ?? claims.error;
  const tasksReady = tasks.loaded;
  const claimsReady = claims.loaded;

  return (
    <div className="view tasks-page shell-container" data-reduced={reduced ? 'true' : undefined}>
      <header className="tasks-head letter-title">
        <Letterhead service="/tasks" />
        <ShellLink className="tasks-back t-caption" href="/outreach">
          <ChevronLeftIcon className="ico ico--sm" />
          <span>返回宣传广场</span>
        </ShellLink>
        <div className="tasks-head__eyebrow">
          <p className="t-label tasks-head__label">宣传广场 · 任务申领</p>
          <Badge tone="accent" icon={TargetIcon}>
            心愿清单
          </Badge>
        </div>
        <h1 className="t-h1 tasks-head__title">任务申领</h1>
        <p className="tasks-prose tasks-head__prose">{INTRO}</p>
      </header>

      {!ready ? (
        <div className="stack-4" role="status" aria-label="正在校验登录状态">
          <SkeletonBlock className="tasks-skeleton" />
          <SkeletonBlock className="tasks-skeleton" />
        </div>
      ) : !authenticated ? (
        <PortalLoginPanel what="任务申领" hint="认领记录与你的账号绑定，换设备也能找回。" />
      ) : (
        <div className="stack-5 tasks-body">
          {tasksReady ? (
            <MetricRow columns={3}>
              <SummaryMetric label="待认领" value={model.stats.open} tone="success" />
              <SummaryMetric label="申领审核中" value={model.stats.reviewing} tone="warning" />
              <SummaryMetric label="已认领" value={model.stats.claimed} />
            </MetricRow>
          ) : null}

          <Segmented
            items={[
              { value: 'wishlist', label: `心愿清单（${model.stats.open}）` },
              { value: 'mine', label: `我申领的（${myClaims.length}）` },
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel="任务申领视图"
          />

          {tab === 'wishlist' ? (
            <div className="stack-4">
              {model.myStars ? (
                <Notice tone="info" icon={StarIcon}>
                  {`你的技能星级：${model.myStars} 星。星级越高，越适合认领高星任务。`}
                </Notice>
              ) : (
                <Notice tone="neutral" icon={InfoIcon}>
                  还没有审核通过的技能星级。可在「会员中心 · 我的技能」提交技能，审核通过后星级会显示在这里。
                </Notice>
              )}

              {tasks.loading && !tasksReady ? (
                <div className="stack-4" role="status" aria-label="正在加载心愿清单">
                  <SkeletonBlock className="tasks-skeleton" />
                  <SkeletonBlock className="tasks-skeleton" />
                  <SkeletonBlock className="tasks-skeleton" />
                </div>
              ) : null}

              {tasksReady && open.length ? (
                <div className="stack-4 tasks-list">
                  {open.map((task) => (
                    <TaskCard key={task.id} task={task} levels={model.levels} onClaim={claim} />
                  ))}
                </div>
              ) : null}

              {tasksReady && !open.length && !tasks.loading ? (
                <EmptyState
                  icon={InboxIcon}
                  title="心愿清单暂时空着"
                  description="等宣传中心发布新任务后，这里会出现可以认领的任务。"
                />
              ) : null}

              {tasksReady && done.length ? (
                <details className="tasks-done">
                  <summary className="t-label">{`已认领 / 已关闭（${done.length}）`}</summary>
                  <div className="stack-4 tasks-list">
                    {done.map((task) => (
                      <TaskCard key={task.id} task={task} levels={model.levels} onClaim={claim} />
                    ))}
                  </div>
                </details>
              ) : null}

              {tasksFailure ? (
                <ErrorState
                  title={tasksReady ? '心愿清单更新暂未完成，正在显示此前列表' : '心愿清单加载失败'}
                  error={tasksFailure}
                  onRetry={() => void reloadTasks()}
                />
              ) : null}
            </div>
          ) : (
            <div className="stack-4">
              {claims.loading && !claimsReady ? (
                <div className="stack-4" role="status" aria-label="正在加载我的申领">
                  <SkeletonBlock className="tasks-skeleton" />
                  <SkeletonBlock className="tasks-skeleton" />
                </div>
              ) : null}

              {claimsReady && myClaims.length ? (
                <div className="stack-4 tasks-list">
                  {myClaims.map((item) => (
                    <ClaimCard key={item.id} claim={item} />
                  ))}
                </div>
              ) : null}

              {claimsReady && !myClaims.length && !claims.loading ? (
                <EmptyState
                  icon={InboxIcon}
                  title="还没有申领任务"
                  description="去「心愿清单」看看有哪些任务适合你。"
                  actions={
                    <Button variant="secondary" onClick={() => setTab('wishlist')}>
                      去看心愿清单
                    </Button>
                  }
                />
              ) : null}

              {claimsFailure ? (
                <ErrorState
                  title={claimsReady ? '申领记录更新暂未完成，正在显示此前列表' : '申领记录加载失败'}
                  error={claimsFailure}
                  onRetry={() => void reloadClaims()}
                />
              ) : null}
            </div>
          )}
        </div>
      )}

      <TasksFeedback feedback={feedback} onDismiss={dismiss} />
    </div>
  );
}