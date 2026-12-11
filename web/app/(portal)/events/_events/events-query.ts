/**
 * URL-addressable filters — port of portal/pages/events.js:26-31 (read) and
 * :137 (write, through core/router.js:213 patchQuery).
 *
 * Six independent parameters. Two classification axes must not be conflated:
 * `category`/`region` come from EVENT_CATEGORIES (region + blood programme),
 * `kind` from ACTIVITY_CATEGORY_OPTIONS (the seven organisational categories).
 *
 * The URL stays the single source of truth: every user-driven change is written
 * with replaceState exactly as patchQuery does, so a reload, a shared link or a
 * Back navigation restores the same list. Data arrival never writes the URL
 * (native calls apply({ persist:false }) from show()).
 */
import { canonicalActivityCategory } from '@njuredcross/shared/activity-taxonomy';
import { EVENT_CATEGORIES } from '@njuredcross/shared/event-category';

export const FILTER_KEYS = ['q', 'status', 'category', 'region', 'kind', 'campus'] as const;

export type FilterKey = (typeof FILTER_KEYS)[number];

export type EventsFilters = Record<FilterKey, string>;

/** Verbatim from events.js:113 — chip order follows this object's key order. */
export const FILTER_LABELS: Record<FilterKey, string> = {
  q: '搜索',
  status: '状态',
  category: '专项',
  region: '地区',
  kind: '类别',
  campus: '校区',
};

export const EMPTY_FILTERS: EventsFilters = { q: '', status: '', category: '', region: '', kind: '', campus: '' };

export function readFilters(search: string): EventsFilters {
  const query = new URLSearchParams(search);
  const category = query.get('category');
  const status = query.get('status');
  return {
    // Absent means the default 「报名中」; an explicit `all` means no status filter.
    status: query.has('status') ? (status === 'all' ? '' : (status ?? '')) : '报名中',
    category: category === 'blood' ? 'blood' : '',
    region: query.get('region') || (category === 'nanjing' || category === 'suzhou' ? category : ''),
    kind: canonicalActivityCategory(query.get('kind') || ''),
    campus: query.get('campus') || '',
    q: query.get('q') || '',
  };
}

export function hasActiveFilter(filters: EventsFilters): boolean {
  return FILTER_KEYS.some((key) => Boolean(filters[key]));
}

/** Chips name the region/blood axis with its own labels, not the raw value. */
export function filterValueLabel(key: FilterKey, filters: EventsFilters): string {
  const value = filters[key];
  if (key !== 'category' && key !== 'region') return value;
  return EVENT_CATEGORIES.find((item) => item.value === value)?.label ?? value;
}

/**
 * patchQuery: empty values are removed, `status` is always written (`all` when
 * unset), and the existing history state is preserved so the router keeps its
 * own entry. replaceState — not pushState — is the native behaviour; changing
 * it would alter what Back does and is still awaiting Owner confirmation.
 */
export function writeFilters(filters: EventsFilters): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const patch: Record<string, string> = {
    status: filters.status || 'all',
    campus: filters.campus,
    category: filters.category,
    region: filters.region,
    kind: filters.kind,
    q: filters.q,
  };
  for (const [key, value] of Object.entries(patch)) {
    if (value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(window.history.state, '', url.pathname + (url.search || ''));
}