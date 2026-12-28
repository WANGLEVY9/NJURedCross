'use client';

/**
 * ErrorState — frozen contract: the cause line is derived from the error class
 * in a fixed priority order (offline → auth → forbidden → rate-limited → 5xx →
 * generic), the message line hides server detail for 5xx, and retry/back are
 * real buttons. Strings are copied verbatim from primitives.js so support and
 * telemetry see one vocabulary.
 */
import { AlertTriangle, ChevronLeft, RefreshCw } from 'lucide-react';
import type { ErrorLike } from '@/lib/api';
import { Button } from './button';

export function errorCause(error: ErrorLike | null | undefined): string {
  if (error?.isOffline) return '浏览器与平台服务之间的连接中断。';
  if (error?.isAuth) return '登录会话已过期，需要重新登录。';
  if (error?.isForbidden) return '当前账号没有访问该数据的权限。';
  if (error?.isRateLimited) return '操作较频繁，请稍后重试。';
  if ((error?.status ?? 0) >= 500) return '暂时无法加载，请稍后重试。';
  return '请稍后重试。';
}

export interface ErrorStateProps {
  title?: string;
  error?: ErrorLike | null;
  onRetry?: () => void;
  onBack?: () => void;
  hint?: string;
  className?: string;
}

export function ErrorState({ title = '这个区域暂时无法显示', error = null, onRetry, onBack, hint = '', className }: ErrorStateProps) {
  const serverError = (error?.status ?? 0) >= 500;
  const message = serverError ? '暂时无法加载，请稍后重试。' : error?.message || '请稍后重试。';
  return (
    <div
      role="alert"
      data-slot="error-state"
      className={className ?? 'flex flex-col items-start gap-3 rounded-lg border border-error/30 bg-error-soft/50 p-5'}
    >
      <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-error-soft text-error">
        <AlertTriangle className="size-5" />
      </span>
      <div className="flex flex-col gap-1">
        <h3 className="t-h3 text-ink">{title}</h3>
        <p className="t-secondary text-ink-secondary">{message}</p>
        <p className="t-caption t-muted">{hint || errorCause(error)}</p>
      </div>
      {onRetry || onBack ? (
        <div className="flex flex-wrap items-center gap-2">
          {onRetry ? (
            <Button variant="primary" icon={RefreshCw} onClick={onRetry}>
              重新加载
            </Button>
          ) : null}
          {onBack ? (
            <Button variant="ghost" icon={ChevronLeft} onClick={onBack}>
              返回
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}