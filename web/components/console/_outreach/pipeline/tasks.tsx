'use client';

/**
 * 发布排期 —— outreach.js:1413-1450。
 *
 * D8：这是 overview 的**派生视图**，不再单独请求 `/api/outreach/overview`
 * （原生 board 与 tasks 各拉一次全表）。region 由 dispatcher 持有，这里只 filter。
 * D14：空态的「前往内容看板」必须走 `setTab('board')` 写 URL，
 *      原生直接改本地变量 + renderTab()，地址栏会漂移。
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, Send } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { RegionShell } from '../bits';
import { CHANNELS, type OutreachCampaign, type OutreachOverview } from '../model';
import type { OutreachRegionProps } from '../dispatcher';
import { ResultDrawer } from './result-drawer';

export function TasksRegion({ overview, setTab, registerReload }: OutreachRegionProps) {
  const [resultItem, setResultItem] = useState<OutreachCampaign | null>(null);
  const { reload } = overview;

  useEffect(() => {
    registerReload(reload);
    return () => registerReload(null);
  }, [registerReload, reload]);

  const columns = useMemo<DataTableColumn<OutreachCampaign>[]>(
    () => [
      { key: 'title', label: '内容', strong: true },
      {
        key: 'channel',
        label: '渠道',
        value: (row) => row.publication?.channel,
        render: (row) => (
          <Badge tone="info">{CHANNELS.find((channel) => channel.value === row.publication?.channel)?.label || row.publication?.channel}</Badge>
        ),
      },
      {
        key: 'plannedAt',
        label: '计划时间',
        value: (row) => row.publication?.plannedAt,
        render: (row) => <span className="t-caption">{fullDateTime(row.publication?.plannedAt)}</span>,
      },
      {
        key: 'status',
        label: '状态',
        value: (row) => row.publication?.status,
        sortable: false,
        render: (row) => <StatusFor value={row.publication?.status} />,
      },
      { key: 'retry', label: '重试', align: 'right', value: (row) => row.publication?.retryCount || 0 },
      {
        key: 'actions',
        label: '操作',
        sortable: false,
        tight: true,
        render: (row) => (
          <div className="cell--actions row-2">
            <Button variant="secondary" size="sm" icon={Check} onClick={() => setResultItem(row)}>
              登记结果
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <>
      <RegionShell<OutreachOverview> region={overview} errorTitle="发布任务无法加载" skeleton={<SkeletonRows count={5} />}>
        {(payload) => {
          const tasks = payload.campaigns.filter((item) => item.publication);
          if (!tasks.length) {
            return (
              <EmptyState
                icon={Send}
                title="还没有发布任务"
                description="为审核通过的内容安排渠道和发布时间。"
                actions={
                  <Button variant="primary" onClick={() => setTab('board')}>
                    前往内容看板
                  </Button>
                }
              />
            );
          }
          return (
            <DataTable<OutreachCampaign>
              columns={columns}
              rows={tasks}
              getKey={(row) => row.id}
              searchPlaceholder="搜索内容或渠道"
              countLabel={(count) => `${count} 个发布任务`}
            />
          );
        }}
      </RegionShell>

      {resultItem?.publication ? (
        <ResultDrawer
          item={resultItem}
          publication={resultItem.publication}
          onClosed={() => setResultItem(null)}
          onDone={reload}
        />
      ) : null}
    </>
  );
}