'use client';

/**
 * 录入前核对 — port of volunteers.js:38-54 (`openHoursPreview`).
 *
 * The preview is a READ: the server re-reads the registration master table and
 * the two-way check-in links and writes nothing (`writes: false`). It is shown in
 * a Drawer, never in the grid, and the body is keyed by registration id so a
 * second row starts a fresh region instead of reusing the previous payload.
 *
 * Native reported a failed preview as a toast and left the operator with nothing
 * to retry; here the failure is an `ErrorState` with retry inside the drawer.
 * There is no draft to protect — nothing on this surface is editable.
 */
import { useCallback } from 'react';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { Drawer } from '@/components/ui/overlay';
import { SkeletonRows } from '@/components/ui/skeleton';
import { DefinitionList } from './activity-bits';
import { readHoursPreview, type HoursPreviewPayload, type VolunteerHoursRow } from './activity-api';

const LockIcon = CONSOLE_ICONS.lock;

function HoursPreviewBody({ row }: { row: VolunteerHoursRow }) {
  const load = useCallback(() => readHoursPreview([row.id]), [row.id]);
  const { data, error, refreshError, loading, loaded, reload } = useAsyncRegion<HoursPreviewPayload>({ load });

  if (loading && !loaded) return <SkeletonRows count={5} />;
  if (error) return <ErrorState title="时长预览失败" error={error} onRetry={() => void reload()} />;
  if (!data) return null;

  return (
    <div className="stack-4">
      <Notice tone={data.ready ? 'info' : 'warning'}>
        {data.ready ? '来源记录具备生成候选的必要字段，仍需人工核对。' : '来源记录未通过校验，请先处理阻塞项。'}
      </Notice>
      {data.items.map((item) =>
        item.ready ? (
          <DefinitionList
            key={item.registrationId}
            items={[
              ['活动', item.activity ?? '—'],
              ['姓名', item.name ?? '—'],
              ['学号', item.studentId ?? '—'],
              ['日期', item.date ?? '—'],
              ['时段', item.slot || '未填写'],
              ['岗位', item.position || '未填写'],
              ['候选时长', `${item.hours} 小时`],
            ]}
          />
        ) : (
          <Notice key={item.registrationId} tone="warning">
            {item.reason}
          </Notice>
        ),
      )}
      <Notice tone="neutral" icon={LockIcon}>
        请在活动中心录入活动时长。
      </Notice>
      {refreshError ? <ErrorState title="更新失败，已保留上次结果" error={refreshError} onRetry={() => void reload()} /> : null}
    </div>
  );
}

export function HoursPreviewDrawer({ row, onClose }: { row: VolunteerHoursRow | null; onClose: () => void }) {
  return (
    <Drawer
      open={Boolean(row)}
      eyebrow="志愿时长"
      title="录入前核对"
      width={560}
      description="依据活动报名总表和双向签到关联生成；本次预览不写入任何表。"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {row ? <HoursPreviewBody key={row.id} row={row} /> : null}
    </Drawer>
  );
}