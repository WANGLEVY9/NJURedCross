'use client';

/**
 * 内容看板 —— outreach.js:1060-1258。
 *
 * D8：不自己发请求，共用 dispatcher 提升上来的 overview region。
 * D7：「创建排期」的判据改成 `chain ? chain.schedulable : review?.decision === 'approve'`，
 *     与服务端 canSchedule 门禁一致（原生只看 review.decision，链在抽屉打开后变化会 409）。
 * §0.4：呈现方式与阶段筛选**不进 URL**，只是组件内 state。
 * §0.5：`?campaign=` 一次性深链，命中开 inspector，未命中 warning toast。
 *
 * `components/ui` 没有 timeline 原语（SPEC §6.5），这里自绘 `.outreach-timeline`，
 * 不跨域 import `_ops/ops-bits`（不在冻结的可复用清单里）。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Clock, Eye, Info, Megaphone, Send, Shield, User, X } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { SummaryMetric } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { isLegacySource } from '../api';
import { CopyableId, DefinitionList, RegionShell, StageBadge, stageOf } from '../bits';
import { BOARD_COLUMNS, type OutreachCampaign, type OutreachOverview } from '../model';
import type { OutreachRegionProps } from '../dispatcher';
import { ResultDrawer } from './result-drawer';
import { ReviewDrawer } from './review-drawer';
import { ScheduleDrawer } from './schedule-drawer';

/* ---- timeline（primitives.js:644-669）------------------------------------ */

interface TimelineItem {
  key: string;
  title: string;
  description?: string;
  at?: string | null;
  state?: 'done' | 'blocked' | 'active' | 'pending';
  badge?: ReactNode;
}

function OutreachTimeline({ items }: { items: TimelineItem[] }) {
  return (
    <div className="outreach-timeline">
      {items.map((item) => {
        const state = item.state ?? 'pending';
        const Node = state === 'done' ? Check : state === 'blocked' ? X : Clock;
        return (
          <div className="outreach-timeline__item" data-state={state} key={item.key}>
            <span className="outreach-timeline__node" aria-hidden>
              <Node className="size-2.5" />
            </span>
            <div className="outreach-timeline__body">
              <div className="row-2 row-wrap">
                <b className="t-secondary t-strong">{item.title}</b>
                {item.badge}
              </div>
              {item.description ? <p className="t-caption">{item.description}</p> : null}
              {item.at ? <p className="t-caption t-faint">{fullDateTime(item.at)}</p> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---- 呈现 / 阶段（:1193-1198，本地 state）-------------------------------- */

const PRESENTATIONS = [
  { value: 'list', label: '任务列表' },
  { value: 'board', label: '阶段看板' },
] as const;

const COLUMNS: DataTableColumn<OutreachCampaign>[] = [
  { key: 'title', label: '内容', strong: true, render: (item) => <span className="t-clamp-2">{item.title}</span> },
  { key: 'author', label: '投稿人' },
  // 原生表头就是「栏目」而值是内容类型：照抄表头保持 parity（SPEC §2.2），D1 只约束审核抽屉。
  { key: 'type', label: '栏目' },
  {
    key: 'status',
    label: '阶段',
    value: (item) => stageOf(item)?.label || item.status,
    render: (item) => <StageBadge item={item} />,
  },
  { key: 'submittedAt', label: '提交时间', render: (item) => <span>{fullDateTime(item.submittedAt)}</span> },
];

export function BoardRegion({ overview, refreshTodos, registerReload, campaignTarget, onCampaignHandled }: OutreachRegionProps) {
  const { openInspector, closeInspector } = useConsoleChrome();
  const { notify } = useFlash();
  const [presentation, setPresentation] = useState<'list' | 'board'>('list');
  const [stage, setStage] = useState('all');
  const [reviewItem, setReviewItem] = useState<OutreachCampaign | null>(null);
  const [scheduleItem, setScheduleItem] = useState<OutreachCampaign | null>(null);
  const [resultItem, setResultItem] = useState<OutreachCampaign | null>(null);
  const handled = useRef(false);

  const { reload, data } = overview;
  useEffect(() => {
    registerReload(reload);
    return () => registerReload(null);
  }, [registerReload, reload]);

  const showInspector = useCallback(
    (item: OutreachCampaign) => {
      // D7：链在手就以服务端 schedulable 为准，否则回落原生判据。
      const schedulable = item.chain ? item.chain.schedulable : item.review?.decision === 'approve';
      openInspector({
        eyebrow: item.type,
        title: item.title,
        subtitle: item.source,
        body: (
          <div className="stack-4">
            <div className="row-3 row-wrap">
              <StatusFor value={item.status} />
              <Badge tone="neutral" icon={Shield}>
                {item.authorization || '待核对'}
              </Badge>
            </div>
            <DefinitionList
              items={[
                ['内容标识', <CopyableId key="id" value={item.id} />],
                ['投稿人', item.author],
                ['提交时间', fullDateTime(item.submittedAt)],
                ['授权状态', item.authorization || '待核对'],
              ]}
            />
            <hr className="outreach-divider" />
            <div className="stack-2">
              <p className="t-label">摘要</p>
              <div className="content-preview t-secondary">{item.summary || '暂无摘要'}</div>
            </div>
            {item.review ? (
              <div className="stack-3">
                <p className="t-label">审核记录</p>
                <OutreachTimeline
                  items={[
                    {
                      key: 'review',
                      title: item.review.decision === 'approve' ? '审核通过' : '退回修改',
                      description: item.review.note || '（无意见）',
                      at: item.review.reviewedAt,
                      state: item.review.decision === 'approve' ? 'done' : 'blocked',
                      badge: (
                        <Badge tone="neutral" icon={User}>
                          {item.review.reviewer}
                        </Badge>
                      ),
                    },
                  ]}
                />
              </div>
            ) : (
              <Notice tone="info">这条内容还没有审核记录。审核结果保存在服务端本地记录中，与 SeaTable 原始内容隔离。</Notice>
            )}
            {item.publication ? (
              <div className="stack-3">
                <p className="t-label">发布任务</p>
                <DefinitionList
                  items={[
                    ['任务编号', item.publication.taskId],
                    ['渠道', item.publication.channel],
                    ['计划时间', fullDateTime(item.publication.plannedAt)],
                    ['状态', item.publication.status],
                    ['重试次数', String(item.publication.retryCount || 0)],
                    item.publication.publishedLink ? ['发布链接', item.publication.publishedLink] : null,
                    item.publication.failureReason ? ['失败原因', item.publication.failureReason] : null,
                  ]}
                />
              </div>
            ) : null}
          </div>
        ),
        footer: (
          <div className="stack-3">
            {isLegacySource(item) ? (
              <Notice tone="info" icon={Info}>
                此条目来自历史来源（策划案 / 纪念品大赛），未纳入 v3 多级审核，因此不提供审核入口。
              </Notice>
            ) : (
              <Button variant="primary" size="sm" block icon={Eye} onClick={() => setReviewItem(item)}>
                {item.review ? '重新审核' : '开始审核'}
              </Button>
            )}
            <div className="row-2">
              <Button variant="secondary" size="sm" icon={Clock} disabled={!schedulable} onClick={() => setScheduleItem(item)}>
                创建排期
              </Button>
              {item.publication ? (
                <Button variant="secondary" size="sm" icon={Send} onClick={() => setResultItem(item)}>
                  登记结果
                </Button>
              ) : null}
            </div>
          </div>
        ),
      });
    },
    [openInspector],
  );

  /* §0.5 一次性深链：命中开 inspector，未命中 warning。 */
  useEffect(() => {
    if (!campaignTarget || !data || handled.current) return;
    handled.current = true;
    const id = campaignTarget.trim();
    const target = id ? data.campaigns.find((item) => item.id === id) : undefined;
    if (target) {
      showInspector(target);
    } else {
      notify({ tone: 'warning', title: '当前看板未找到对应内容', message: '记录可能已变化，或你暂时没有查看权限。' });
    }
    onCampaignHandled();
  }, [campaignTarget, data, notify, onCampaignHandled, showInspector]);

  return (
    <>
      <RegionShell<OutreachOverview>
        region={overview}
        errorTitle="宣传内容无法加载"
        skeleton={
          <div className="stack-6">
            <SkeletonMetrics count={4} />
            <SkeletonRows count={6} />
          </div>
        }
      >
        {(payload) => {
          const rows = payload.campaigns.filter((item) => stage === 'all' || stageOf(item)?.key === stage);
          const stageItems = [
            { value: 'all', label: `全部 ${payload.campaigns.length}` },
            ...BOARD_COLUMNS.map((column) => ({
              value: column.key,
              label: `${column.label} ${payload.campaigns.filter(column.match).length}`,
            })),
          ];
          return (
            <div className="stack-6">
              <MetricRow columns={4}>
                <SummaryMetric label="内容资产" value={payload.stats.contentCount} unit="条" />
                <SummaryMetric label="待审核" value={payload.stats.reviewPending} unit="条" tone={payload.stats.reviewPending ? 'warning' : ''} />
                <SummaryMetric label="已通过" value={payload.stats.reviewApproved} unit="条" />
                <SummaryMetric
                  label="待人工发布"
                  value={payload.stats.publicationPending}
                  unit="条"
                  tone={payload.stats.publicationPending ? 'warning' : ''}
                />
              </MetricRow>

              <Notice tone="neutral" icon={Info}>
                {`来源：${payload.sources.join('、')}。审核与排期记录保存在服务端本地，等正式宣传表结构确认后再迁移。`}
              </Notice>

              <ol className="desk-pipeline" aria-label="宣传流水线各阶段计数">
                {BOARD_COLUMNS.map((column) => (
                  <li key={column.key}>
                    <b>{column.label}</b>
                    <span>{`${payload.campaigns.filter(column.match).length} 条`}</span>
                  </li>
                ))}
              </ol>

              {payload.campaigns.length ? (
                <div className="desk-split">
                  <div className="desk-main">
                    <div className="operations-content">
                      <div className="operations-toolbar">
                        <Segmented
                          items={[...PRESENTATIONS]}
                          value={presentation}
                          role="radiogroup"
                          ariaLabel="内容呈现"
                          onChange={(value) => setPresentation(value === 'board' ? 'board' : 'list')}
                        />
                        <Segmented items={stageItems} value={stage} role="radiogroup" ariaLabel="内容阶段" onChange={setStage} />
                      </div>
                      {presentation === 'list' ? (
                        <DataTable<OutreachCampaign>
                          columns={COLUMNS}
                          rows={rows}
                          getKey={(item) => item.id}
                          searchPlaceholder="搜索标题、投稿人或栏目"
                          searchKeys={['title', 'author', 'type']}
                          onRowClick={showInspector}
                          buildRowAction={(item) => (
                            <Button variant="secondary" size="sm" onClick={() => showInspector(item)}>
                              查看内容
                            </Button>
                          )}
                        />
                      ) : rows.length ? (
                        <div className="board board--adaptive desk-board">
                          {BOARD_COLUMNS.map((column) => {
                            const items = rows.filter(column.match);
                            // 空列不渲染：上面的计数条已保留全部阶段（:1216）。
                            if (!items.length) return null;
                            return (
                              <section className="board__col" key={column.key}>
                                <header className="board__head">
                                  <h2 className="t-label">{column.label}</h2>
                                  <Badge tone={column.tone} count>
                                    {String(items.length)}
                                  </Badge>
                                </header>
                                <div className="board__items">
                                  {items.map((item) => (
                                    <button type="button" className="board__card" key={item.id} onClick={() => showInspector(item)}>
                                      <b>{item.title}</b>
                                      <span className="t-caption">{`${item.author} · ${item.type}`}</span>
                                      <span className="t-caption t-clamp-2">{item.summary || '暂无摘要'}</span>
                                    </button>
                                  ))}
                                </div>
                              </section>
                            );
                          })}
                        </div>
                      ) : (
                        <EmptyState icon={Check} title="这一阶段没有内容" description="选择其他阶段继续查看。" />
                      )}
                    </div>
                  </div>
                  <aside className="desk-side" aria-label="审核规则">
                    <section>
                      <h2>审核链</h2>
                      <p>文字 2 级、文创 3 级。退回修改同一级最多一次；末级通过后仍需人工确认渠道发布。</p>
                    </section>
                    <section>
                      <h2>阶段口径</h2>
                      <p>看板按真实审核链状态归类，列表与阶段计数保持一致；外部渠道发布由人工登记结果。</p>
                    </section>
                  </aside>
                </div>
              ) : (
                <EmptyState
                  icon={Megaphone}
                  title="还没有可审核的内容资产"
                  description="策划案与文创征集会自动汇总到这里。公众端的新投稿会出现在「公众投稿」标签下。"
                />
              )}
            </div>
          );
        }}
      </RegionShell>

      {reviewItem ? (
        <ReviewDrawer
          config={{
            eyebrow: `${reviewItem.type} · ${reviewItem.source}`,
            title: reviewItem.title,
            meta: (
              <DefinitionList
                items={[
                  ['投稿人', reviewItem.author],
                  ['提交时间', fullDateTime(reviewItem.submittedAt)],
                  ['授权状态', reviewItem.authorization || '待核对'],
                ]}
              />
            ),
            content: reviewItem.summary,
            // 栏目由审核链接管：item.type 只是内容类型，传进去会被当成栏目查对接人（D1）。
            flow: { contentId: reviewItem.id, kind: reviewItem.kind },
            onSubmitted: async () => {
              closeInspector();
              await reload();
              await refreshTodos();
            },
          }}
          onClosed={() => setReviewItem(null)}
        />
      ) : null}

      {scheduleItem ? (
        <ScheduleDrawer
          item={scheduleItem}
          onClosed={() => setScheduleItem(null)}
          onDone={async () => {
            closeInspector();
            await reload();
          }}
        />
      ) : null}

      {resultItem?.publication ? (
        <ResultDrawer
          item={resultItem}
          publication={resultItem.publication}
          onClosed={() => setResultItem(null)}
          onDone={async () => {
            closeInspector();
            await reload();
          }}
        />
      ) : null}
    </>
  );
}