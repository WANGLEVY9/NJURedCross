'use client';

/**
 * 宣传管理 · 域内小件（pipeline 独占实现，queues / showcase 只 import）
 *
 * SPEC §1.5 + §6.2 的冻结层。原生 `ui/primitives.js` 的 `copyableCode` 在
 * `components/ui` 里没有对应原语，这里实现一次；`DefinitionList` 与
 * `useBlobDownload` 不重造，跨域 import（已有先例：_materials/bits.tsx）。
 *
 * 视觉全部由 app/styles/console-outreach.css 承担；动态数值走 CSSOM
 * （`setCssVars` / `useCssVars`），不写 `style={{…}}`（CSP `style-src 'self'`）。
 */
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Copy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { ConsoleFlash } from '@/components/console/flash';
import { ApiError, type ErrorLike } from '@/lib/api';
import { cn } from '@/lib/cn';
import { BOARD_COLUMNS, DELIVERY_FALLBACK, DELIVERY_LABELS, type BoardColumn, type OutreachCampaign } from './model';

/* 跨域复用：不重造 ------------------------------------------------------- */
export { DefinitionList } from '@/components/console/_activity/activity-bits';
export { useBlobDownload, type BlobDownload } from '@/components/console/_reimbursements/ledger/download';

/* 缩略图回填：实现在 pipeline/thumb-backfill.tsx，queues 从这里取（SPEC §3） */
export {
  MediaPreview,
  MediaThumb,
  useThumbBackfill,
  type ThumbBackfill,
} from './pipeline/thumb-backfill';

/* --------------------------------------------------------------------------
   Flash 中继
   -------------------------------------------------------------------------- */

export type OutreachFlash = ConsoleFlash;
export type OutreachNotify = (flash: OutreachFlash) => void;

/**
 * OverlayHost 挂在 root layout（ConsoleShell 之外），抽屉 body 与窄屏 inspector
 * 里的组件拿不到 FlashProvider —— `useFlash()` 会直接抛错。壳层在页面树里绑定
 * 一次 notify，浮层内的小件通过中继发 flash（先例：_materials/bits.tsx:37-52）。
 *
 * 这里只存一个函数指针，不存任何草稿/业务数据：refreshToken 重挂载时页面会重新
 * 绑定，符合「草稿不得放模块级可变状态」的约束。
 */
let flashRelay: OutreachNotify | null = null;

export function bindOutreachFlash(notify: OutreachNotify | null): void {
  flashRelay = notify;
}

export function notifyOutreach(flash: OutreachFlash): void {
  flashRelay?.(flash);
}

/**
 * SPEC §5.2 —— 写操作失败的统一口径。
 * `ApiError` 是服务端明确拒绝（400/409/422…），属于可预期的业务反馈 → warning；
 * 其余（网络断开、超时、意外异常）→ error。两种都保留用户已填写的内容。
 */
export function reportWriteFailure(notify: OutreachNotify, error: unknown, title: string): void {
  if (error instanceof ApiError) {
    notify({ tone: 'warning', title, message: error.message });
    return;
  }
  notify({ tone: 'error', title, message: (error as ErrorLike)?.message || '请稍后重试。' });
}

/* --------------------------------------------------------------------------
   DeliveryBadge —— outreach.js:325-328
   -------------------------------------------------------------------------- */

export function DeliveryBadge({ status }: { status?: string | null }) {
  const [label, tone] = (status ? DELIVERY_LABELS[status] : undefined) ?? DELIVERY_FALLBACK;
  return <Badge tone={tone}>{label}</Badge>;
}

/* --------------------------------------------------------------------------
   StageBadge / stageOf —— outreach.js:43-50 + :1191
   -------------------------------------------------------------------------- */

/** 看板阶段口径：以真实审核链状态优先，回落原生 status（D1/D6）。 */
export function stageOf(item: OutreachCampaign): BoardColumn | undefined {
  return BOARD_COLUMNS.find((column) => column.match(item));
}

export function StageBadge({ item }: { item: OutreachCampaign }) {
  const stage = stageOf(item);
  return <Badge tone={stage?.tone ?? 'neutral'}>{stage?.label || item.status}</Badge>;
}

/* --------------------------------------------------------------------------
   CopyableId —— primitives.js:872 copyableCode
   -------------------------------------------------------------------------- */

export function CopyableId({ value, label = '复制' }: { value: string; label?: string }) {
  const codeRef = useRef<HTMLElement | null>(null);
  const [status, setStatus] = useState('');
  const text = String(value ?? '');

  const selectText = useCallback(() => {
    const node = codeRef.current;
    const selection = typeof window === 'undefined' ? null : window.getSelection();
    if (!node || !selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  }, []);

  const copy = useCallback(async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setStatus(`已复制到剪贴板 ${text}`);
      notifyOutreach({ tone: 'success', title: '已复制到剪贴板', message: text });
    } catch {
      // 剪贴板被拒时把文本选中，用户仍可 ⌘C —— 不是静默失败。
      selectText();
      setStatus('无法访问剪贴板，请手动选择文本后复制。');
      notifyOutreach({ tone: 'warning', title: '无法访问剪贴板', message: '请手动选择文本后复制。' });
    }
  }, [selectText, text]);

  return (
    <span className="row-2 outreach-copy">
      <button type="button" className="row-2 outreach-copy__btn" onClick={copy} title={label} aria-label={`${label} ${text}`}>
        <code className="t-data" ref={codeRef}>
          {text}
        </code>
        <Copy aria-hidden className="ico ico--sm t-faint" />
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {status}
      </span>
    </span>
  );
}

/* --------------------------------------------------------------------------
   RegionShell —— SPEC §6.2 冻结组件
   -------------------------------------------------------------------------- */

/**
 * `AsyncRegion` 自己持有 controller，无法让两个 tab 共用一次读取（D8/D19）。
 * 这里把 `async-region.tsx:111-119` 的四分支渲染原样搬出来，接受外部 controller：
 * 骨架只在首次成功前出现；刷新失败保留数据并在下方追加独立重试；致命错误或
 * 401/403 清空区域。dispatcher 持有 overview / claims 各一个 region，
 * board+tasks、wishlist+claims 分别共用。
 */
export function RegionShell<T>({
  region,
  errorTitle = '这个区域无法加载',
  skeleton,
  children,
  className,
}: {
  region: AsyncRegionController<T>;
  errorTitle?: string;
  skeleton?: ReactNode;
  children: (data: T, context: { reload: () => Promise<void>; redraw: () => void }) => ReactNode;
  className?: string;
}): ReactNode {
  return (
    <div className={cn('flex flex-col gap-3', className)} aria-busy={region.loading || undefined} data-slot="region">
      {region.loading && !region.loaded ? (skeleton ?? <SkeletonRows count={4} />) : null}
      {region.data !== undefined ? children(region.data, { reload: region.reload, redraw: region.redraw }) : null}
      {region.error ? <ErrorState title={errorTitle} error={region.error} onRetry={region.reload} /> : null}
      {region.refreshError ? (
        <div data-slot="region-refresh-error">
          <ErrorState title={errorTitle} error={region.refreshError} onRetry={region.reload} />
        </div>
      ) : null}
    </div>
  );
}