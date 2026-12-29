'use client';

import { RefreshCw } from 'lucide-react';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ApiError, request } from '@/lib/api';
import { PUBLIC_EVENTS, PUBLIC_STATS } from '@/lib/public-reads';
import { activityPresentation, type PublicEvent } from '@njuredcross/shared/activity-presentation';
import { ImpactStamp } from './impact-stamps';

const figures = [
  { key: 'openPrograms', label: '正在开放报名的活动', motif: 'calendar' },
  { key: 'openSeats', label: '剩余名额', motif: 'ticket' },
  { key: 'totalRegistrations', label: '累计报名人次', motif: 'volunteers' },
  { key: 'inventoryCategories', label: '可借用物资品类', motif: 'parcel' },
] as const;

const numberFormat = new Intl.NumberFormat('zh-CN', { useGrouping: true });

type Stats = Partial<Record<(typeof figures)[number]['key'], number>>;

// The legacy openEvents total counts each blood shift separately.
async function legacyOpenPrograms(fresh: boolean): Promise<number> {
  const { events } = await request<{ events: PublicEvent[] }>(PUBLIC_EVENTS, { fresh });
  const { blood, ordinary } = activityPresentation(events.filter(event => event.status === '报名中'));
  return ordinary.length + Number(blood.length > 0);
}

async function participation({ fresh }: { fresh: boolean }): Promise<Stats> {
  let overview;
  try {
    overview = await request<{ stats?: Stats; partial?: boolean }>(PUBLIC_STATS, { fresh });
  } catch (error) {
    // An old server rejects the entire overview if inventory exceeds its
    // row limit. The stats endpoint reports partial data or overview_unavailable.
    if (!(error instanceof ApiError) || error.status !== 503 || error.code !== 'incomplete_operational_data') throw error;
    return { openPrograms: await legacyOpenPrograms(fresh) };
  }
  const { stats, partial } = overview;
  if (!stats) throw new Error('参与概览响应缺少统计数据');
  // Older servers ignore view=stats. Keep their other totals if the catalogue fails.
  if (partial === undefined && stats.openPrograms === undefined) {
    const openPrograms = await legacyOpenPrograms(fresh).catch(() => undefined);
    if (openPrograms !== undefined) return { ...stats, openPrograms };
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
      {figures.map(({ key, label, motif }) => {
        const value = overview.data?.[key];
        const missing = value === undefined || !Number.isFinite(value);
        const count = missing ? '—' : numberFormat.format(value);
        return (
          <div className="home-impact__item" key={key}>
            <ImpactStamp motif={motif} />
            <b data-long={count.length > 6 || undefined}>{count}</b>
            <span>{label}{settled && (missing || failed) && <small> · 暂未更新</small>}</span>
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
