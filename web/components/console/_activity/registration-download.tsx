'use client';

/**
 * 报名信息表下载 —— 原生 `console/pages/registration-download.js`（14 行）。
 *
 * blob 一律来自 `roster-api.downloadRegistrationExport`（`requestBlob` 已发一条
 * `binary` 遥测），object URL 生命周期交给 `useRosterDownload`，所以卸载时不会泄漏。
 * 文件名逐字保留原生的 `${活动名称}-报名信息表.xlsx`（原生不读 Content-Disposition）。
 *
 * 排班场次的「选择导出周次」原生走 `pages/schedule-export-weeks.js`（页面模块，
 * 不可转发），且它要读 `schedule-total`——该端点不在本切片的 roster-api 里。
 * 这里留出 `selectWeeks` 注入位：排班切片落地后传入即可恢复完整语义；未注入时
 * 明确告知而不是静默下载错误的周次范围。
 */
import { useState, type ReactElement } from 'react';
import type { LucideIcon } from 'lucide-react';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import { useFlash } from '@/components/console/flash';
import { DownloadButton } from '@/components/console/download-button';
import type { ApiError } from '@/lib/api';
import type { CatalogEvent } from './workspace-model';
import { downloadRegistrationExport, textOf, useRosterDownload } from './roster-api';

export interface RegistrationDownloadButtonProps {
  event: CatalogEvent;
  canDownload?: () => boolean;
  onBusy?: (busy: boolean) => void;
  /** 原生 selectExportWeeks(event)：null 表示用户取消，取消即不下载。 */
  selectWeeks?: (event: CatalogEvent) => Promise<string[] | null>;
  variant?: 'secondary' | 'ghost';
  size?: 'sm' | 'md';
  icon?: LucideIcon;
}

export function RegistrationDownloadButton({
  event,
  canDownload = () => true,
  onBusy = () => {},
  selectWeeks,
  variant = 'secondary',
  size = 'md',
  icon,
}: RegistrationDownloadButtonProps): ReactElement {
  const { notify } = useFlash();
  const download = useRosterDownload();
  const [busy, setBusy] = useState(false);

  const run = async (signal: AbortSignal) => {
    if (busy || !canDownload()) return;
    setBusy(true);
    onBusy(true);
    try {
      let weeks: string[] | undefined;
      if (scheduledSession(event)) {
        if (!selectWeeks) {
          notify({ tone: 'warning', title: '排班场次请先选择导出周次', message: '周次选择尚未接入，暂不能下载整份报名信息表。' });
          return;
        }
        const picked = await selectWeeks(event);
        if (picked === null) return;
        weeks = picked;
      }
      const { blob } = await downloadRegistrationExport(event._id, weeks, signal);
      download(blob, `${textOf(event['活动名称'])}-报名信息表.xlsx`);
    } catch (error) {
      if (signal.aborted) return;
      notify({
        tone: 'error',
        title: (error as ApiError)?.isOffline ? '网络连接中断' : '报名信息表下载失败',
        message: (error as Error)?.message || '请稍后重试，或联系平台管理员。',
      });
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  return (
    <DownloadButton variant={variant} size={size} icon={icon} loading={busy} disabled={!canDownload()} onDownload={run}>
      下载报名信息表
    </DownloadButton>
  );
}