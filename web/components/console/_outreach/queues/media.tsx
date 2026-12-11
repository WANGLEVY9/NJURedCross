'use client';

/**
 * 影像审核（SPEC §3.4，outreach.js:1926-2083）。
 *
 * D10：两个队列各自 catch，失败的那一节渲染自己的 ErrorState + 重试，健康的
 * 那一节照常渲染（原生只发一条 info notice，等于把失败悄悄吞掉）；两节都失败
 * 时抛出，让整个 region 走错误态。
 * D20：部分失败时原生先 warning 再 success，两条 toast 互相矛盾 → 只发一条。
 * §5.0 第 4、5 行：三个 `window.confirm` → `confirmAction`；真删不可逆，
 * 因此 approve 分支带 `requirePhrase: '删除'`（NOTES §11.12）。
 * D9/D16/D17：缩略图回填、并发与 objectURL 回收全部走冻结 hook，不在本切片重写。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Star, Trash2 } from 'lucide-react';
import { bytes, fullDateTime } from '@njuredcross/shared/format';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/controls';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { confirmAction } from '@/components/ui/overlay';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { ApiError, type ErrorLike } from '@/lib/api';
import { mediaApi } from '../api';
import { CopyableId, DefinitionList, MediaThumb, RegionShell, reportWriteFailure, useThumbBackfill, type ThumbBackfill } from '../bits';
import type { MediaPhoto } from '../model';
import { QueueBlockHead, SlotMediaPreview, useBackfillSlot } from './bits';

/* --------------------------------------------------------------------------
   双队列读取（queues.tsx 的 region load）
   -------------------------------------------------------------------------- */

export interface MediaSection {
  ok: boolean;
  error: ErrorLike | null;
  queue: MediaPhoto[];
}

export interface MediaQueuesPayload {
  picks: MediaSection;
  deletes: MediaSection;
}

async function readSection(load: () => Promise<{ queue?: MediaPhoto[] }>): Promise<MediaSection> {
  try {
    const payload = await load();
    return { ok: true, error: null, queue: payload.queue ?? [] };
  } catch (error) {
    return { ok: false, error: error as ErrorLike, queue: [] };
  }
}

export async function loadMediaQueues(): Promise<MediaQueuesPayload> {
  const [picks, deletes] = await Promise.all([readSection(() => mediaApi.picksQueue()), readSection(() => mediaApi.deleteQueue())]);
  // 两节都失败：没有可用数据，交给 region 的致命错误分支。
  if (!picks.ok && !deletes.ok) throw picks.error ?? deletes.error ?? new Error('影像审核队列无法加载');
  return { picks, deletes };
}

/* --------------------------------------------------------------------------
   行映射（outreach.js:1973-1993）
   -------------------------------------------------------------------------- */

interface MediaRow {
  id: string;
  photo: MediaPhoto;
  filename: string;
  location: string;
  uploader: string;
  size: string;
  reason: string;
  requestedAt: string;
  path: string;
}

function toRow(photo: MediaPhoto, kind: 'pick' | 'delete'): MediaRow {
  return {
    id: photo.id,
    photo,
    filename: photo.filename,
    location: `${photo.center || '未分类'} / ${photo.activity || '未命名活动'}`,
    uploader: photo.uploader || '—',
    size: bytes(photo.size),
    reason: photo.deleteReason || '（未填写）',
    requestedAt: fullDateTime(kind === 'pick' ? photo.pickRequestedAt || photo.uploadedAt : photo.deleteReviewedAt || photo.uploadedAt),
    path: photo.path || '—',
  };
}

/** 文件名单元格：缩略图 + 全名（title 属性给完整文件名）。 */
function MediaName({ row, backfill }: { row: MediaRow; backfill: ThumbBackfill }) {
  return (
    <span className="row-2 inline-flex">
      <MediaThumb photo={row.photo} backfill={backfill} />
      <span className="t-body t-clamp-1" title={row.filename}>
        {row.filename}
      </span>
    </span>
  );
}

export function MediaView({
  region,
  registerReload,
}: {
  region: AsyncRegionController<MediaQueuesPayload>;
  registerReload: (reload: (() => Promise<void>) | null) => void;
}) {
  const { notify } = useFlash();
  const { openInspector, closeInspector } = useConsoleChrome();
  const { reload, data } = region;
  const backfill = useThumbBackfill();
  const slot = useBackfillSlot();
  // DataTable 没有受控选择 API：批量勾选状态由本区域自己持有。
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    registerReload(reload);
    return () => registerReload(null);
  }, [registerReload, reload]);

  // 把最新的 backfill 送进浮层子树（inspector body 由壳层渲染，见 queues/bits.tsx）。
  useEffect(() => {
    slot.publish(backfill);
  }, [slot, backfill]);

  // 卸载即 dispose 了 objectURL，浮层里的预览不该继续持有它。
  useEffect(() => () => closeInspector(), [closeInspector]);

  const pickRows = useMemo(() => (data?.picks.queue ?? []).map((photo) => toRow(photo, 'pick')), [data]);
  const deleteRows = useMemo(() => (data?.deletes.queue ?? []).map((photo) => toRow(photo, 'delete')), [data]);

  const confirmPicks = useCallback(
    async (ids: string[]) => {
      if (!ids.length) {
        notify({ tone: 'info', title: '先勾选照片', message: '勾选「已申请待确认」的照片后再点确认。' });
        return;
      }
      const accepted = await confirmAction({
        title: `确认把 ${ids.length} 张照片复制到精选库？`,
        description: '复制到「南大红会精选图片库」，主库原件与路径保持不变。',
        confirmLabel: '确认复制',
        tone: 'neutral',
      });
      if (!accepted) return;
      try {
        const payload = await mediaApi.pickConfirm(ids);
        const failed = payload.failed ?? [];
        const done = payload.confirmed ?? [];
        if (failed.length) {
          // D20：只发一条，不再 warning + success 互相矛盾。
          notify({
            tone: 'warning',
            title: '部分未确认',
            message: `已确认 ${done.length} 张；未确认：${failed.map((item) => `${item.filename}：${item.reason}`).join('；')}`,
          });
        } else {
          notify({ tone: 'success', title: '精选确认完成', message: payload.message || `已确认 ${done.length} 张。` });
        }
        await reload();
      } catch (error) {
        if (error instanceof ApiError) notify({ tone: 'warning', title: '精选确认未完成', message: error.message });
        else reportWriteFailure(notify, error, '精选确认失败');
      }
    },
    [notify, reload],
  );

  const reviewDelete = useCallback(
    async (row: MediaRow, decision: 'approve' | 'reject') => {
      const approve = decision === 'approve';
      const accepted = await confirmAction(
        approve
          ? {
              title: `确定对「${row.filename}」通过删除？`,
              description: '通过后云盘文件会立即删除，不可恢复。',
              confirmLabel: '通过并删除',
              tone: 'danger',
              requirePhrase: '删除',
            }
          : {
              title: `确定对「${row.filename}」驳回删除？`,
              description: '照片原样保留，驳回理由会记录在审计日志。',
              confirmLabel: '驳回删除',
              tone: 'neutral',
            },
      );
      if (!accepted) return;
      try {
        const payload = await mediaApi.deleteReview(row.photo.id, decision);
        notify({ tone: 'success', title: approve ? '已通过删除' : '已驳回删除', message: payload.message || row.filename });
        closeInspector();
        await reload();
      } catch (error) {
        if (error instanceof ApiError) notify({ tone: 'warning', title: '审核未生效', message: error.message });
        else reportWriteFailure(notify, error, '删除审核失败');
      }
    },
    [closeInspector, notify, reload],
  );

  const showPick = useCallback(
    (row: MediaRow) => {
      openInspector({
        eyebrow: '精选申请',
        title: row.filename,
        subtitle: row.location,
        body: (
          <div className="stack-4">
            <SlotMediaPreview photo={row.photo} slot={slot} />
            <DefinitionList
              items={[
                ['上传人', row.uploader],
                ['大小', row.size],
                ['申请时间', row.requestedAt],
                ['主库路径', <CopyableId key="path" value={row.path} />],
              ]}
            />
          </div>
        ),
        footer: (
          <Button variant="primary" size="sm" onClick={() => void confirmPicks([row.photo.id])}>
            确认进入精选库
          </Button>
        ),
      });
    },
    [confirmPicks, openInspector, slot],
  );

  const showDelete = useCallback(
    (row: MediaRow) => {
      openInspector({
        eyebrow: '删除申请',
        title: row.filename,
        subtitle: row.location,
        body: (
          <div className="stack-4">
            <SlotMediaPreview photo={row.photo} slot={slot} />
            <DefinitionList
              items={[
                ['上传人', row.uploader],
                ['删除理由', row.reason],
                ['申请时间', row.requestedAt],
                ['云盘路径', <CopyableId key="path" value={row.path} />],
              ]}
            />
          </div>
        ),
        footer: (
          <div className="row-2">
            <Button variant="secondary" size="sm" onClick={() => void reviewDelete(row, 'reject')}>
              驳回（保留照片）
            </Button>
            <Button variant="danger" size="sm" onClick={() => void reviewDelete(row, 'approve')}>
              通过并删除
            </Button>
          </div>
        ),
      });
    },
    [openInspector, reviewDelete, slot],
  );

  const pickColumns = useMemo<DataTableColumn<MediaRow>[]>(
    () => [
      { key: 'filename', label: '文件名', strong: true, render: (row) => <MediaName row={row} backfill={backfill} /> },
      { key: 'location', label: '归档位置' },
      { key: 'uploader', label: '上传人' },
      { key: 'size', label: '大小', sortable: false },
      { key: 'requestedAt', label: '申请时间', render: (row) => <span className="t-caption">{row.requestedAt}</span> },
    ],
    [backfill],
  );

  const deleteColumns = useMemo<DataTableColumn<MediaRow>[]>(
    () => [
      { key: 'filename', label: '文件名', strong: true, render: (row) => <MediaName row={row} backfill={backfill} /> },
      { key: 'location', label: '归档位置' },
      { key: 'uploader', label: '上传人' },
      { key: 'reason', label: '删除理由', sortable: false, render: (row) => <span className="t-secondary t-clamp-2">{row.reason}</span> },
      { key: 'requestedAt', label: '申请时间', render: (row) => <span className="t-caption">{row.requestedAt}</span> },
    ],
    [backfill],
  );

  return (
    <RegionShell<MediaQueuesPayload>
      region={region}
      errorTitle="影像审核队列无法加载"
      skeleton={
        <div className="stack-6">
          <SkeletonMetrics count={3} />
          <SkeletonRows count={5} />
        </div>
      }
    >
      {(payload) => (
        <div className="stack-6">
          {payload.picks.error ? (
            <ErrorState title="影像审核队列无法加载" error={payload.picks.error} onRetry={reload} />
          ) : (
            <div className="stack-4">
              <QueueBlockHead
                title="精选确认"
                badge={
                  <Badge icon={Star} tone={pickRows.length ? 'info' : 'neutral'}>
                    {`${pickRows.length} 张待确认`}
                  </Badge>
                }
                actions={
                  <Button variant="primary" icon={Check} disabled={!pickRows.length} onClick={() => void confirmPicks(pickRows.map((row) => row.id))}>
                    {`全部确认（${pickRows.length} 张）`}
                  </Button>
                }
              />
              <p className="t-caption t-faint">
                确认后照片会复制一份到精选库「南大红会精选图片库」，主库原件与路径保持不变。每批由上传人勾选 3-5 张。
              </p>
              {pickRows.length ? (
                <DataTable<MediaRow>
                  columns={pickColumns}
                  rows={pickRows}
                  getKey={(row) => row.id}
                  selectable
                  onSelectionChange={setSelected}
                  searchPlaceholder="搜索文件名或位置"
                  countLabel={(count) => `${count} 张待确认`}
                  onRowClick={showPick}
                  actions={
                    <Button variant="primary" size="sm" icon={Check} disabled={!selected.length} onClick={() => void confirmPicks(selected)}>
                      {`确认所选（${selected.length} 张）`}
                    </Button>
                  }
                />
              ) : (
                <EmptyState icon={Star} title="没有待确认的精选申请" description="成员在公众端勾选 3-5 张照片提交精选申请后，会出现在这里。" />
              )}
            </div>
          )}
          <Separator />
          {payload.deletes.error ? (
            <ErrorState title="影像审核队列无法加载" error={payload.deletes.error} onRetry={reload} />
          ) : (
            <div className="stack-4">
              <QueueBlockHead
                title="删除审核"
                badge={
                  <Badge icon={Trash2} tone={deleteRows.length ? 'warning' : 'neutral'}>
                    {`${deleteRows.length} 张待审核`}
                  </Badge>
                }
              />
              <p className="t-caption t-faint">成员提交删除申请后，照片不会立即消失。这里通过才真正从云盘删除，驳回则原样保留。</p>
              {deleteRows.length ? (
                <DataTable<MediaRow>
                  columns={deleteColumns}
                  rows={deleteRows}
                  getKey={(row) => row.id}
                  searchPlaceholder="搜索文件名或位置"
                  countLabel={(count) => `${count} 张待审核`}
                  onRowClick={showDelete}
                />
              ) : (
                <EmptyState icon={Trash2} title="没有待审核的删除申请" description="成员提交删除申请后会出现在这里，审核通过才真正删除文件。" />
              )}
            </div>
          )}
        </div>
      )}
    </RegionShell>
  );
}