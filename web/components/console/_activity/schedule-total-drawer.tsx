'use client';

/**
 * 项目总表只读抽屉 —— 原生 `console/pages/special-schedule-total.js`（15 行）。
 * D1-aux 独占；契约冻结在 `workspace-legacy-model.ts:157`（ScheduleTotalHandle）。
 *
 * 逐字保留：
 *  - `:8` 是 **Drawer 不是 Modal**（`openDrawer({title: 活动名称+' · 项目总表', width:1100})`）。
 *    只读预览用 Modal 也合规（NOTES §11.12），但原生选了 Drawer，这里不改选型。
 *  - `:7` 先画 `notice('正在读取项目总表…',{tone:'neutral'})` 再发请求 —— 不是骨架屏。
 *  - `:12` 九列表头与单元格投影顺序逐字；`serviceHours ?? '—'`、`archived?'已归档':'处理中'`。
 *  - `:13` 空 rows 时**追加**「暂无报名记录」，表格与计数行仍在。
 *  - 读取走冻结的 `legacy-api.ts:116 readScheduleTotal`（已含 `?fresh=true`），不自拼路径。
 *
 * 既定升级（spec §5.2）：原生 `catch` 只画一条 warning notice，用户没有重试入口；
 * 这里用冻结的 `ErrorState`（isOffline/isAuth/isForbidden/isRateLimited/status 分级）+ 重新加载。
 *
 * 只读预览，**不装草稿守卫**。body 由 OverlayHost 投影，不调用 useFlash（本抽屉也没有 toast）。
 */
import { useCallback, type ReactElement } from 'react';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { openDrawer } from '@/components/ui/overlay';
import { readScheduleTotal, type ScheduleTotalPayload } from './legacy-api';
import type { ServiceEvent } from './service-state';
import type { ScheduleTotalHandle } from './workspace-legacy-model';

/** 原生 :11 的九列，顺序即投影顺序。 */
const COLUMNS = ['日期', '时段', '岗位', '姓名', '学号', '报名状态', '时长状态', '服务时长', '归档状态'];

function ScheduleTotalBody({ eventId }: { eventId: string }): ReactElement | null {
  const load = useCallback(() => readScheduleTotal(eventId), [eventId]);
  const { data, error, loading, loaded, reload } = useAsyncRegion<ScheduleTotalPayload>({ load });

  if (loading && !loaded) {
    return (
      <div className="stack-3">
        <Notice tone="neutral">正在读取项目总表…</Notice>
      </div>
    );
  }
  if (error) {
    return <ErrorState title="项目总表读取失败，请刷新重试" error={error} onRetry={() => void reload()} />;
  }
  if (!data) return null;

  const rows = data.rows;
  return (
    <div className="stack-3">
      <p className="t-caption">{`${data.sessionCount} 个班次 · ${data.participantCount} 人 · ${rows.length} 条报名记录（含历史周次）`}</p>
      <div className="activity-registration-table registry-table">
        <table className="table">
          <thead>
            <tr>
              {COLUMNS.map((text) => (
                <th key={text} scope="col">
                  {text}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${row.date ?? ''}-${row.slot ?? ''}-${row.studentId ?? ''}-${index}`}>
                {[
                  row.date,
                  row.slot,
                  row.location,
                  row.name,
                  row.studentId,
                  row.status,
                  row.hoursStatus,
                  row.serviceHours ?? '—',
                  row.archived ? '已归档' : '处理中',
                ].map((value, cell) => (
                  <td key={COLUMNS[cell]}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length ? <Notice tone="neutral">暂无报名记录</Notice> : null}
    </div>
  );
}

/** 房屋 hook 形状（先例 `useAdminInformationDrawer`）；冻结签名 `open(event: ServiceEvent): void`。 */
export function useScheduleTotalDrawer(): ScheduleTotalHandle {
  const open = useCallback((event: ServiceEvent) => {
    openDrawer({
      title: `${event['活动名称']} · 项目总表`,
      width: 1100,
      body: <ScheduleTotalBody eventId={event._id} />,
    });
  }, []);

  return { open };
}