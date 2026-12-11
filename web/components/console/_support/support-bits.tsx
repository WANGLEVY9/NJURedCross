'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { cn } from '@/lib/cn';
import { timeBrowserPhase } from '@/lib/telemetry';
import type { ApiError } from '@/lib/api';
import type { ConsoleFlash } from '../flash';

export function useSupportPaint(): void {
  const route = usePathname();
  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);
}

export function SupportRegion<T>({
  region,
  errorTitle,
  skeleton,
  children,
  className,
}: {
  region: AsyncRegionController<T>;
  errorTitle: string;
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-4', className)} aria-busy={region.loading || undefined} data-slot="region">
      {region.loading && !region.loaded ? (skeleton ?? <SkeletonRows count={4} />) : null}
      {region.data !== undefined ? children(region.data) : null}
      {region.error ? <ErrorState title={errorTitle} error={region.error} onRetry={region.reload} /> : null}
      {region.refreshError ? (
        <div data-slot="region-refresh-error">
          <ErrorState title={errorTitle} error={region.refreshError} onRetry={region.reload} />
        </div>
      ) : null}
    </div>
  );
}

/** Native `reportError(error, title)` — offline gets its own headline. */
export function supportFailure(error: unknown, title: string): ConsoleFlash {
  const failure = error as ApiError;
  return {
    tone: 'error',
    title: failure?.isOffline ? '网络连接中断' : title,
    message: failure?.message || '请稍后重试，或联系平台管理员。',
  };
}