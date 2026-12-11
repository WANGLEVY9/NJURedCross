'use client';

/**
 * reports-region.tsx — birthday「举报处理」（C 切片独占）。
 *
 * 逐字移植 `public/app/console/pages/community-birthday.js:1045-1114`：
 * 未处理 / 已处理两个子视图是**客户端分桶**（`status === '待处理'`），原生就不写 URL，
 * 切换走 `redraw()`；本轮不补 `?reportsView=`（§8 D3 未裁定，保持原生语义，
 * 避免与壳的 URL 契约打架）。
 *
 * 数据由壳的 useAsyncRegion 下发（props.region），本区域不自己取数；
 * 写成功后 `region.reload()` + `scheduleTodos()`（壳的 1500ms 防抖）。
 * 读失败一律 CommunityRegion 的 ErrorState + retry，不隐藏板块（Owner 红线）。
 */
import { useCallback, useRef, useState } from 'react';
import { relative } from '@njuredcross/shared/format';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { StatusFor } from '@/components/ui/status-indicator';
import { SummaryMetric } from '@/components/ui/async-region';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import type { ReportRow } from '../community-api';
import { CommunityRegion } from '../community-bits';
import { ReportDrawer } from '../drawers/report-drawer';
import { MemberDrawer } from '../drawers/member-drawer';
import type { ReportsRegionProps } from './region-contract';

const AlertIcon = CONSOLE_ICONS.alert ?? FALLBACK_ICON;
const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;
const EyeIcon = CONSOLE_ICONS.eye ?? FALLBACK_ICON;

type ReportsView = 'pending' | 'handled';

const REPORT_COLUMNS: DataTableColumn<ReportRow>[] = [
  { key: 'id', label: '举报编号', mono: true, render: (row) => <code className="t-data">{row.id}</code> },
  { key: 'submissionId', label: '投稿编号', mono: true, render: (row) => <code className="t-data">{row.submissionId}</code> },
  { key: 'content', label: '被举报祝福', strong: true, render: (row) => <span className="t-secondary line-clamp-2">{row.content || '—'}</span> },
  { key: 'reason', label: '举报理由', render: (row) => <span className="t-secondary line-clamp-2">{row.reason}</span> },
  { key: 'reporterStudentId', label: '举报人学号', render: (row) => <span className="t-data">{row.reporterStudentId || '—'}</span> },
  { key: 'status', label: '状态', sortable: false, render: (row) => <StatusFor value={row.status} /> },
  { key: 'submittedAt', label: '提交时间', render: (row) => <span className="t-caption">{relative(row.submittedAt)}</span> },
];

export function ReportsRegion({ region, scheduleTodos }: ReportsRegionProps) {
  const { reload, redraw } = region;
  const [view, setView] = useState<ReportsView>('pending');
  const [target, setTarget] = useState<ReportRow | null>(null);
  const [memberRef, setMemberRef] = useState<string | null>(null);
  /** 抽屉→抽屉：先走草稿守卫关闭，关闭落地后再开下一个浮层（不嵌套 confirm）。 */
  const pendingMember = useRef<string | null>(null);
  const pendingNext = useRef<ReportRow | null>(null);

  const onDone = useCallback(() => {
    void reload();
    scheduleTodos();
  }, [reload, scheduleTodos]);

  const openReport = useCallback((row: ReportRow) => setTarget(row), []);

  const openMember = useCallback((ref: string) => {
    pendingMember.current = ref;
  }, []);

  const openNext = useCallback((row: ReportRow) => {
    pendingNext.current = row;
  }, []);

  const reportOpenChange = useCallback((open: boolean) => {
    if (open) return;
    const member = pendingMember.current;
    const next = pendingNext.current;
    pendingMember.current = null;
    pendingNext.current = null;
    setTarget(member ? null : next);
    if (member) setMemberRef(member);
  }, []);

  return (
    <>
      <CommunityRegion
        region={region}
        errorTitle="举报无法加载"
        skeleton={
          <div className="stack-6">
            <SkeletonMetrics count={4} />
            <SkeletonRows count={6} />
          </div>
        }
      >
        {(payload) => {
          const all = payload.reports || [];
          if (!all.length) {
            return (
              <EmptyState
                icon={AlertIcon}
                title="还没有举报"
                description="成员在收到的祝福详情里举报后，会出现在这里等待处理。"
              />
            );
          }
          const pendingRows = all.filter((row) => row.status === '待处理');
          const handledRows = all.filter((row) => row.status !== '待处理');
          const rows = view === 'handled' ? handledRows : pendingRows;
          return (
            <div className="stack-4">
              <MetricRow columns={4}>
                <SummaryMetric label="举报总数" value={payload.stats.total} unit="条" />
                <SummaryMetric label="待处理" value={payload.stats.pending} unit="条" tone={payload.stats.pending ? 'warning' : ''} />
                <SummaryMetric label="已处理" value={payload.stats.handled} unit="条" />
                <SummaryMetric label="已驳回" value={payload.stats.dismissed} unit="条" />
              </MetricRow>
              <DataTable
                columns={REPORT_COLUMNS}
                rows={rows}
                getKey={(row) => row.id}
                searchPlaceholder="搜索举报理由或编号"
                countLabel={(count) => `${count} 条${view === 'handled' ? '已处理' : '未处理'}举报`}
                actions={
                  <Segmented
                    items={[
                      { value: 'pending', label: `未处理（${pendingRows.length}）` },
                      { value: 'handled', label: `已处理（${handledRows.length}）` },
                    ]}
                    value={view}
                    ariaLabel="举报视图"
                    role="radiogroup"
                    onChange={(value) => {
                      setView(value as ReportsView);
                      redraw();
                    }}
                  />
                }
                empty={
                  <EmptyState
                    icon={AlertIcon}
                    title={view === 'handled' ? '还没有已处理的举报' : '没有未处理的举报'}
                    description={view === 'handled' ? '受理或驳回举报后，记录会出现在这里。' : '所有举报都已处理完毕。'}
                  />
                }
                onRowClick={openReport}
                buildRowAction={(row) => (
                  <Button
                    variant={row.status === '待处理' ? 'primary' : 'secondary'}
                    size="sm"
                    icon={row.status === '待处理' ? ShieldIcon : EyeIcon}
                    onClick={() => openReport(row)}
                  >
                    {row.status === '待处理' ? '处理' : '查看'}
                  </Button>
                )}
              />
              <Notice tone="neutral" icon={ShieldIcon}>受理成立会把该条祝福从祝福库撤下（不再参与匹配或投递）。</Notice>
            </div>
          );
        }}
      </CommunityRegion>

      {target ? (
        <ReportDrawer
          key={target.id}
          report={target}
          onDone={onDone}
          onOpenChange={reportOpenChange}
          onOpenMember={openMember}
          onNext={openNext}
        />
      ) : null}
      {memberRef ? (
        <MemberDrawer
          participantRef={memberRef}
          onDone={onDone}
          onOpenChange={(open) => {
            if (!open) setMemberRef(null);
          }}
        />
      ) : null}
    </>
  );
}