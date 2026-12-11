import { cn } from '@/lib/cn';

/** Skeleton family — structure first, data second (never a spinner wall). */
export function Skeleton({ className, variant = 'line' }: { className?: string; variant?: 'line' | 'text' | 'num' | 'circle' | 'avatar' | 'block' }) {
  return <span aria-hidden data-slot="skeleton" className={cn('sk', `sk--${variant}`, className)} />;
}

export function SkeletonLine({ width = 'w-70', className }: { width?: 'w-40' | 'w-55' | 'w-70' | 'w-85'; className?: string }) {
  return <Skeleton variant="line" className={cn(`sk-${width}`, className)} />;
}

export function SkeletonMetrics({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-label="正在加载指标" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-lg border border-line bg-surface-raised p-4">
          <SkeletonLine width="w-40" />
          <Skeleton variant="num" className="mt-3" />
          <SkeletonLine width="w-55" className="mt-3" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <div role="status" aria-label="正在加载列表" className="divide-y divide-line rounded-lg border border-line bg-surface-raised">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-4 py-3">
          <Skeleton variant="avatar" />
          <div className="flex-1">
            <SkeletonLine width={index % 2 ? 'w-55' : 'w-70'} />
            <SkeletonLine width="w-40" className="mt-2" />
          </div>
          <Skeleton variant="text" className="w-16" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <Skeleton variant="block" className={cn('block w-full', className)} />;
}