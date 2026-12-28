'use client';

/**
 * Port of `public/app/shared/position-roster.js` (27 lines).
 *
 * Private data stays in this lazy, authenticated region and never enters a
 * public activity projection. The disclosure keeps native's `expanded` set so a
 * reload of the shift list does not collapse an open roster; `ensureLoaded()`
 * still fires only on the first open.
 */
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAsyncRegion } from '@/components/ui/async-region';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { shellIcon } from '@/components/shell/icons';
import { request } from '@/lib/api';
import { DefinitionList } from './activity-bits';

const UsersIcon = shellIcon('users');
const ChevronDownIcon = shellIcon('chevronDown');
const RefreshIcon = shellIcon('refresh');

interface RosterPosition {
  position: string;
  status: string;
  profile?: Record<string, string>;
}

interface RosterPayload {
  positions: RosterPosition[];
}

/** Native `expandedRosters` — survives a region redraw, per event id. */
const expanded = new Set<string>();

export function PositionRoster({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(() => expanded.has(eventId));
  const region = useAsyncRegion<RosterPayload>({
    lazy: true,
    load: () => request<RosterPayload>(`/api/volunteer/workflow/events/${encodeURIComponent(eventId)}/positions`),
  });
  return (
    <details
      className="participation-action position-roster"
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        setOpen(next);
        if (next) {
          expanded.add(eventId);
          region.ensureLoaded();
        } else {
          expanded.delete(eventId);
        }
      }}
    >
      <summary>
        <span className="participation-action__icon">
          <UsersIcon className="ico" aria-hidden />
        </span>
        <span className="participation-action__label">
          <b>查看报名志愿者</b>
          <span>查看各名额的报名状态与志愿者资料</span>
        </span>
        <ChevronDownIcon className="ico participation-action__chevron" aria-hidden />
      </summary>
      <div className="participation-action__body">
        <div className="flex flex-col gap-3" aria-busy={region.loading || undefined} data-slot="region">
          {region.loading && !region.loaded ? <SkeletonRows count={4} /> : null}
          {region.data ? (
            <div className="stack-4">
              <div className="row-between">
                <span className="t-caption">{`共 ${region.data.positions.length} 个名额`}</span>
                <Button variant="ghost" size="sm" icon={RefreshIcon} onClick={() => void region.reload()}>
                  刷新名单
                </Button>
              </div>
              {region.data.positions.length ? (
                <div className="position-roster__list">
                  {region.data.positions.map((position) => {
                    const fields = Object.entries(position.profile || {}).filter(([, value]) => value);
                    return (
                      <article className="position-roster__person stack-3" key={position.position}>
                        <div className="row-between row-wrap">
                          <b>{`名额 ${position.position}`}</b>
                          <Badge tone={position.status === '可报名' ? 'neutral' : 'accent'}>{position.status}</Badge>
                        </div>
                        {fields.length ? (
                          <DefinitionList rows={fields} />
                        ) : (
                          <p className="t-caption">
                            {position.status === '可报名' ? '暂无报名志愿者' : '报名资料尚未同步'}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <EmptyState title="暂无名额信息" />
              )}
            </div>
          ) : null}
          {region.error ? (
            <ErrorState title="报名名单暂时无法加载" error={region.error} onRetry={() => void region.reload()} />
          ) : null}
          {region.refreshError ? (
            <div data-slot="region-refresh-error">
              <ErrorState
                title="报名名单暂时无法加载"
                error={region.refreshError}
                onRetry={() => void region.reload()}
              />
            </div>
          ) : null}
        </div>
      </div>
    </details>
  );
}