'use client';

/**
 * Participation overview — two fully independent sources.
 *
 * Each source updates only the figures it owns; a failure suffixes its own
 * labels with ` · 暂未更新` and never touches the other source's items. The
 * first paint is `—` (not 0, not a skeleton number) and the numbers never
 * count up: operational figures must be correct immediately.
 */
import { CalendarDays, Armchair, UsersRound, Boxes } from 'lucide-react';
import { useAsyncRegion } from '@/components/ui/async-region';
import { request } from '@/lib/api';
import { activityPresentation, type PublicEvent } from '@njuredcross/shared/activity-presentation';

const icons = [CalendarDays, Armchair, UsersRound, Boxes];
const LABELS = ['正在开放报名的活动', '剩余名额', '累计报名人次', '可借用物资品类'];

interface EventsPayload {
  events: PublicEvent[];
}

interface OverviewStats {
  openSeats?: number;
  totalRegistrations?: number;
  inventoryCategories?: number;
}

interface OverviewPayload {
  stats?: OverviewStats;
}

function figureText(value: unknown): string {
  return value != null && Number.isFinite(Number(value)) ? String(Number(value)) : '—';
}

export function HomeImpact() {
  const catalog = useAsyncRegion<number>({
    load: async () => {
      const payload = await request<EventsPayload>('/api/public/events');
      const { blood, ordinary } = activityPresentation(payload.events.filter((event) => event.status === '报名中'));
      // Every blood shift collapses into one entry, however many are open.
      return ordinary.length + (blood.length ? 1 : 0);
    },
  });
  const overview = useAsyncRegion<OverviewStats>({
    load: async () => {
      const payload = await request<OverviewPayload>('/api/public/overview');
      if (!payload?.stats) throw new Error('参与概览响应缺少统计数据');
      return payload.stats;
    },
  });

  const catalogDone = catalog.started && !catalog.loading;
  const overviewDone = overview.started && !overview.loading;
  const catalogFailed = Boolean(catalog.error || catalog.refreshError);
  const overviewFailed = Boolean(overview.error || overview.refreshError);
  const stats = overview.data;

  const figures = [
    { label: LABELS[0], value: catalog.data, failed: catalogFailed },
    { label: LABELS[1], value: stats?.openSeats, failed: overviewFailed },
    { label: LABELS[2], value: stats?.totalRegistrations, failed: overviewFailed },
    { label: LABELS[3], value: stats?.inventoryCategories, failed: overviewFailed },
  ];

  return (
    <section className="home-impact" aria-label="参与概览" aria-busy={!catalogDone || !overviewDone}>
      {figures.map((figure, index) => {
        const Icon = icons[index];
        return (
          <div className="home-impact__item" key={figure.label}>
            <Icon aria-hidden />
            <b>{figureText(figure.value)}</b>
            <span>{figure.failed ? `${figure.label} · 暂未更新` : figure.label}</span>
          </div>
        );
      })}
    </section>
  );
}