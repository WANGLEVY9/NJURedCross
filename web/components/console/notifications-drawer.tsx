'use client';

/**
 * Notification centre — port of `public/app/console/shell.js:420-485`.
 * Drawer (not Modal): it is a reading surface, and NOTES.md §3 reserves Modal
 * for irreversible confirmations.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useConsoleChrome } from './chrome';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Drawer } from '@/components/ui/overlay';
import { Queue, QueueRow } from '@/components/ui/queue';
import { SkeletonRows } from '@/components/ui/skeleton';
import { leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { priorityLabel } from '@njuredcross/shared/format';
import { taskRoute } from '@njuredcross/shared/task-route';
import { CONSOLE_ICONS } from './icons';
import { isConsoleMigrated } from './routes';
import { readNotifications, type TodoItem, type TodoPayload } from './todos';

const PRIORITY_TONE = { high: 'error', medium: 'warning', low: 'info' } as const;
const ArrowRight = CONSOLE_ICONS.arrowRight;
const RefreshIcon = CONSOLE_ICONS.refresh;
const CheckIcon = CONSOLE_ICONS.check;

export function NotificationsDrawer({
  open,
  onOpenChange,
  route,
  onPayload,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route: string;
  onPayload?: (payload: TodoPayload) => void;
}) {
  const router = useRouter();
  const { runAfterLeave } = useConsoleChrome();
  const force = useRef(false);

  const load = useCallback(
    ({ fresh }: { fresh: boolean }) => {
      const bypass = fresh || force.current;
      force.current = false;
      return readNotifications({ fresh: bypass });
    },
    [],
  );

  const region = useAsyncRegion<TodoPayload>({ load, lazy: !open });

  const reload = useCallback(
    (fresh: boolean) => {
      force.current = fresh;
      return region.reload();
    },
    [region],
  );

  // The shell's rail counts read the same projection; keep them in step.
  useEffect(() => {
    if (region.data) onPayload?.(region.data);
  }, [region.data, onPayload]);

  const go = useCallback(
    (item: TodoItem) => {
      const target = taskRoute(item);
      onOpenChange(false);
      if (!target) return;
      void timeBrowserPhase(route, 'navigation', () => {
        if (isConsoleMigrated(target)) runAfterLeave(() => router.push(target));
        else leaveTo(target);
      });
    },
    [onOpenChange, route, router, runAfterLeave],
  );

  const payload = region.data ?? null;

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      eyebrow="通知中心"
      title="待办与风险"
      description="按优先级汇总全部模块的待处理事项"
      width={520}
      footer={
        <>
          <Button variant="ghost" icon={RefreshIcon} onClick={() => void reload(true)}>
            重新统计
          </Button>
          <span className="flex-1" />
          <Button
            variant="primary"
            iconAfter={ArrowRight}
            onClick={() => {
              onOpenChange(false);
              void timeBrowserPhase(route, 'navigation', () => {
                if (isConsoleMigrated('/console/overview')) runAfterLeave(() => router.push('/console/overview'));
                else leaveTo('/console/overview');
              });
            }}
          >
            前往总览
          </Button>
        </>
      }
    >
      <div className="stack-3" aria-busy={region.loading || undefined}>
        {region.loading && !region.loaded ? <SkeletonRows count={5} /> : null}
        {payload ? (
          payload.items.length ? (
            <>
              <div className="row-2 row-wrap">
                <Badge tone="error">高优先级 {payload.stats.high}</Badge>
                <Badge tone="warning">需处理 {payload.stats.medium}</Badge>
                <Badge tone="info">可稍后 {payload.stats.low}</Badge>
              </div>
              <Queue>
                {payload.items.map((item, index) => (
                  <QueueRow
                    key={`${item.view}:${item.title}:${index}`}
                    type={item.type ?? ''}
                    title={item.title}
                    detail={item.detail}
                    priority={item.priority ?? 'low'}
                    meta={<Badge tone={PRIORITY_TONE[item.priority ?? 'low']}>{priorityLabel(item.priority)}</Badge>}
                    action={
                      <Button variant="secondary" size="sm" iconAfter={ArrowRight} onClick={() => go(item)}>
                        处理
                      </Button>
                    }
                  />
                ))}
              </Queue>
            </>
          ) : (
            <EmptyState
              icon={CheckIcon}
              title="当前没有待办事项"
              description="物资、活动、志愿时长与内容审核都没有需要立即处理的任务。新的待办出现时会在这里提示。"
            />
          )
        ) : null}
        {region.error ? <ErrorState title="待办统计无法加载" error={region.error} onRetry={() => void reload(true)} /> : null}
        {region.refreshError ? (
          <div data-slot="region-refresh-error">
            <ErrorState title="待办统计无法加载" error={region.refreshError} onRetry={() => void reload(true)} />
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}