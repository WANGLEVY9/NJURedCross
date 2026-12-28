'use client';

/**
 * 物资中心 · 域内小件（S1 独占，冻结）
 *
 * 原生 ui/primitives.js 的 receipt / copyableCode / impactPreview / barTrack
 * 在 components/ui 里没有对应原语，这里实现一次，S2/S3 只 import。
 * DefinitionList 不重造：从 _activity/activity-bits 跨域 import（已有先例）。
 *
 * 视觉全部由 console-materials.css 的 .mt-* 规则承担；动态数值走 CSSOM
 * （useCssVars），不写 style={{…}}（CSP style-src 'self'）。
 */
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams, type ReadonlyURLSearchParams } from 'next/navigation';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { timeBrowserPhase } from '@/lib/telemetry';
import { useCssVars } from '@/lib/use-css-vars';
import { cn } from '@/lib/cn';
import { applicationStatusTone } from './model';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const CopyIcon = CONSOLE_ICONS.copy ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;

/* --------------------------------------------------------------------------
   Flash 中继
   -------------------------------------------------------------------------- */

export interface MaterialsFlash {
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'error';
  title: string;
  message?: string;
}

/**
 * OverlayHost 挂在 root layout（ConsoleShell 之外），抽屉 body 里的组件拿不到
 * FlashProvider；inspector 在窄屏也走 Drawer。壳层在页面树里绑定一次 notify，
 * 域内小件通过中继发 flash，避免 useFlash 在 provider 外抛错。
 */
let flashRelay: ((flash: MaterialsFlash) => void) | null = null;

export function bindMaterialsFlash(notify: ((flash: MaterialsFlash) => void) | null): void {
  flashRelay = notify;
}

export function notifyMaterials(flash: MaterialsFlash): void {
  flashRelay?.(flash);
}

/* --------------------------------------------------------------------------
   Receipt —— primitives.js:806
   -------------------------------------------------------------------------- */

export function Receipt({
  title,
  rows = [],
  actions,
  className,
}: {
  title: string;
  rows?: [string, ReactNode][];
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mt-receipt', className)} data-slot="receipt">
      <div className="row-2">
        <CheckIcon aria-hidden className="size-4 text-success" />
        <b className="t-title">{title}</b>
      </div>
      <dl className="mt-receipt__rows">
        {rows.map(([term, description]) => (
          <div className="mt-receipt__row" key={term}>
            <dt className="t-caption t-muted">{term}</dt>
            <dd className="t-secondary">{description}</dd>
          </div>
        ))}
      </dl>
      {actions ? <div className="row-2 row-wrap">{actions}</div> : null}
    </div>
  );
}

/* --------------------------------------------------------------------------
   CopyableCode —— primitives.js:872，D9：必须 await 剪贴板并给出成功/失败反馈
   -------------------------------------------------------------------------- */

export function CopyableCode({ value, className }: { value: string; className?: string }) {
  const codeRef = useRef<HTMLElement | null>(null);
  const [status, setStatus] = useState<string>('');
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
      setStatus(`已复制资产编码 ${text}`);
      notifyMaterials({ tone: 'success', title: '已复制资产编码', message: text });
    } catch {
      selectText();
      setStatus(`复制失败，请手动选择编码 ${text}`);
      notifyMaterials({ tone: 'warning', title: '复制失败，请手动选择编码', message: text });
    }
  }, [selectText, text]);

  return (
    <span className={cn('mt-code-wrap', className)}>
      <button type="button" className="mt-code" onClick={copy} title="复制" aria-label={`复制资产编码 ${text}`}>
        <code className="t-data" ref={codeRef}>{text}</code>
        <CopyIcon aria-hidden className="size-3.5 t-faint" />
      </button>
      <span className="sr-only" role="status" aria-live="polite">{status}</span>
    </span>
  );
}

/* --------------------------------------------------------------------------
   ImpactPreview —— primitives.js:794
   -------------------------------------------------------------------------- */

export function ImpactPreview({
  label,
  from,
  to,
  unit = '',
  className,
}: {
  label: string;
  from: number | string;
  to: number | string;
  unit?: string;
  className?: string;
}) {
  return (
    <div className={cn('mt-impact', className)} data-slot="impact">
      <span className="t-caption t-muted">{label}</span>
      <span className="flex-1" />
      <span className="mt-impact__from t-data">{`${from}${unit}`}</span>
      <ArrowRightIcon aria-hidden className="size-3.5 mt-impact__arrow" />
      <span className="mt-impact__to t-data">{`${to}${unit}`}</span>
    </div>
  );
}

/* --------------------------------------------------------------------------
   BarTrack —— primitives.js:820，颜色只取 warning / success / error
   -------------------------------------------------------------------------- */

export interface BarSegment {
  label: string;
  value: number;
  color?: string;
}

function BarPiece({ ratio, color }: { ratio: number; color: string }) {
  const ref = useCssVars<HTMLSpanElement>({ '--w': `${ratio}%`, '--c': color });
  return <span ref={ref} className="mt-bar__piece" />;
}

export function BarTrack({ segments, className }: { segments: BarSegment[]; className?: string }) {
  const total = segments.reduce((sum, segment) => sum + (Number(segment.value) || 0), 0) || 1;
  return (
    <div
      className={cn('mt-bar', className)}
      role="img"
      aria-label={segments.map((segment) => `${segment.label} ${segment.value}`).join('，')}
      data-slot="bar-track"
    >
      {segments.map((segment) => (
        <BarPiece
          key={segment.label}
          ratio={((Number(segment.value) || 0) / total) * 100}
          color={segment.color || 'var(--accent)'}
        />
      ))}
    </div>
  );
}

/* --------------------------------------------------------------------------
   申请状态 —— materials-preview.js:27-32（S2 直接 import）
   -------------------------------------------------------------------------- */

export function ApplicationStatus({ status, className }: { status: string; className?: string }) {
  const { tone, className: pendingClass } = applicationStatusTone(status);
  return <StatusIndicator label={status} tone={tone} className={cn(pendingClass, className)} />;
}

/* --------------------------------------------------------------------------
   URL 可寻址状态（spec §0.3）
   -------------------------------------------------------------------------- */

/**
 * 四个 tab 与三个筛选都进 URL：router.replace 保留其它参数，
 * 只有 URL 变化包 timeBrowserPhase(pathname,'navigation',…)。
 * request() 自己上报 api phase，这里绝不再包一层。
 */
export function useMaterialsQuery(): {
  searchParams: ReadonlyURLSearchParams;
  write: (mutate: (params: URLSearchParams) => void) => void;
} {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const write = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const query = params.toString();
      const href = query ? `${pathname}?${query}` : pathname;
      void timeBrowserPhase(pathname, 'navigation', () => {
        router.replace(href, { scroll: false });
      });
    },
    [pathname, router, searchParams],
  );

  return { searchParams, write };
}