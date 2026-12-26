'use client';

import { CalendarDays, Armchair, UsersRound, Boxes, RefreshCw } from 'lucide-react';
import { useAsyncRegion } from '@/components/ui/async-region';
import { request } from '@/lib/api';
import { PUBLIC_EVENTS, PUBLIC_STATS } from '@/lib/public-reads';
import { activityPresentation, type PublicEvent } from '@njuredcross/shared/activity-presentation';

const figures = [
  { key: 'openPrograms', label: '正在开放报名的活动', Icon: CalendarDays },
  { key: 'openSeats', label: '剩余名额', Icon: Armchair },
  { key: 'totalRegistrations', label: '累计报名人次', Icon: UsersRound },
  { key: 'inventoryCategories', label: '可借用物资品类', Icon: Boxes },
] as const;

type Stats = Partial<Record<(typeof figures)[number]['key'], number>>;

async function participation({ fresh }: { fresh: boolean }): Promise<Stats> {
  const { stats, partial } = await request<{ stats?: Stats; partial?: boolean }>(PUBLIC_STATS, { fresh });
  if (!stats) throw new Error('参与概览响应缺少统计数据');
  // During a staggered deploy an older API ignores view=stats. Its openEvents
  // counts individual blood shifts, whereas the portal counts the programme once.
  if (partial === undefined && stats.openPrograms === undefined) {
    const legacy = await request<{ events: PublicEvent[] }>(PUBLIC_EVENTS, { fresh }).catch(() => null);
    if (legacy?.events) {
      const { blood, ordinary } = activityPresentation(legacy.events.filter(event => event.status === '报名中'));
      return { ...stats, openPrograms: ordinary.length + Number(blood.length > 0) };
    }
  }
  return stats;
}

export function HomeImpact() {
  const overview = useAsyncRegion<Stats>({ load: participation });
  const settled = overview.started && !overview.loading;
  const failed = Boolean(overview.error || overview.refreshError);
  const incomplete = figures.some(({ key }) => !Number.isFinite(overview.data?.[key]));
  return (
    <section className="home-impact" aria-label="参与概览" aria-busy={!settled}>
      {figures.map(({ key, label, Icon }) => {
        const value = overview.data?.[key];
        const missing = !Number.isFinite(value);
        return (
          <div className="home-impact__item" key={key}>
            <Icon aria-hidden />
            <b>{missing ? '—' : value}</b>
            <span>{settled && (missing || failed) ? `${label} · 暂未更新` : label}</span>
          </div>
        );
      })}
      {settled && (failed || incomplete) && (
        <button className="home-impact__retry" type="button" onClick={() => void overview.reload()}>
          <RefreshCw aria-hidden size={16} />重新获取统计
        </button>
      )}
    </section>
  );
}
