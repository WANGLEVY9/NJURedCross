'use client';

/**
 * 运营总览 — port of `public/app/console/pages/overview.js`.
 *
 * Answers the same two questions in the same order: what needs me now (board
 * aggregation, not a flat list of dozens of items), then whether the operation
 * is healthy (real workflow data). Region order, labels, hints, empty states and
 * the sticky desk briefing are the native page's; only the rendering primitives
 * change.
 */
import { useSearchParams } from 'next/navigation';
import { SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { hasPermission } from '@/lib/console-access';
import { useCssVars } from '@/lib/use-css-vars';
import { taskRoute } from '@njuredcross/shared/task-route';
import { useConsoleChrome } from '../chrome';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import type { TodoGroup, TodoPayload } from '../todos';
import {
  readActivityOverview,
  readMaterialsOverview,
  readOverviewTodos,
  readRecentAudit,
  type ActivityOverviewPayload,
  type AuditRecentPayload,
  type MaterialsOverviewPayload,
} from './ops-api';
import {
  OpsForbiddenNotice,
  OpsLinkButton,
  OpsRegion,
  OpsResultBadge,
  OpsTimeline,
  boardCount,
  boardGroups,
  useOpsGo,
  useOpsPaint,
} from './ops-bits';
import { actionLabel, targetLabel } from './audit-labels';

const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;
const BellIcon = CONSOLE_ICONS.bell ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const ActivityIcon = CONSOLE_ICONS.activity ?? FALLBACK_ICON;

/** One aggregated board row: the whole row is the affordance (overview.js:80-98). */
function BoardTask({ group, onGo }: { group: TodoGroup; onGo: (href: string) => void }) {
  const top = group.top ?? {};
  const href = taskRoute({ view: group.view, target: top.target });
  return (
    <button
      type="button"
      className="ops-task"
      data-board={group.key}
      aria-label={`${group.label} ${group.count} 项待处理，前往处理`}
      onClick={() => {
        if (href) onGo(href);
      }}
    >
      <span aria-hidden className="ops-task__rail" />
      <span className="ops-task__body">
        <span className="ops-task__head">
          <strong className="t-secondary t-strong">{group.label}</strong>
          <span className="t-caption t-muted">{group.types.join(' · ')}</span>
          {group.high ? <Badge tone="error">{group.high} 项紧急</Badge> : null}
        </span>
        <span className="t-caption t-muted t-clamp-1">{`最紧急：${top.title || ''}${top.detail ? ` · ${top.detail}` : ''}`}</span>
      </span>
      <span className="ops-task__count">
        <strong>{group.count}</strong>
        <span className="t-caption t-muted">项</span>
      </span>
      <span className="ops-task__go t-caption t-muted">前往处理</span>
      <ArrowRightIcon aria-hidden className="ops-task__icon size-4" />
    </button>
  );
}

/**
 * Distribution bar. The native page writes `style="width:N%"`; CSP forbids inline
 * style attributes here, so the ratio travels through CSSOM (`useCssVars`).
 */
function BoardBar({ group, max }: { group: TodoGroup; max: number }) {
  const percent = Math.round((group.count / max) * 100);
  const fill = useCssVars<HTMLSpanElement>({ '--ops-bar-fill': `${percent}%` });
  return (
    <div className="ops-bar" role="group" aria-label={`${group.label} ${group.count} 项，占最多板块 ${percent}%`}>
      <span className="ops-bar__label t-caption">{group.label}</span>
      <span
        className="ops-bar__track"
        role="meter"
        aria-label={`${group.label}待办占比`}
        aria-valuenow={group.count}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuetext={`${group.count} 项，占最多板块 ${percent}%`}
      >
        <span className="ops-bar__fill" ref={fill} />
      </span>
      <span className="ops-bar__value t-caption">{group.count}</span>
    </div>
  );
}

function Board({ payload }: { payload: TodoPayload }) {
  const go = useOpsGo();
  const groups = boardGroups(payload);
  if (!groups.length) {
    return (
      <EmptyState
        icon={CheckIcon}
        title="没有待处理的任务"
        description="活动审批、名单确认、时长核对、物资与内容审核都已处理完毕。"
      />
    );
  }
  const max = Math.max(...groups.map((group) => group.count), 1);
  return (
    <>
      <div className="ops-board">
        <div className="ops-board__main">
          {groups.map((group) => (
            <BoardTask group={group} key={group.key} onGo={go} />
          ))}
        </div>
        <div className="ops-board__side">
          <h3 className="ops-board__title t-label">{`待办分布 · ${groups.length} 个板块`}</h3>
          {groups.map((group) => (
            <BoardBar group={group} max={max} key={group.key} />
          ))}
        </div>
      </div>
    </>
  );
}

function ActivityHealth({ payload }: { payload: ActivityOverviewPayload }) {
  const result = payload.result || payload;
  const chips: Array<[string, number, string]> = [
    ['报名中', result.open ?? 0, 'accent'],
    ['进行中', result.running ?? 0, 'info'],
    ['待审批', result.pendingApproval ?? 0, 'warning'],
  ];
  const details: Array<[string, number | undefined, string]> = [
    ['报名总数', result.registrations, '人次'],
    ['近 14 天报名', result.recentRegistrations, '人次'],
    ['已确认', result.confirmed, '人次'],
    ['已签到', result.checkins, '人次'],
    ['待确认名单', result.pendingRoster, '人'],
    ['待核时长', result.pendingHours, '条'],
  ];
  return (
    <div className="ops-health2">
      <div className="ops-health2__lead">
        <p className="ops-health2__figure">
          <strong className="font-data tabular-nums">{result.events ?? 0}</strong>
          <span className="t-secondary t-muted">个活动</span>
        </p>
        <ul className="ops-health2__chips">
          {chips.map(([label, value, tone]) => (
            <li key={label} data-tone={tone}>
              <span>{label}</span>
              <b className="font-data tabular-nums">{value}</b>
            </li>
          ))}
        </ul>
      </div>
      <dl className="ops-health2__facts">
        {details.map(([label, value, unit]) => (
          <div key={label}>
            <dt className="t-caption t-muted">{label}</dt>
            <dd>
              <b className="font-data tabular-nums">{value ?? 0}</b>
              <span className="t-caption t-muted">{unit}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function MaterialsHealth({ payload }: { payload: MaterialsOverviewPayload }) {
  const stats = payload.stats ?? {};
  const overdue = (payload.overdue ?? []).slice(0, 3);
  const lowStock = (payload.lowStock ?? []).slice(0, 3);
  const tiles: Array<[string, number, string, string]> = [
    ['库存品类', stats.categoryCount ?? 0, '种', ''],
    ['当前可用', stats.totalCurrentQuantity ?? 0, '件', ''],
    ['逾期未还', stats.overdueCount ?? 0, '单', stats.overdueCount ? 'error' : ''],
    ['低库存', stats.lowStockCount ?? 0, '项', stats.lowStockCount ? 'warning' : ''],
  ];
  return (
    <div className="ops-stock2">
      <div className="ops-stock2__tiles">
        {tiles.map(([label, value, unit, tone]) => (
          <div key={label} className="ops-stock2__tile" data-tone={tone}>
            <span className="ops-stock2__dot" aria-hidden />
            <p className="t-caption t-muted">{label}</p>
            <p className="ops-stock2__value">
              <b className="font-data tabular-nums">{value}</b>
              <span className="t-caption t-muted">{unit}</span>
            </p>
          </div>
        ))}
      </div>
      <div className="ops-stock2__lists">
        <div>
          <h3 className="t-label">逾期未还</h3>
          {overdue.length ? (
            <ul className="ops-stock2__list">
              {overdue.map((item, index) => (
                <li key={`${item.purpose ?? '未填写用途'}-${index}`}>
                  <span className="t-clamp-1">{item.purpose || '未填写用途'}</span>
                  <b className="font-data tabular-nums">{`${item.overdueDays ?? 0} 天`}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t-caption t-muted">暂无逾期。</p>
          )}
        </div>
        <div>
          <h3 className="t-label">低库存</h3>
          {lowStock.length ? (
            <ul className="ops-stock2__list">
              {lowStock.map((item, index) => (
                <li key={`${item.name || item.code || '未命名'}-${index}`}>
                  <span className="t-clamp-1">{item.name || item.code || '未命名'}</span>
                  <b className="font-data tabular-nums">{`${item.currentQuantity ?? 0} / ${item.initialQuantity ?? 0}`}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t-caption t-muted">库存充足。</p>
          )}
        </div>
      </div>
    </div>
  );
}

function RecentAudit({ payload }: { payload: AuditRecentPayload }) {
  const entries = payload.entries ?? [];
  if (!entries.length) {
    return (
      <Notice tone="neutral" icon={ActivityIcon}>
        还没有操作记录。登录、审批和内容审核后可在这里查看。
      </Notice>
    );
  }
  return (
    <OpsTimeline
      items={entries.map((entry, index) => ({
        key: entry.id || `${entry.at ?? ''}-${index}`,
        title: actionLabel(entry.action, entry.board),
        description: `${entry.actorName || entry.actor || '匿名'} · ${targetLabel(entry.action, entry.target, entry.board)}`,
        at: entry.at,
        state: entry.result === 'success' ? 'done' : 'blocked',
        badge: entry.result === 'success' ? null : <OpsResultBadge result={entry.result} />,
      }))}
    />
  );
}

export function OverviewView() {
  useOpsPaint();
  const search = useSearchParams();
  const forbidden = search.get('forbidden');
  const { openNotifications } = useConsoleChrome();
  const canEvents = hasPermission('events');
  const canMaterials = hasPermission('materials');
  const canSettings = hasPermission('settings');

  const todos = useAsyncRegion<TodoPayload>({ load: ({ fresh }) => readOverviewTodos({ fresh }) });
  const activity = useAsyncRegion<ActivityOverviewPayload>({ load: () => readActivityOverview(), lazy: !canEvents });
  const materials = useAsyncRegion<MaterialsOverviewPayload>({ load: () => readMaterialsOverview(), lazy: !canMaterials });
  const audit = useAsyncRegion<AuditRecentPayload>({ load: () => readRecentAudit(8), lazy: !canSettings });

  /** Native `refreshAll` re-reads every region the account is allowed to see. */
  const refreshAll = () =>
    Promise.all([
      todos.reload(),
      ...(canEvents ? [activity.reload()] : []),
      ...(canMaterials ? [materials.reload()] : []),
      ...(canSettings ? [audit.reload()] : []),
    ]);

  return (
    <div className="ops-module ops-overview">
      <PageHeadBlock onRefresh={refreshAll} onNotifications={openNotifications} />
      {forbidden ? <OpsForbiddenNotice scope={forbidden} /> : null}
      <div className="ops-desk">
        <div className="ops-desk__main">
          <OpsRegion region={todos} errorTitle="待办无法加载" skeleton={<SkeletonMetrics count={4} />}>
            {(payload) => {
              const groups = boardGroups(payload);
              const activityCount = boardCount(groups, ['events']);
              const materialsCount = boardCount(groups, ['materials']);
              const contentCount = boardCount(groups, ['outreach', 'community']);
              const total = payload.stats.total ?? 0;
              return (
                <MetricRow columns={4}>
                  <SummaryMetric
                    label="待办总数"
                    value={total}
                    unit="项"
                    tone={total ? 'warning' : ''}
                    hint="按板块聚合在下方"
                  />
                  <SummaryMetric label="活动待处理" value={activityCount} unit="项" tone={activityCount ? 'warning' : ''} hint="审批、草稿与时长核对" />
                  <SummaryMetric label="物资待处理" value={materialsCount} unit="项" tone={materialsCount ? 'error' : ''} hint="逾期、审批与库存预警" />
                  <SummaryMetric label="内容待处理" value={contentCount} unit="项" hint="投稿、任务与内建审核" />
                </MetricRow>
              );
            }}
          </OpsRegion>

          <Panel title="待处理事项" description="按板块聚合，先看紧急事项。">
            <OpsRegion region={todos} errorTitle="待办队列无法加载" skeleton={<SkeletonRows count={5} />}>
              {(payload) => <Board payload={payload} />}
            </OpsRegion>
          </Panel>

          <div className="ops-dashboard">
            {canEvents ? (
              <Panel
                title="活动健康"
                actions={<OpsLinkButton href="/console/events" iconAfter={ArrowRightIcon}>活动管理</OpsLinkButton>}
              >
                <OpsRegion region={activity} errorTitle="活动数据无法加载" skeleton={<SkeletonRows count={6} />}>
                  {(payload) => <ActivityHealth payload={payload} />}
                </OpsRegion>
              </Panel>
            ) : null}
            {canMaterials ? (
              <Panel
                title="库存与在办"
                actions={<OpsLinkButton href="/console/materials" iconAfter={ArrowRightIcon}>物资管理</OpsLinkButton>}
              >
                <OpsRegion region={materials} errorTitle="物资数据无法加载" skeleton={<SkeletonRows count={5} />}>
                  {(payload) => <MaterialsHealth payload={payload} />}
                </OpsRegion>
              </Panel>
            ) : null}
          </div>
        </div>

        <aside className="ops-desk__side" aria-label="工作台简报">
          <section>
            <h2 className="t-h3 text-ink">今日值班</h2>
            <p className="t-secondary t-muted">
              总览先看待办，再看活动与库存。所有数字来自当前账号可读取的业务数据，刷新后会同步更新。
            </p>
          </section>
          {canSettings ? (
            <section>
              <h2 className="t-h3 text-ink">最近操作</h2>
              <OpsRegion region={audit} errorTitle="操作记录无法加载" skeleton={<SkeletonRows count={5} />}>
                {(payload) => <RecentAudit payload={payload} />}
              </OpsRegion>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

/** Kept separate so the head's actions never re-create the region closures. */
function PageHeadBlock({ onRefresh, onNotifications }: { onRefresh: () => Promise<unknown>; onNotifications: () => void }) {
  return (
    <PageHead
      title="运营总览"
      description="先看现在要处理什么，再看业务是否健康。"
      actions={
        <>
          <Button variant="secondary" icon={RefreshIcon} onClick={onRefresh}>
            刷新
          </Button>
          <Button variant="secondary" icon={BellIcon} onClick={onNotifications}>
            通知中心
          </Button>
        </>
      }
    />
  );
}