'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { taskTarget } from '@njuredcross/shared/task-route';
import { timeBrowserPhase } from '@/lib/telemetry';
import { useFlash } from './flash';

/**
 * A link belongs to a navigation, not to the lifetime of a mounted panel.
 * Consume it in the current history entry once the relevant list is available.
 * Reading the live URL also prevents a second effect or a late response from
 * reopening a drawer or overwriting a newer navigation.
 */
export function useConsoleRecordLink(
  key: string | null,
  other: string,
  ready: boolean,
  open: (id: string) => void,
  tab?: string,
): void {
  const path = usePathname();
  const search = useSearchParams();
  const { notify } = useFlash();

  useEffect(() => {
    if (!ready || !key || !search.has(key)) return;
    const url = new URL(window.location.href);
    if (url.pathname !== path || url.searchParams.toString() !== search.toString()) return;
    const target = taskTarget(url.searchParams, [key, other]);
    if (!target) return;
    url.searchParams.delete(key);
    url.searchParams.delete(other);
    if (tab && target.kind === key) url.searchParams.set('tab', tab);
    void timeBrowserPhase(path, 'navigation', () => {
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    });
    if (target.kind === key) open(target.id);
    else notify({ tone: 'warning', title: '无法定位待办', message: '链接中的目标信息无效，请从列表选择记录。' });
  }, [key, other, notify, open, path, ready, search, tab]);
}
