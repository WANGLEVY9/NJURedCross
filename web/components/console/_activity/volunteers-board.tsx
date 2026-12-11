'use client';

/**
 * /console/volunteers — port of public/app/console/pages/volunteers.js.
 *
 * The second SeaTable base is READ-ONLY, so this page exists to locate gaps in
 * the 登记审批 → 活动报名 → 活动签到 → 时长录入 → 个人档案 chain, not to write
 * across bases. There is no create/edit form, no `window.prompt`/`window.confirm`
 * and no unsaved-edit risk anywhere on this surface, so no draft guard applies;
 * the only overlay is the read-only 录入前核对 Drawer.
 *
 * Deliberate improvements over native:
 *  - the grid is the frozen keyed `DataTable`, so a refresh never rebuilds rows
 *    (focus, selection and scroll survive);
 *  - a failed refresh keeps the board and appends an `ErrorState` with retry;
 *  - a failed hours preview is an `ErrorState` inside the drawer, not a toast.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ConsoleLink } from '@/components/console/console-link';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { ReloadAction, SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { Queue, QueueRow } from '@/components/ui/queue';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { date, dateTime, int, percent } from '@njuredcross/shared/format';
import { ActivityRegion, DefinitionList } from './activity-bits';
import { DonutChart, RankedBars } from './charts';
import { HoursPreviewDrawer } from './hours-preview';
import { tableStateOptions } from '@/lib/table-state';
import {
  VOLUNTEERS_ROUTE,
  isVolunteerUnconfigured,
  readVolunteerOverview,
  type VolunteerEventGroup,
  type VolunteerHoursRow,
  type VolunteerOverviewResult,
} from './activity-api';

const CheckIcon = CONSOLE_ICONS.check;
const InboxIcon = CONSOLE_ICONS.inbox;
const LinkIcon = CONSOLE_ICONS.link;
const QrIcon = CONSOLE_ICONS.qr;
const InfoIcon = CONSOLE_ICONS.info;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight;
const ChevronRightIcon = CONSOLE_ICONS.chevronRight;

type StageKey = 'approvals' | 'registrations' | 'checkins' | 'hoursQueue' | 'memberProfiles';

const CHAIN: { key: StageKey; label: string; iconName: string; description: string }[] = [
  { key: 'approvals', label: '登记审批', iconName: 'shield', description: '活动立项与场地审批' },
  { key: 'registrations', label: '活动报名', iconName: 'users', description: '志愿者报名与岗位分配' },
  { key: 'checkins', label: '活动签到', iconName: 'qr', description: '现场签到与人工核对' },
  { key: 'hoursQueue', label: '时长待核对', iconName: 'clock', description: '服务时长录入前的人工复核' },
  { key: 'memberProfiles', label: '志愿者档案', iconName: 'file', description: '个人主页累计时长' },
];

const HOURS_SORT_KEYS = ['activity', 'name', 'date', 'slot', 'position', 'hours', 'entryStatus'] as const;

/** Page-local gap detection (volunteers.js:29-36) — no shared equivalent exists. */
function eventGaps(event: VolunteerEventGroup): string[] {
  const gaps: string[] = [];
  if (event.registrations > 0 && event.checkedIn === 0) gaps.push('有报名但没有任何签到');
  if (event.confirmed > event.checkedIn && event.checkedIn > 0) gaps.push(`${event.confirmed - event.checkedIn} 人已确认未签到`);
  if (event.checkedIn > event.registrations) gaps.push('签到人数多于报名人数，需核对名单');
  if (event.issues) gaps.push(`${event.issues} 条报名/时长记录需核验`);
  return gaps;
}

export function VolunteersBoard() {
  const { notify } = useFlash();
  const searchParams = useSearchParams();
  // Captured once: the deep link is one-shot and grid browsing clears it.
  const [hoursTarget] = useState(() => searchParams.get('hours'));
  const handled = useRef(false);
  const painted = useRef(false);
  const [previewRow, setPreviewRow] = useState<VolunteerHoursRow | null>(null);
  const [tableState] = useState(() =>
    tableStateOptions({ prefix: 'hoursQueue', sortKeys: HOURS_SORT_KEYS, clearTargets: ['hours'] }),
  );

  const load = useCallback(() => readVolunteerOverview(), []);
  const { data, error, refreshError, loading, loaded, reload } = useAsyncRegion<VolunteerOverviewResult>({ load });

  useEffect(() => observePageResources(), []);

  useEffect(() => {
    if (painted.current || !loaded) return;
    painted.current = true;
    void timeBrowserPhase(
      VOLUNTEERS_ROUTE,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [loaded]);

  const payload = data && !isVolunteerUnconfigured(data) ? data : null;

  useEffect(() => {
    if (handled.current || !hoursTarget || !payload) return;
    handled.current = true;
    const id = hoursTarget.trim();
    const target = id ? payload.hoursQueue.find((row) => row.id === id) : undefined;
    if (!target) {
      notify({
        tone: 'warning',
        title: '当前队列未找到对应记录',
        message: '记录可能已处理、不在当前展示范围内，或你暂时没有查看权限。',
      });
      return;
    }
    setPreviewRow(target);
  }, [hoursTarget, payload, notify]);

  const gapEvents = useMemo(
    () => (payload ? payload.events.map((event) => ({ ...event, gaps: eventGaps(event) })).filter((event) => event.gaps.length) : []),
    [payload],
  );

  const columns = useMemo<DataTableColumn<VolunteerHoursRow>[]>(
    () => [
      { key: 'activity', label: '活动', strong: true },
      { key: 'name', label: '参与者' },
      { key: 'date', label: '报名日期' },
      { key: 'slot', label: '时段' },
      { key: 'position', label: '岗位' },
      { key: 'hours', label: '时长', align: 'right', mono: true },
      { key: 'entryStatus', label: '源表录入状态' },
      {
        key: 'status',
        label: '状态',
        sortable: false,
        render: (row) => (
          <Badge tone={row.status === '需核验' ? 'warning' : 'info'} icon={InfoIcon}>
            {row.status}
          </Badge>
        ),
      },
      {
        key: 'preview',
        label: '核对',
        sortable: false,
        render: (row) => (
          <Button variant="ghost" size="sm" onClick={() => setPreviewRow(row)}>
            录入预览
          </Button>
        ),
      },
    ],
    [],
  );

  return (
    <div className="activity-volunteers stack-6">
      <PageHead
        title="服务记录核对"
        description="把「登记审批 → 活动报名 → 活动签到 → 时长录入 → 个人档案」这条链路的完成情况放在一个页面里，并定位其中的缺口。"
        actions={<ReloadAction reload={reload} label="刷新数据" />}
      />
      <nav className="console-project-tabs" aria-label="活动管理视图">
        <ConsoleLink href="/console/events" className={buttonVariants({ variant: 'secondary' })}>
          活动流程
        </ConsoleLink>
        <ConsoleLink href="/console/volunteers" className={buttonVariants({ variant: 'primary' })} aria-current="page">
          服务记录核对
        </ConsoleLink>
      </nav>

      {loading && !loaded ? (
        <div className="stack-6">
          <SkeletonMetrics count={5} />
          <SkeletonRows count={6} />
        </div>
      ) : null}

      {error ? <ErrorState title="志愿服务数据无法加载" error={error} onRetry={() => void reload()} /> : null}

      {data && isVolunteerUnconfigured(data) ? (
        <EmptyState
          icon={LinkIcon}
          title="尚未配置志愿服务数据源"
          description="志愿服务暂时无法连接，请稍后重试或联系负责人。"
          actions={
            <ConsoleLink href="/console/settings" className={buttonVariants({ variant: 'primary' })}>
              查看系统设置
              <ArrowRightIcon aria-hidden className="size-4" />
            </ConsoleLink>
          }
        />
      ) : null}

      {payload ? (
        <>
          <MetricRow columns={5}>
            {CHAIN.map((stage) => (
              <SummaryMetric
                key={stage.key}
                label={stage.label}
                value={payload.stats[stage.key] || 0}
                unit={stage.key === 'memberProfiles' ? '人' : '条'}
                tone={stage.key === 'hoursQueue' && payload.stats.hoursQueue ? 'warning' : ''}
                hint={<span className="t-caption">{stage.description}</span>}
              />
            ))}
          </MetricRow>

          <div className="chain">
            {CHAIN.map((stage, index) => {
              const Glyph = CONSOLE_ICONS[stage.iconName];
              return (
                <div
                  className="chain__node"
                  key={stage.key}
                  data-gap={stage.key === 'hoursQueue' && payload.stats.hoursQueue ? 'true' : undefined}
                >
                  <div className="row-2">
                    <Glyph aria-hidden className="ico ico--sm" />
                    <span className="t-label">{stage.label}</span>
                  </div>
                  <b className="t-h2 t-data">{int(payload.stats[stage.key] || 0)}</b>
                  <p className="t-caption">{stage.description}</p>
                  {index < CHAIN.length - 1 ? (
                    <span className="chain__arrow">
                      <ChevronRightIcon aria-hidden className="ico ico--sm" />
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>

          {payload.workflow?.complete === false ? <Notice tone="warning">部分记录暂未加载，请稍后刷新。</Notice> : null}

          <div className="wscols">
            <div className="stack-8">
              <ActivityRegion
                label="链路缺口"
                title={gapEvents.length ? `${gapEvents.length} 个活动存在缺口` : '链路没有发现缺口'}
                description="报名、签到与时长之间的不一致会在这里被定位，需要人工核对。"
                actions={<ReloadAction reload={reload} />}
              >
                {gapEvents.length ? (
                  <Queue>
                    {gapEvents.map((event) => (
                      <QueueRow
                        key={`${event.name}:${event.date}:${event.category}`}
                        type="链路缺口"
                        title={event.name}
                        detail={event.gaps.join('；')}
                        priority={event.checkedIn === 0 ? 'high' : 'medium'}
                        meta={
                          <>
                            <Badge tone="info">{`报名 ${event.registrations}`}</Badge>
                            <Badge tone="neutral">{`确认 ${event.confirmed}`}</Badge>
                            <Badge tone={event.checkedIn ? 'success' : 'error'}>{`签到 ${event.checkedIn}`}</Badge>
                          </>
                        }
                      />
                    ))}
                  </Queue>
                ) : (
                  <EmptyState
                    icon={CheckIcon}
                    title="报名与签到数据一致"
                    description="当前没有发现「有报名无签到」或「签到多于报名」的活动。"
                  />
                )}
              </ActivityRegion>

              <ActivityRegion
                label="待核对时长"
                title={payload.hoursQueue.length ? `${payload.hoursQueue.length} 条服务时长待复核` : '没有待核对的服务时长'}
                description={`依据「活动报名总表」的志愿时长、录入状态和签到关联。共 ${payload.stats.hoursQueue} 条待处理，当前展示最近 ${payload.hoursQueue.length} 条；准备状态由平台校验生成，并非审批结论。`}
              >
                {payload.hoursQueue.length ? (
                  <DataTable<VolunteerHoursRow>
                    columns={columns}
                    rows={payload.hoursQueue}
                    getKey={(row) => row.id}
                    searchPlaceholder="搜索活动或参与者"
                    countLabel={(count) => `${count} 条待核对`}
                    initialQuery={tableState.initialQuery}
                    initialSort={tableState.initialSort}
                    onStateChange={tableState.onStateChange}
                  />
                ) : (
                  <EmptyState
                    icon={CheckIcon}
                    title="当前没有待处理时长"
                    description="这不代表学校系统已完成入账；具体以源表录入记录和对账结果为准。"
                  />
                )}
              </ActivityRegion>
            </div>

            <div className="stack-8">
              <ActivityRegion label="构成" title="链路完成度" dense>
                <DonutChart
                  segments={[
                    { label: '签到关联已核验', value: payload.workflow?.verifiedCheckins || 0, color: 'var(--success)' },
                    {
                      label: '未完成签到关联核验',
                      value: Math.max(0, payload.stats.registrations - (payload.workflow?.verifiedCheckins || 0)),
                      color: 'var(--warning)',
                    },
                  ]}
                  centerValue={percent(payload.workflow?.verifiedCheckins || 0, payload.stats.registrations, '—')}
                  centerLabel="签到率"
                />
              </ActivityRegion>

              <ActivityRegion label="活动排名" title="报名人数前列的活动" dense>
                <RankedBars
                  data={payload.events.slice(0, 8).map((event) => ({
                    label: event.name,
                    value: event.registrations,
                    extra: `签到 ${event.checkedIn}`,
                    color: event.checkedIn ? 'var(--accent)' : 'var(--warning)',
                  }))}
                  formatValue={(value) => `${int(value)} 人`}
                  emptyLabel="暂无活动报名数据"
                />
              </ActivityRegion>

              <ActivityRegion label="审批队列" title="最近的登记审批" dense>
                {payload.approvalQueue.length ? (
                  <div className="stack-3">
                    {payload.approvalQueue.map((item, index) => (
                      <div className="stack-2 activity-approval-row" key={`${item.activity}:${item.date}:${index}`}>
                        <div className="row-2 row-wrap">
                          <Badge tone="neutral">{item.type}</Badge>
                          <StatusFor value={item.status} />
                        </div>
                        <p className="t-secondary t-strong t-clamp-1">{item.activity}</p>
                        <p className="t-caption">{`${item.owner} · ${date(item.date)}`}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={InboxIcon} title="没有审批记录" description="登记审批表暂时没有可展示的记录。" />
                )}
              </ActivityRegion>

              <ActivityRegion label="签到" title="最近签到记录" dense>
                {payload.recentCheckins.length ? (
                  <div className="stack-3">
                    {payload.recentCheckins.map((item, index) => (
                      <div className="row-3" key={`${item.activity}:${item.name}:${index}`}>
                        <CheckIcon aria-hidden className="ico ico--sm" />
                        <div className="stack-1 flex-1">
                          <span className="t-secondary t-clamp-1">{item.activity}</span>
                          <span className="t-caption">{`${item.name} · ${dateTime(item.time)}`}</span>
                        </div>
                        {item.verified ? <Badge tone="success">已核对</Badge> : <Badge tone="warning">待核对</Badge>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={QrIcon} title="还没有签到记录" description="活动开始并完成现场签到后会出现在这里。" />
                )}
              </ActivityRegion>

              <ActivityRegion label="数据源" title="连接信息" dense>
                <DefinitionList
                  items={[
                    ['已接入表', payload.source.tables.join('、')],
                    ['志愿者档案', `${int(payload.stats.memberProfiles)} 人`],
                  ]}
                />
              </ActivityRegion>
            </div>
          </div>
        </>
      ) : null}

      {refreshError ? (
        <ErrorState title="更新失败，已保留上次结果" error={refreshError} onRetry={() => void reload()} />
      ) : null}

      <HoursPreviewDrawer row={previewRow} onClose={() => setPreviewRow(null)} />
    </div>
  );
}