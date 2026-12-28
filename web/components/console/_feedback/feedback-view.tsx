'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { useFlash } from '@/components/console/flash';
import { SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_ROUTE,
  REOPENED,
  patchFeedback,
  readFeedback,
  type FeedbackItem,
  type FeedbackPayload,
  type FeedbackResolution,
} from './feedback-api';
import { FeedbackCard } from './feedback-card';
import { ResolutionDrawer } from './resolution-drawer';

const RefreshIcon = CONSOLE_ICONS.refresh;
const InboxIcon = CONSOLE_ICONS.inbox;

const ALL_CATEGORIES = '全部';
const ALL_STATES = '全部状态';

const CATEGORY_TABS = [ALL_CATEGORIES, ...FEEDBACK_CATEGORIES].map((value) => ({ value, label: value }));
const STATE_TABS = [ALL_STATES, '待解决', '已解决'].map((value) => ({ value, label: value }));

const NO_PATCHES: Record<string, FeedbackResolution> = {};
const EMPTY_ITEMS: FeedbackItem[] = [];

export function FeedbackView() {
  const { notify } = useFlash();
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [state, setState] = useState('待解决');
  const [resolving, setResolving] = useState<FeedbackItem | null>(null);
  const [reopening, setReopening] = useState<Record<string, true>>({});
  const [edit, setEdit] = useState<{ source: FeedbackPayload | undefined; patches: Record<string, FeedbackResolution> }>({
    source: undefined,
    patches: NO_PATCHES,
  });

  const load = useCallback(() => readFeedback(), []);
  const { data, error, refreshError, loading, loaded, reload } = useAsyncRegion<FeedbackPayload>({ load });

  const painted = useRef(false);
  useEffect(() => observePageResources(), []);
  useEffect(() => {
    if (painted.current || !loaded) return;
    painted.current = true;
    void timeBrowserPhase(
      FEEDBACK_ROUTE,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [loaded]);

  /**
   * A resolution write patches the row in place (feedback.js:135-144) instead of
   * re-reading the table. The patches belong to one payload generation: a
   * successful refresh replaces them with server truth, a failed one keeps them.
   */
  const patches = edit.source === data ? edit.patches : NO_PATCHES;
  const items = useMemo(
    () => (data?.items ?? EMPTY_ITEMS).map((item) => (patches[item.id] ? { ...item, ...patches[item.id] } : item)),
    [data, patches],
  );

  const applyResolution = useCallback(
    (id: string, resolution: FeedbackResolution) => {
      setEdit((previous) => ({
        source: data,
        patches: { ...(previous.source === data ? previous.patches : NO_PATCHES), [id]: resolution },
      }));
    },
    [data],
  );

  const shown = useMemo(
    () =>
      items.filter(
        (item) => (category === ALL_CATEGORIES || item.category === category) && (state === ALL_STATES || item.status === state),
      ),
    [items, category, state],
  );

  const resolvedCount = items.filter((item) => item.resolved).length;
  const truncated = data?.truncated === true;
  const summary = `待解决 ${items.length - resolvedCount} 条 · 已解决 ${resolvedCount} 条 · 当前显示 ${shown.length} 条${truncated ? ' · 列表已达到读取上限' : ''}`;

  const reopen = async (item: FeedbackItem) => {
    setReopening((previous) => ({ ...previous, [item.id]: true }));
    try {
      await patchFeedback(item.id, { resolved: false });
      applyResolution(item.id, REOPENED);
      notify({ tone: 'success', title: '已恢复为待解决' });
    } catch (failure) {
      const offline = (failure as { status?: number }).status === 0;
      notify({
        tone: 'error',
        title: offline ? '网络连接中断' : '未能恢复为待解决',
        message: (failure as Error).message || '请稍后重试，或联系平台管理员。',
      });
    } finally {
      setReopening((previous) => {
        const next = { ...previous };
        delete next[item.id];
        return next;
      });
    }
  };

  const toggle = (item: FeedbackItem, next: boolean) => {
    if (next) setResolving(item);
    else void reopen(item);
  };

  const saved = (id: string, resolution: FeedbackResolution, mailOk: boolean) => {
    applyResolution(id, resolution);
    setResolving(null);
    notify(mailOk ? { tone: 'success', title: '反馈已解决' } : { tone: 'warning', title: '反馈已解决，结果邮件未送达' });
  };

  return (
    <div className="feedback-module stack-6">
      <PageHead
        label="用户来信 · 分类处理"
        title="问题反馈"
        description="集中查看活动平台用户提交的活动、物资、内建、宣传及其他问题。"
      />

      <div className="stack-6" data-slot="region" aria-busy={loading || undefined}>
        {loading && !loaded ? (
          <>
            <SkeletonMetrics count={6} />
            <SkeletonRows count={4} />
          </>
        ) : null}

        {data ? (
          <>
            {data.ready ? null : (
              <Notice tone="warning" title="数据表尚未就绪">
                「问题反馈表」尚未配置。请先完成数据表迁移，用户才能提交反馈。
              </Notice>
            )}

            <div className="feedback-metrics">
              <MetricRow columns={6}>
                <SummaryMetric label="反馈总数" value={items.length} unit="条" />
                {FEEDBACK_CATEGORIES.map((name) => (
                  <SummaryMetric
                    key={name}
                    label={name}
                    value={items.filter((item) => item.category === name).length}
                    unit="条"
                    tone={name === '其他' ? '' : 'accent'}
                  />
                ))}
              </MetricRow>
            </div>

            <Panel
              className="feedback-inbox"
              title="用户反馈"
              description="默认显示待解决反馈；解决时必须填写方案并通知反馈人。"
              actions={
                <Button variant="secondary" icon={RefreshIcon} onClick={reload}>
                  刷新
                </Button>
              }
            >
              <div className="stack-4">
                <div className="feedback-inbox__toolbar">
                  <div className="feedback-filter-groups">
                    <Segmented items={CATEGORY_TABS} value={category} ariaLabel="按问题分类筛选" onChange={setCategory} />
                    <Segmented items={STATE_TABS} value={state} ariaLabel="按解决状态筛选" onChange={setState} />
                  </div>
                  <p className="t-caption" role="status" aria-live="polite" aria-atomic="true">
                    {summary}
                  </p>
                </div>

                {shown.length ? (
                  <div className="feedback-list">
                    {shown.map((item) => (
                      <FeedbackCard
                        key={item.id}
                        item={item}
                        checked={reopening[item.id] ? false : resolving?.id === item.id ? true : item.resolved}
                        busy={Boolean(reopening[item.id])}
                        onToggle={toggle}
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={InboxIcon}
                    title={items.length ? '当前筛选下没有反馈' : '还没有收到问题反馈'}
                    description="用户从活动平台页头提交反馈后，会按时间倒序显示在这里。"
                  />
                )}
              </div>
            </Panel>
          </>
        ) : null}

        {error ? <ErrorState title="问题反馈暂时无法加载" error={error} onRetry={() => void reload()} /> : null}
        {refreshError ? (
          <div data-slot="region-refresh-error">
            <ErrorState title="问题反馈暂时无法加载" error={refreshError} onRetry={() => void reload()} />
          </div>
        ) : null}
      </div>

      <ResolutionDrawer item={resolving} onOpenChange={(open) => !open && setResolving(null)} onSaved={saved} />
    </div>
  );
}
