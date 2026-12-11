'use client';

/**
 * Two small presentational ports used by the service-record board.
 *
 * `region()` in native primitives.js is deliberately NOT a card: structure comes
 * from typography and a hairline rule (admin.css:346-349). The frozen `Panel`
 * primitive is a framed surface, so it is the wrong shape here; this component
 * reproduces the native region and leaves every inner primitive frozen.
 */
import type { ReactNode } from 'react';
import { activityRegion } from '@njuredcross/shared/activity-taxonomy';
import { cn } from '@/lib/cn';

export function ActivityRegion({
  label,
  title,
  description,
  actions,
  dense = false,
  children,
  className,
}: {
  label?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  dense?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('wsregion', dense && 'wsregion--dense', className)}>
      <div className="wsregion__head">
        <div className="wsregion__heading">
          {label ? <p className="t-label text-accent">{label}</p> : null}
          <h2 className="t-h3 text-ink">{title}</h2>
          {description ? <p className="t-secondary t-muted">{description}</p> : null}
        </div>
        {actions ? <div className="row-2 row-wrap">{actions}</div> : null}
      </div>
      <div className="wsregion__body">{children}</div>
    </section>
  );
}

/** definitionList() — primitives.js:854. Empty pairs are dropped, as in native. */
export function DefinitionList({ items }: { items: ([string, ReactNode] | null | undefined)[] }) {
  const rows = items.filter((item): item is [string, ReactNode] => Boolean(item));
  return (
    <dl className="dl">
      {rows.map(([term, description]) => (
        <div className="dl__row" key={term}>
          <dt className="t-caption t-muted">{term}</dt>
          <dd className="t-secondary">{description}</dd>
        </div>
      ))}
    </dl>
  );
}

/* --------------------------------------------------------------------------
   Region affordances — port of public/app/shared/activity-region-tag.js.
   The directory card and the pane heading both need them, so they live here
   rather than being duplicated per slice. Existing signatures above are frozen.
   -------------------------------------------------------------------------- */

/**
 * Anything the native helper accepts: a catalog event, a directory row, a draft.
 * No index signature — `ActivityRow` is a closed interface and must stay assignable.
 */
export interface RegionRecord {
  region?: string;
  content?: { region?: string };
  campus?: string;
  location?: string;
  center?: string;
  type?: string;
  activityCategory?: string;
  '活动地区'?: string;
  '校区'?: string;
  '地点'?: string;
  '组织类别'?: string;
  '活动类别'?: string;
  '报名页配置'?: string;
}

function settingsOf(record: RegionRecord): { region?: string; center?: string } {
  const raw = record['报名页配置'];
  if (!raw) return {};
  try {
    return (typeof raw === 'string' ? JSON.parse(raw) : raw) as { region?: string; center?: string };
  } catch {
    return {};
  }
}

/** Reads the same persisted region the portal uses, including legacy row fields. */
export function isSuzhouActivity(record: RegionRecord | string | null | undefined): boolean {
  const source: RegionRecord = record && typeof record === 'object' ? record : { region: String(record || '') };
  const settings = settingsOf(source);
  const explicit = source.content?.region ?? source.region ?? source['活动地区'] ?? settings.region;
  const value = String(explicit || '').trim();
  if (/苏州/.test(value)) return true;
  if (/南京/.test(value)) return false;
  return (
    activityRegion({
      region: value,
      campus: source.campus ?? source['校区'],
      location: source.location ?? source['地点'],
      center: source.center ?? source['组织类别'] ?? settings.center,
      type: source.type ?? source['活动类别'],
      activityCategory: source.activityCategory,
    }) === 'suzhou'
  );
}

/** activityRegionTag() — a Suzhou-only pill; Nanjing rows render nothing. */
export function ActivityRegionTag({ record }: { record?: RegionRecord | string | null }) {
  if (!isSuzhouActivity(record)) return null;
  return <span className="activity-region-tag">苏州</span>;
}

/**
 * activityRegionTitle() — keeps the region with the final two title characters
 * when a line wraps, so 「苏州」 never orphans onto its own line.
 */
export function ActivityRegionTitle({ name, record }: { name: string; record?: RegionRecord | string | null }) {
  const title = String(name || '');
  if (!isSuzhouActivity(record)) return <>{title}</>;
  const chars = Array.from(title);
  const tail = chars.splice(-2).join('');
  return (
    <span className="activity-region-title">
      {chars.join('')}
      <span className="activity-region-title__tail">
        {tail}
        <ActivityRegionTag record={record} />
      </span>
    </span>
  );
}