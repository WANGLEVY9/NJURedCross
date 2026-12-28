'use client';

/**
 * 任务审核（SPEC §3.3，outreach.js:1702-1783）。
 *
 * D19：与 wishlist 共用 `queues.tsx` 里的同一个 claims region（同一个
 * `GET /api/console/tasks/claims`），切 tab 不重复请求。
 * D13：原生「通过并分配」没有任何确认就改派任务 → 冻结补 `confirmAction`。
 * §5.0 第 3 行：驳回的 `window.prompt` → `requestText`（Drawer，required）。
 */
import { useCallback, useEffect, useMemo } from 'react';
import { Inbox, Info } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/controls';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { confirmAction, requestText } from '@/components/ui/overlay';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { ApiError } from '@/lib/api';
import { taskQueueApi } from '../api';
import { DefinitionList, RegionShell, reportWriteFailure } from '../bits';
import type { ClaimRow, ClaimsPayload } from '../model';
import { QueueBlockHead } from './bits';

/** 原生取 `task.skillRequirement`；任务已删除时回落到申领记录自带的快照。 */
function claimSkillText(row: ClaimRow): string {
  const requirement = row.task?.skillRequirement || row.skillRequirement || '';
  if (!requirement) return '—';
  const stars = row.task?.skillStars ?? row.skillStars;
  return stars ? `${requirement} · ${stars} 星` : requirement;
}

export function ClaimsView({
  region,
  registerReload,
}: {
  region: AsyncRegionController<ClaimsPayload>;
  registerReload: (reload: (() => Promise<void>) | null) => void;
}) {
  const { notify } = useFlash();
  const { openInspector, closeInspector } = useConsoleChrome();
  const { reload, data } = region;

  useEffect(() => {
    registerReload(reload);
    return () => registerReload(null);
  }, [registerReload, reload]);

  const pending = useMemo(() => data?.pending ?? [], [data]);
  const reviewed = useMemo(() => data?.reviewed ?? [], [data]);

  const review = useCallback(
    async (claim: ClaimRow, decision: 'approve' | 'reject') => {
      let note = '';
      if (decision === 'reject') {
        const input = await requestText({
          title: `驳回「${claim.claimant}」的申领`,
          description: `任务：${claim.task?.title || claim.taskId}。请写明原因：`,
          label: '驳回原因',
          required: true,
        });
        if (input === null) return;
        if (!input.trim()) {
          notify({ tone: 'warning', title: '需要填写驳回原因', message: claim.claimant });
          return;
        }
        note = input.trim();
      } else {
        const confirmed = await confirmAction({
          title: `通过「${claim.claimant}」的申领？`,
          description: `通过后任务「${claim.task?.title || claim.taskId}」将分配给该成员，其他申领不再开放。`,
          confirmLabel: '通过并分配',
          tone: 'neutral',
        });
        if (!confirmed) return;
      }
      try {
        // approve 也带 note 字段，值空串（§3.3）。
        const res = await taskQueueApi.reviewClaim(claim.id, { decision, note });
        notify({ tone: 'success', title: decision === 'approve' ? '已通过' : '已驳回', message: res.message || claim.claimant });
        closeInspector();
        await reload();
      } catch (error) {
        if (error instanceof ApiError) notify({ tone: 'warning', title: '审核未生效', message: error.message });
        else reportWriteFailure(notify, error, '申领审核失败');
      }
    },
    [closeInspector, notify, reload],
  );

  const showInspector = useCallback(
    (row: ClaimRow) => {
      openInspector({
        eyebrow: '任务申领审核',
        title: row.task?.title || '（任务已删除）',
        subtitle: `申领人：${row.claimant}`,
        body: (
          <DefinitionList
            items={[
              ['任务状态', row.task?.status || '—'],
              ['技能要求', claimSkillText(row)],
              ['申领留言', row.note || '（无）'],
              ['提交时间', fullDateTime(row.at)],
            ]}
          />
        ),
        footer: (
          <div className="row-2">
            <Button variant="secondary" size="sm" onClick={() => void review(row, 'reject')}>
              驳回
            </Button>
            <Button variant="primary" size="sm" onClick={() => void review(row, 'approve')}>
              通过并分配
            </Button>
          </div>
        ),
      });
    },
    [openInspector, review],
  );

  const pendingColumns = useMemo<DataTableColumn<ClaimRow>[]>(
    () => [
      {
        key: 'task',
        label: '任务',
        strong: true,
        value: (row) => row.task?.title || row.taskId,
        render: (row) => <span className="t-body">{row.task?.title || '（任务已删除）'}</span>,
      },
      { key: 'claimant', label: '申领人' },
      { key: 'skill', label: '技能要求', sortable: false, value: (row) => claimSkillText(row), render: (row) => <span className="t-caption">{claimSkillText(row)}</span> },
      { key: 'at', label: '提交时间', render: (row) => <span className="t-caption">{fullDateTime(row.at)}</span> },
    ],
    [],
  );

  const reviewedColumns = useMemo<DataTableColumn<ClaimRow>[]>(
    () => [
      {
        key: 'task',
        label: '任务',
        value: (row) => row.task?.title || row.taskId,
        render: (row) => <span className="t-body">{row.task?.title || '（任务已删除）'}</span>,
      },
      { key: 'claimant', label: '申领人' },
      { key: 'status', label: '结论', sortable: false, render: (row) => <StatusFor value={row.status} /> },
      { key: 'reviewer', label: '审核人', sortable: false },
      { key: 'reviewNote', label: '审核意见', sortable: false, render: (row) => <span className="t-caption">{row.reviewNote || '—'}</span> },
    ],
    [],
  );

  return (
    <RegionShell<ClaimsPayload>
      region={region}
      errorTitle="任务申领队列无法加载"
      skeleton={
        <div className="stack-6">
          <SkeletonMetrics count={2} />
          <SkeletonRows count={5} />
        </div>
      }
    >
      {() => (
        <div className="stack-6">
          <div className="stack-4">
            <QueueBlockHead
              title="待审核的申领"
              badge={
                <Badge icon={Inbox} tone={pending.length ? 'warning' : 'neutral'}>
                  {`${pending.length} 条待审核`}
                </Badge>
              }
            />
            <p className="t-caption t-faint">
              成员提交申领后不会立即接单：管理员在这里审核，通过后任务才分配给该成员，驳回则任务重新开放申领。
            </p>
            {pending.length ? (
              <DataTable<ClaimRow>
                columns={pendingColumns}
                rows={pending}
                getKey={(row) => row.id}
                searchPlaceholder="搜索任务或申领人"
                countLabel={(count) => `${count} 条待审核`}
                onRowClick={showInspector}
              />
            ) : (
              <EmptyState icon={Inbox} title="没有待审核的申领" description="成员在心愿清单提交申领后会出现在这里。" />
            )}
          </div>
          <Separator />
          <div className="stack-4">
            <p className="t-h3">{`已处理（${reviewed.length}）`}</p>
            {reviewed.length ? (
              <DataTable<ClaimRow>
                columns={reviewedColumns}
                rows={reviewed}
                getKey={(row) => row.id}
                searchPlaceholder="搜索任务或申领人"
                countLabel={(count) => `${count} 条记录`}
              />
            ) : (
              <Notice tone="neutral" icon={Info}>
                还没有审核记录。
              </Notice>
            )}
          </div>
        </div>
      )}
    </RegionShell>
  );
}