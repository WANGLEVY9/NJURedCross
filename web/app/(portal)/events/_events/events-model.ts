/**
 * Pure derivation for the activity plaza — port of portal/pages/events.js
 * show() (:216-228), apply() (:134-185) and portal/blood-entry.js list branch.
 *
 * Everything here is a pure function of the payload plus the filters, except
 * the advertised blood week, which is resolved once during derivation (inside
 * the timed `render` phase) and carried on the model so render stays pure.
 *
 * Classification comes from the frozen shared forwards; no constant is copied.
 */
import { activityKind, activityRegion, categoryFacets } from '@njuredcross/shared/activity-taxonomy';
import { eventCategory } from '@njuredcross/shared/event-category';
import { activityPresentation, bloodRegistrationWeek, type DateRange } from '@njuredcross/shared/activity-presentation';
import type { EventsFilters } from './events-query';

/**
 * The public projection as the row helpers consume it. A type alias (not an
 * interface) so it carries an implicit index signature and stays assignable to
 * the shared `PublicEvent` / `RowEvent` / `ActivityLike` shapes without a copy
 * that could drop a field.
 */
export type PlazaEvent = {
  eventId: string;
  name?: string;
  type?: string;
  description?: string;
  status?: string;
  statusLabel?: string;
  campus?: string;
  location?: string;
  startAt?: string;
  endAt?: string;
  registrationEnd?: string;
  remaining?: number;
  full?: boolean;
  blood?: boolean;
  programmePlaceholder?: boolean;
  longTerm?: boolean;
  recurringDuty?: boolean;
  flexibleRegistration?: boolean;
  capacity?: number;
  sessions?: unknown[];
  registryType?: string;
  workflowId?: string;
  activityCategory?: string;
  center?: string;
  region?: string;
  /** Carried by the aggregated blood row; the sessions fact uses sessionLabel (spec D7). */
  schedule?: string;
};

export type EventsPayload = {
  events?: PlazaEvent[];
  facets?: { categories?: string[] };
};

export type EventsModel = {
  all: PlazaEvent[];
  kindOptions: string[];
  kindCounts: Record<string, number>;
  programmeCount: number;
  campuses: string[];
  bloodWeek: DateRange;
};

/** Before the first derivation no row exists, so the blood week is never read. */
export const EMPTY_MODEL: EventsModel = {
  all: [],
  kindOptions: categoryFacets([]),
  kindCounts: {},
  programmeCount: 0,
  campuses: [],
  bloodWeek: { start: '', end: '' },
};

const text = (value: unknown): string => (value == null ? '' : String(value));

export function deriveEventsModel(payload: EventsPayload): EventsModel {
  const all = (payload.events ?? []).filter((event) => eventCategory(event) !== 'blood' || event.status === '报名中');
  const bloodWeek = bloodRegistrationWeek();
  if (!all.some((event) => eventCategory(event) === 'blood')) {
    // The programme keeps one entrance even when no shift is open for booking.
    all.unshift({
      eventId: 'blood-programme',
      name: '献血车志愿服务',
      type: '献血车专项',
      status: '报名中',
      blood: true,
      programmePlaceholder: true,
      startAt: bloodWeek.start,
      endAt: bloodWeek.end,
      location: '',
      description: '',
    });
  }

  // Counts are programme-deduplicated over the whole loaded set, not the
  // filtered view, so the dropdown describes the catalogue (events.js:78-80).
  const kindCounts: Record<string, number> = {};
  const programmes = new Set<string>();
  for (const event of all) {
    const key = eventCategory(event) === 'blood' ? 'blood-programme' : event.eventId;
    if (programmes.has(key)) continue;
    programmes.add(key);
    const kind = activityKind(event);
    kindCounts[kind] = (kindCounts[kind] ?? 0) + 1;
  }

  const campuses = [...new Set(all.map((event) => event.campus).filter((value): value is string => Boolean(value)))];

  return {
    all,
    kindOptions: categoryFacets(all, payload.facets?.categories),
    kindCounts,
    programmeCount: programmes.size,
    campuses,
    bloodWeek,
  };
}

/** Undated rows sort last instead of poisoning the comparator with NaN (spec D4). */
function sortKey(event: PlazaEvent): number {
  const stamp = Date.parse(event.startAt || event.registrationEnd || '');
  return Number.isNaN(stamp) ? Number.POSITIVE_INFINITY : stamp;
}

export function filterEvents(all: PlazaEvent[], filters: EventsFilters): PlazaEvent[] {
  const needle = filters.q.trim().toLowerCase();
  return all
    .filter((event) => {
      if (filters.category && eventCategory(event) !== filters.category) return false;
      if (filters.region && activityRegion(event) !== filters.region) return false;
      if (filters.kind && activityKind(event) !== filters.kind) return false;
      if (filters.campus && event.campus !== filters.campus) return false;
      if (filters.status && event.status !== filters.status) return false;
      if (needle && !`${text(event.name)} ${text(event.type)} ${text(event.description)} ${text(event.location)}`.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => sortKey(a) - sortKey(b));
}

/** Every open blood shift collapses into one counted entrance (events.js:149-152). */
export function countEvents(filtered: PlazaEvent[]): number {
  const bloodCount = filtered.filter((event) => eventCategory(event) === 'blood').length;
  return filtered.length - bloodCount + (bloodCount ? 1 : 0);
}

export type PlazaRow = {
  key: string;
  event: PlazaEvent;
  href?: string;
  actionLabel?: string;
  sessionLabel?: string;
  programme?: string;
};

/** blood-entry.js:14-28 — the list branch only; weeks and shifts live in its calendar. */
export function bloodProgrammeRow(blood: PlazaEvent[], week: DateRange): PlazaRow {
  // Align the total and the deep link with the advertised Beijing week, even
  // when the public feed contains more than one open week.
  const shifts = blood.filter((event) => {
    if (event.programmePlaceholder) return false;
    const day = (event.startAt || '').slice(0, 10);
    return day >= week.start && day <= week.end;
  });
  const { summary } = activityPresentation(shifts);
  const points = [...new Set(shifts.map((event) => event.location).filter((value): value is string => Boolean(value)))];
  const period = `${week.start.slice(5).replace('-', '/')} – ${week.end.slice(5).replace('-', '/')}`;
  return {
    key: 'blood-programme',
    programme: 'blood',
    href: `/workflow-events?type=blood&week=${encodeURIComponent(week.start)}`,
    actionLabel: !shifts.length || summary.remaining ? '查看并报名' : '查看班次',
    sessionLabel: shifts.length ? `${summary.points} 个点位 · ${summary.shifts} 个班次` : '班次安排待更新',
    event: {
      eventId: 'blood-programme',
      name: '献血车志愿服务',
      type: '献血车专项',
      startAt: week.start,
      endAt: week.end,
      schedule: period,
      location: points.join(' / '),
      remaining: summary.remaining,
      full: shifts.length > 0 && !summary.remaining,
      status: '报名中',
      statusLabel: shifts.length ? undefined : '报名中',
      workflowId: 'blood-programme',
    },
  };
}

/** The blood entrance always leads; ordinary rows keep their sorted order. */
export function buildRows(filtered: PlazaEvent[], week: DateRange): PlazaRow[] {
  const blood = filtered.filter((event) => eventCategory(event) === 'blood');
  const ordinary = filtered.filter((event) => eventCategory(event) !== 'blood');
  return [
    ...(blood.length ? [bloodProgrammeRow(blood, week)] : []),
    ...ordinary.map((event) => ({ key: event.eventId, event })),
  ];
}