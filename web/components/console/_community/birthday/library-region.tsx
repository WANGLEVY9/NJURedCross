'use client';

/**
 * library-region.tsx — birthday「祝福库」（C 切片独占）。
 *
 * 逐字移植 `public/app/console/pages/community-birthday.js:969-1043`：五个分类
 * （祝福仓库 / 一对一随机 / 一对一已发过的 / 写给挚友 / 已下线的）是**客户端分桶**，
 * 原生局部 `let libraryView='repository'`、不写 URL；本轮保持不可寻址（§8 D3 未裁定）。
 *
 * **R2 / §8 D2（已批准的有意偏离）**：原生分类切换调 `reload()`，但
 * `blessingLibrary()` 不接受 view 参数、返回全量 —— 多余重取。这里改 `redraw()`，
 * 与 reports / interests 子视图一致；数据新鲜度靠顶部「刷新」。
 */
import { useState } from 'react';
import { relative } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { SummaryMetric } from '@/components/ui/async-region';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import type { LibraryItem } from '../community-api';
import { CommunityRegion } from '../community-bits';
import type { LibraryRegionProps } from './region-contract';

const ArchiveIcon = CONSOLE_ICONS.archive ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;

type LibraryView = 'repository' | 'random' | 'sent' | 'friend' | 'offline';

/** 分桶键 = item.category（原生 :976-982）。 */
const BUCKET_CATEGORY: Record<LibraryView, string> = {
  repository: '祝福仓库',
  random: '一对一随机',
  sent: '一对一已发过的',
  friend: '写给挚友',
  offline: '已下线的',
};

/** viewLabels（原生 :984）——注意 offline 的展示名与分类名不同。 */
const VIEW_LABEL: Record<LibraryView, string> = {
  repository: '祝福仓库',
  random: '一对一随机',
  sent: '一对一已发过的',
  friend: '写给挚友',
  offline: '已下线记录',
};

const LIBRARY_COLUMNS: DataTableColumn<LibraryItem>[] = [
  { key: 'submissionId', label: '投稿编号', mono: true, render: (row) => <code className="t-data">{row.submissionId}</code> },
  {
    key: 'category',
    label: '分类',
    render: (row) => <Badge tone={row.category === '已下线的' ? 'neutral' : 'accent'}>{row.category}</Badge>,
  },
  { key: 'content', label: '内容', strong: true, render: (row) => <span className="t-secondary line-clamp-2">{row.content}</span> },
  { key: 'nickname', label: '署名昵称', render: (row) => <span className="t-caption">{row.nickname || '—'}</span> },
  {
    key: 'status',
    label: '状态',
    sortable: false,
    render: (row) => (
      <Badge tone={row.status === '在库' ? 'success' : 'neutral'} icon={row.status === '在库' ? CheckIcon : undefined}>
        {row.status}
      </Badge>
    ),
  },
  { key: 'storedAt', label: '入库时间', render: (row) => <span className="t-caption">{relative(row.storedAt)}</span> },
];

export function LibraryRegion({ region }: LibraryRegionProps) {
  const [view, setView] = useState<LibraryView>('repository');

  return (
    <CommunityRegion
      region={region}
      errorTitle="祝福库无法加载"
      skeleton={
        <div className="stack-6">
          <SkeletonMetrics count={4} />
          <SkeletonRows count={6} />
        </div>
      }
    >
      {(payload) => {
        const all = payload.items || [];
        if (!all.length) {
          return (
            <EmptyState
              icon={ArchiveIcon}
              title="祝福库还是空的"
              description="投稿审核通过后会自动入库，并按投递状态进入对应分类。"
            />
          );
        }
        const buckets: Record<LibraryView, LibraryItem[]> = {
          repository: all.filter((item) => item.category === BUCKET_CATEGORY.repository),
          random: all.filter((item) => item.category === BUCKET_CATEGORY.random),
          sent: all.filter((item) => item.category === BUCKET_CATEGORY.sent),
          friend: all.filter((item) => item.category === BUCKET_CATEGORY.friend),
          offline: all.filter((item) => item.category === BUCKET_CATEGORY.offline),
        };
        const rows = buckets[view] || buckets.repository;
        const viewLabel = VIEW_LABEL[view] || VIEW_LABEL.repository;
        return (
          <div className="stack-4">
            <MetricRow columns={5}>
              <SummaryMetric label="祝福库总数" value={all.length} unit="条" />
              <SummaryMetric label="祝福仓库" value={buckets.repository.length} unit="条" />
              <SummaryMetric label="一对一随机" value={buckets.random.length} unit="条" />
              <SummaryMetric label="一对一已发过的" value={buckets.sent.length} unit="条" />
              <SummaryMetric label="已下线的" value={buckets.offline.length} unit="条" tone={buckets.offline.length ? 'warning' : ''} />
            </MetricRow>
            <DataTable
              columns={LIBRARY_COLUMNS}
              rows={rows}
              getKey={(row) => row.id}
              searchPlaceholder="搜索内容、署名昵称或投稿编号"
              countLabel={(count) => `${count} 条${viewLabel}`}
              actions={
                <Segmented
                  items={[
                    { value: 'repository', label: `祝福仓库（${buckets.repository.length}）` },
                    { value: 'random', label: `一对一随机（${buckets.random.length}）` },
                    { value: 'sent', label: `一对一已发过的（${buckets.sent.length}）` },
                    { value: 'friend', label: `写给挚友（${buckets.friend.length}）` },
                    { value: 'offline', label: `已下线的（${buckets.offline.length}）` },
                  ]}
                  value={view}
                  ariaLabel="祝福库分类"
                  role="radiogroup"
                  onChange={(value) => {
                    setView(value as LibraryView);
                    // R2：全量已在 region.data，切分类只重绘，不再回源。
                    region.redraw();
                  }}
                />
              }
              empty={
                <EmptyState
                  icon={ArchiveIcon}
                  title={`还没有${viewLabel}`}
                  description="可用上方分类切换查看其它记录。"
                />
              }
            />
            <Notice tone="neutral" icon={ArchiveIcon}>
              祝福仓库可重复参与投递；一对一随机首次送出后会进入「一对一已发过的」。写给挚友仅在指定生日通过邮件送出一次，不参与随机匹配。已撤下和作者删除统一进入「已下线的」。
            </Notice>
          </div>
        );
      }}
    </CommunityRegion>
  );
}