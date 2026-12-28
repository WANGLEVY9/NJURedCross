'use client';

/**
 * matching-region.tsx — birthday「匹配预览」（C 切片独占）。
 *
 * 逐字移植 `public/app/console/pages/community-birthday.js:1117-1223`：
 * 预览警示 + 5 项指标 + previewRows 网格 + 候选统计 / 资源池 / 构成 / 预览快照。
 * 预览只统计候选人数，`pairs` 恒 0，不创建关系、不发送消息。
 *
 * 组合：`DonutChart` 用 community-bits 冻结实现（§7 F5 已裁定，不另建 birthday/donut.tsx，
 * 也不跨域 import `_activity/charts.tsx`）；原生 `.wscols` 已在 console-activity.css 定义，
 * 这里用 Tailwind `grid gap-6 lg:grid-cols-2`，不重声明跨域类。
 */
import type { ReactNode } from 'react';
import { fullDateTime } from '@njuredcross/shared/format';
import { PROGRAM_LABEL } from '@njuredcross/shared/warmth-console';
import { Badge } from '@/components/ui/badge';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { SummaryMetric } from '@/components/ui/async-region';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import type { MatchingPreviewRow } from '../community-api';
import { CommunityRegion, DefinitionList, DonutChart } from '../community-bits';
import type { MatchingRegionProps } from './region-contract';

const AlertIcon = CONSOLE_ICONS.alert ?? FALLBACK_ICON;
const UsersIcon = CONSOLE_ICONS.users ?? FALLBACK_ICON;

/** 原生 statusTone（:1125）。 */
function previewTone(status?: string): 'success' | 'warning' | 'neutral' {
  if (status === '可预览') return 'success';
  if (status === '资源不足' || status === '待补充') return 'warning';
  return 'neutral';
}

const PREVIEW_COLUMNS: DataTableColumn<MatchingPreviewRow>[] = [
  { key: 'displayName', label: '候选成员', strong: true },
  { key: 'campus', label: '校区', render: (row) => <span className="t-caption">{row.campus || '—'}</span> },
  { key: 'birthday', label: '生日', render: (row) => <span className="t-data">{row.birthday || '—'}</span> },
  { key: 'written', label: '已通过投稿', render: (row) => <span className="t-data">{`${row.written} 条`}</span> },
  { key: 'projected', label: '预计接收', render: (row) => <span className="t-data">{`${row.projected} 条`}</span> },
  { key: 'source', label: '预计来源', render: (row) => <span className="t-secondary">{row.source || '—'}</span> },
  { key: 'status', label: '状态', sortable: false, render: (row) => <Badge tone={previewTone(row.status)}>{row.status}</Badge> },
];

/**
 * 原生 `region()` 不是卡片（同 legacy 分支）：标题排版 + 一条 hairline。
 * 用 Tailwind 复刻，不重声明别域的 `.wsregion` 几何。
 */
function MatchingSection({ label, title, description, children }: { label: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3">
      <div className="flex items-end gap-4 border-b border-line pb-3">
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="t-label text-accent">{label}</p>
          <h2 className="t-h3 text-ink">{title}</h2>
          {description ? <p className="t-secondary t-muted">{description}</p> : null}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export function MatchingRegion({ region }: MatchingRegionProps) {
  return (
    <CommunityRegion
      region={region}
      errorTitle="匹配预览无法加载"
      skeleton={
        <div className="stack-6">
          <SkeletonMetrics count={5} />
          <SkeletonRows count={6} />
        </div>
      }
    >
      {(payload) => {
        const stats = payload.stats || {};
        const rows = payload.previewRows || [];
        const candidates = stats.candidates || payload.candidateCount || 0;
        return (
          <div className="stack-4">
            <Notice tone="warning" icon={AlertIcon} title="预览模式：不创建关系、不发送消息">{payload.message}</Notice>
            <MetricRow columns={5}>
              <SummaryMetric label="候选人数" value={candidates} unit="人" />
              <SummaryMetric label="预计投递" value={stats.projectedDeliveries || 0} unit="条" />
              <SummaryMetric label="随机匹配" value={stats.randomMatched || 0} unit="条" />
              <SummaryMetric label="仓库兜底" value={stats.repositoryFallback || 0} unit="条" />
              <SummaryMetric label="预计缺口" value={stats.shortfall || 0} unit="条" tone={stats.shortfall ? 'warning' : ''} />
            </MetricRow>
            <DataTable
              columns={PREVIEW_COLUMNS}
              rows={rows}
              getKey={(row) => row.id}
              searchPlaceholder="搜索候选成员、校区或状态"
              countLabel={(count) => `${count} 位候选成员`}
              empty={
                <EmptyState
                  icon={UsersIcon}
                  title="暂无候选成员"
                  description="需要有人自愿加入并保持已确认状态，预览才会出现。"
                />
              }
            />
            <div className="grid gap-6 lg:grid-cols-2">
              <MatchingSection
                label="候选统计"
                title={`共 ${candidates} 位候选参与者`}
                description="按项目拆分候选人数；预计投递不改变真实配对关系。"
              >
                <div className="stack-4">
                  {payload.byProgram.map((entry) => (
                    <div key={entry.program} className="stack-2">
                      <div className="flex items-center justify-between">
                        <span className="t-secondary t-strong">{PROGRAM_LABEL[entry.program] || entry.program}</span>
                        <span className="t-data">{`${entry.eligible} 人`}</span>
                      </div>
                      <p className="t-caption">{`按周期接收 ${entry.weekly} 人 · 预计投递 ${entry.projected} 条 · ${entry.status}`}</p>
                    </div>
                  ))}
                </div>
              </MatchingSection>
              <MatchingSection
                label="资源池"
                title="可用祝福与缺口"
                description="预览会按已通过投稿额度和可用池计算，不写入投递记录。"
              >
                <DefinitionList
                  rows={[
                    ['随机池可用', `${stats.randomPool || 0} 条`],
                    ['祝福仓库可用', `${stats.repositoryPool || 0} 条`],
                    ['一对一已发过', `${stats.sentPool || 0} 条`],
                    ['已下线', `${stats.offlinePool || 0} 条`],
                    ['已通过额度', `${stats.writtenQuota || 0} 条`],
                    ['缺少生日', `${stats.missingBirthday || 0} 人`],
                  ]}
                />
              </MatchingSection>
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <MatchingSection label="构成" title="候选分布">
                {payload.candidateCount ? (
                  <DonutChart
                    segments={payload.byProgram.map((entry, index) => ({
                      label: PROGRAM_LABEL[entry.program] || entry.program,
                      value: entry.eligible,
                      color: index === 0 ? 'var(--accent)' : 'var(--info)',
                    }))}
                    centerValue={payload.candidateCount}
                    centerLabel="候选总数"
                  />
                ) : (
                  <EmptyState
                    icon={UsersIcon}
                    title="还没有候选参与者"
                    description="需要有人自愿加入并被确认后才会进入候选统计。"
                  />
                )}
              </MatchingSection>
              <MatchingSection label="生成时间" title="预览快照">
                <DefinitionList
                  rows={[
                    ['生成时间', fullDateTime(payload.generatedAt)],
                    ['模式', payload.mode],
                    ['最终配对', `${(payload.pairs || []).length} 组（预览不创建）`],
                    ['人工确认', payload.requiresManualApproval ? '必需' : '不需要'],
                  ]}
                />
              </MatchingSection>
            </div>
          </div>
        );
      }}
    </CommunityRegion>
  );
}