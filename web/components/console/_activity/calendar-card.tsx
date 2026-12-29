'use client';

/**
 * One calendar card — port of activity-calendar.js:15-19.
 *
 * A card that stands for two or more source records must not navigate: it opens
 * a Drawer listing them (native `preventDefault` + `openDrawer`). A single-record
 * card navigates to the activity workspace through `ConsoleLink`, so the link
 * stays a full document load until `/console/events` is registered as migrated.
 *
 * Category colour comes from `data-category` → tokens.css `--category-label-*`;
 * nothing is coloured inline (CSP `style-src 'self'`).
 */
import type { MouseEvent } from 'react';
import { ConsoleLink } from '@/components/console/console-link';
import { openDrawer } from '@/components/ui/overlay';
import { cn } from '@/lib/cn';
import type { CalendarEntry } from '@njuredcross/shared/activity-calendar';
import { rowsClass } from './calendar-packing';

export type CalendarItem = CalendarEntry & { items?: CalendarEntry[] };

/** native statusLabel: 「可发布」 reads as 「待发布」, an empty status is not hidden. */
function statusLabel(value: string): string {
  return value === '可发布' ? '待发布' : value || '状态待核对';
}

export function calendarCardStatus(item: CalendarItem): string {
  const source = item.items?.length ? item.items : [item];
  return [...new Set(source.map((entry) => statusLabel(entry.status)))].join(' · ');
}

function uniqueRecords(item: CalendarItem): CalendarEntry[] {
  return [...new Map((item.items ?? []).map((entry) => [entry.id, entry])).values()];
}

export function CalendarCard({
  item,
  packKey,
  rows,
  className,
  ariaLabel,
}: {
  item: CalendarItem;
  packKey?: string;
  rows?: number;
  className?: string;
  ariaLabel?: string;
}) {
  const records = uniqueRecords(item);
  const status = calendarCardStatus(item);
  const href = `/console/events?event=${encodeURIComponent(item.id)}`;

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (records.length < 2) return;
    event.preventDefault();
    openDrawer({
      title: item.name,
      body: (
        <div className="stack-3">
          {records.map((record) => (
            <CalendarCard key={record.id} item={record} />
          ))}
        </div>
      ),
    });
  };

  return (
    <ConsoleLink
      href={href}
      className={cn('activity-calendar-card', rowsClass(rows), className)}
      data-category={item.category}
      data-pack-key={packKey}
      title={`${item.name} · ${status}`}
      aria-label={ariaLabel ? item.name + ' ' + status + '，' + ariaLabel : undefined}
      onClick={onClick}
    >
      <strong>{item.name}</strong>
      <span className="activity-calendar-card__meta">{status}</span>
    </ConsoleLink>
  );
}

/** The 「另有 N 项活动」 overflow list for one day (native activity-calendar.js:35). */
export function openDayDrawer(date: string, items: CalendarItem[]) {
  openDrawer({
    title: `${date} · 全部活动`,
    body: (
      <div className="stack-3">
        {items.map((item) => (
          <CalendarCard key={`${item.id}:${item.date}:${item.time}`} item={item} />
        ))}
      </div>
    ),
  });
}
