'use client';

/**
 * 技能审核（SPEC §3.2，outreach.js:1597-1699）。
 *
 * §5.0 第 1、2 行：原生两个 `window.prompt` 分别换成 `requestText`（驳回原因，
 * 自由文本）与 `StarDrawer`（最终星级，枚举 + 整数校验）。
 * 冻结偏离：原生审核后 inspector 保持打开，但行已从队列消失 → 成功后
 * `closeInspector()`，避免展示已失效行。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Info, Star } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/controls';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { requestText } from '@/components/ui/overlay';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { ApiError } from '@/lib/api';
import { skillQueueApi } from '../api';
import { CopyableId, DefinitionList, RegionShell, reportWriteFailure } from '../bits';
import type { SkillRow, SkillsPayload } from '../model';
import { QueueBlockHead, SubmitterCell, softwareText } from './bits';
import { StarDrawer } from './star-drawer';

export function SkillsView({
  region,
  registerReload,
}: {
  region: AsyncRegionController<SkillsPayload>;
  registerReload: (reload: (() => Promise<void>) | null) => void;
}) {
  const { notify } = useFlash();
  const { openInspector, closeInspector } = useConsoleChrome();
  const { reload, data } = region;
  const [starSkill, setStarSkill] = useState<SkillRow | null>(null);

  useEffect(() => {
    registerReload(reload);
    return () => registerReload(null);
  }, [registerReload, reload]);

  const queue = useMemo(() => data?.queue ?? [], [data]);
  const reviewed = useMemo(() => data?.reviewed ?? [], [data]);

  const reject = useCallback(
    async (skill: SkillRow) => {
      const note = await requestText({
        title: `驳回技能「${skill.name}」`,
        description: '请写明原因：',
        label: '驳回原因',
        required: true,
        maxLength: 500,
      });
      if (note === null) return;
      // requestText 的 required 只在抽屉内提示，原生这条二次校验照抄保留。
      if (!note.trim()) {
        notify({ tone: 'warning', title: '需要填写驳回原因', message: skill.name });
        return;
      }
      try {
        const res = await skillQueueApi.review(skill.id, { decision: 'reject', note: note.trim() });
        notify({ tone: 'success', title: '已驳回', message: res.message || skill.name });
        closeInspector();
        await reload();
      } catch (error) {
        if (error instanceof ApiError) notify({ tone: 'warning', title: '审核未生效', message: error.message });
        else reportWriteFailure(notify, error, '技能审核失败');
      }
    },
    [closeInspector, notify, reload],
  );

  const showInspector = useCallback(
    (row: SkillRow) => {
      openInspector({
        eyebrow: '技能审核',
        title: row.name,
        subtitle: row.submitterName || row.account || '—',
        body: (
          <DefinitionList
            items={[
              ['自评星级', `${row.selfStars ?? 0} 星`],
              ['常用软件', softwareText(row) || '（未填）'],
              ['提交时间', fullDateTime(row.submittedAt)],
              ['往期作品链接', row.proof ? <CopyableId key="proof" value={row.proof} /> : '（未提供）'],
              ['技能说明', row.description],
            ]}
          />
        ),
        footer: (
          <div className="row-2">
            <Button variant="secondary" size="sm" onClick={() => void reject(row)}>
              驳回
            </Button>
            <Button variant="primary" size="sm" onClick={() => setStarSkill(row)}>
              通过并定星
            </Button>
          </div>
        ),
      });
    },
    [openInspector, reject],
  );

  const pendingColumns = useMemo<DataTableColumn<SkillRow>[]>(
    () => [
      { key: 'name', label: '技能', strong: true },
      {
        key: 'softwares',
        label: '常用软件',
        sortable: false,
        value: (row) => softwareText(row),
        render: (row) => <span className="t-caption">{softwareText(row) || '—'}</span>,
      },
      { key: 'submitterName', label: '提交人', value: (row) => row.submitterName || row.account, render: (row) => <SubmitterCell row={row} /> },
      {
        key: 'selfStars',
        label: '自评星级',
        sortable: false,
        render: (row) => (
          <Badge tone="neutral" icon={Star}>
            {`${row.selfStars ?? 0} 星`}
          </Badge>
        ),
      },
      { key: 'description', label: '说明', sortable: false, render: (row) => <span className="t-secondary t-clamp-2">{row.description}</span> },
      { key: 'submittedAt', label: '提交时间', render: (row) => <span className="t-caption">{fullDateTime(row.submittedAt)}</span> },
    ],
    [],
  );

  const reviewedColumns = useMemo<DataTableColumn<SkillRow>[]>(
    () => [
      { key: 'name', label: '技能' },
      {
        key: 'softwares',
        label: '常用软件',
        sortable: false,
        value: (row) => softwareText(row),
        render: (row) => <span className="t-caption">{softwareText(row) || '—'}</span>,
      },
      { key: 'submitterName', label: '提交人', value: (row) => row.submitterName || row.account, render: (row) => <SubmitterCell row={row} /> },
      {
        key: 'selfStars',
        label: '最终星级',
        sortable: false,
        render: (row) => (
          <Badge tone="accent" icon={Star}>
            {`${row.selfStars ?? 0} 星`}
          </Badge>
        ),
      },
      { key: 'status', label: '结论', sortable: false, render: (row) => <StatusFor value={row.status} /> },
      { key: 'reviewNote', label: '审核意见', sortable: false, render: (row) => <span className="t-caption">{row.reviewNote || '—'}</span> },
    ],
    [],
  );

  const afterApprove = useCallback(async () => {
    closeInspector();
    await reload();
  }, [closeInspector, reload]);

  return (
    <>
      <RegionShell<SkillsPayload>
        region={region}
        errorTitle="技能审核队列无法加载"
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
                title="技能待审核"
                badge={
                  <Badge icon={Star} tone={queue.length ? 'warning' : 'neutral'}>
                    {`${queue.length} 条待审核`}
                  </Badge>
                }
              />
              <p className="t-caption t-faint">
                成员在会员中心提交技能（说明必填）。通过时确认最终星级，系统会把该账号的技能星级更新为其已通过技能的最高星。
              </p>
              {queue.length ? (
                <DataTable<SkillRow>
                  columns={pendingColumns}
                  rows={queue}
                  getKey={(row) => row.id}
                  searchPlaceholder="搜索技能或提交人"
                  countLabel={(count) => `${count} 条待审核`}
                  onRowClick={showInspector}
                />
              ) : (
                <EmptyState icon={Star} title="没有待审核的技能" description="成员在会员中心提交技能后会出现在这里。" />
              )}
            </div>
            <Separator />
            <div className="stack-4">
              <p className="t-h3">{`已审核（${reviewed.length}）`}</p>
              {reviewed.length ? (
                <DataTable<SkillRow>
                  columns={reviewedColumns}
                  rows={reviewed}
                  getKey={(row) => row.id}
                  searchPlaceholder="搜索已审核技能"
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

      {starSkill ? <StarDrawer skill={starSkill} onClosed={() => setStarSkill(null)} onDone={afterApprove} /> : null}
    </>
  );
}