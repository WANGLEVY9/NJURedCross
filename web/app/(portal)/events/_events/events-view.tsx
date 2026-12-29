'use client';

/**
 * Activity plaza (`/events`) — port of portal/pages/events.js.
 *
 * Composition follows the native tree: framed hero, the seven category marks,
 * then the discovery stack (filters / results head / list slot / guide). The
 * page root is already `.shell-container`, so plaza.css owns the surface tokens,
 * the hero chrome and the focus ring; events.css owns everything below them.
 *
 * Frozen behaviour kept here:
 *  - the URL is the filter source of truth (read on mount and on every history
 *    entry, written only by user-driven changes — never by arriving data);
 *  - one counted blood entrance, placeholder included, always rendered;
 *  - FLIP is skipped while the last input was a keystroke;
 *  - error and empty states each have two branches, and no section is ever
 *    hidden because data or media is missing.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { EVENTS_SLIDES } from '@njuredcross/shared/plaza-slides';
import { ShellLink } from '@/components/shell/shell-link';
import { PlazaHero } from '@/components/portal/plaza-hero';
import { ActivityRow } from '@/components/portal/events/activity-row';
import { EventsCategories } from '@/components/portal/events/events-categories';
import { EventsGuide } from '@/components/portal/events/events-guide';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import type { FieldHandle } from '@/components/ui/field';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { shellIcon } from '@/components/shell/icons';
import { captureRects, playFlip, useReducedMotion } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import { ActiveFilters } from './active-filters';
import { DiscoveryFilters } from './discovery-filters';
import { loadEvents, peekEventsModel } from './events-data';
import { buildRows, countEvents, EMPTY_MODEL, filterEvents, type EventsModel } from './events-model';
import { EMPTY_FILTERS, hasActiveFilter, readFilters, writeFilters, type EventsFilters, type FilterKey } from './events-query';
import type { SearchFieldHandle } from './search-field';

const ChevronRightIcon = shellIcon('chevronRight');
const UserIcon = shellIcon('user');
const CalendarIcon = shellIcon('calendar');
const CloseIcon = shellIcon('close');
const HeartIcon = shellIcon('heart');

const ROUTE = '/events';
const HERO_DESCRIPTION = '从校园出发，\n让每一份热情都有回应。';

const ALBUM = [...EVENTS_SLIDES.slice(2), ...EVENTS_SLIDES.slice(0, 2)];

export function EventsView() {
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();
  const [filters, setFilters] = useState(() => readFilters(urlKey));
  const [lastUrlKey, setLastUrlKey] = useState(urlKey);
  // A history entry (Back, a shared link, our own replaceState) re-reads the
  // URL, so the six parameters always round-trip instead of drifting.
  if (lastUrlKey !== urlKey) {
    setLastUrlKey(urlKey);
    setFilters(readFilters(urlKey));
  }

  const region = useAsyncRegion<EventsModel>({ load: loadEvents });
  // A warm projection paints on the first commit; the loader then decides
  // whether this mount may consume it or must revalidate.
  const [boot] = useState(() => peekEventsModel());
  const model = region.data ?? boot ?? EMPTY_MODEL;

  const searchRef = useRef<SearchFieldHandle | null>(null);
  const kindRef = useRef<FieldHandle | null>(null);
  const campusRef = useRef<FieldHandle | null>(null);
  const regionRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const rectsRef = useRef<Map<string, DOMRect>>(new Map());
  const keyboardRef = useRef(false);
  const focusKeyRef = useRef<FilterKey | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const reduced = useReducedMotion();

  const commit = useCallback((next: EventsFilters) => {
    setFilters(next);
    writeFilters(next);
  }, []);

  const setFilter = useCallback(
    (key: FilterKey, value: string) => {
      commit({ ...filters, [key]: value });
    },
    [commit, filters],
  );

  const focusControl = useCallback((key: FilterKey) => {
    if (key === 'status' || key === 'region') {
      const group = key === 'status' ? statusRef.current : regionRef.current;
      group?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
      return;
    }
    if (key === 'kind') {
      kindRef.current?.focus();
      return;
    }
    if (key === 'campus') {
      campusRef.current?.focus();
      return;
    }
    searchRef.current?.focus();
  }, []);

  const requestFocus = useCallback((key: FilterKey) => {
    focusKeyRef.current = key;
    setFocusTick((value) => value + 1);
  }, []);

  // Focus is restored after the commit, so a segmented group hands back its
  // newly checked button rather than the one that was just cleared.
  useEffect(() => {
    const key = focusKeyRef.current;
    if (!key) return;
    focusKeyRef.current = null;
    focusControl(key);
  }, [focusTick, focusControl]);

  const clearAll = useCallback(() => {
    commit(EMPTY_FILTERS);
    requestFocus('q');
  }, [commit, requestFocus]);

  const clearOne = useCallback(
    (key: FilterKey) => {
      commit({ ...filters, [key]: '' });
      requestFocus(key);
    },
    [commit, filters, requestFocus],
  );

  const toggleCategory = useCallback(
    (category: string) => {
      setFilter('kind', filters.kind === category ? '' : category);
    },
    [filters.kind, setFilter],
  );

  // Campus choices come from the loaded activities; an invalidated value is
  // dropped from the state without rewriting the URL (events.js:225).
  useEffect(() => {
    if ((region.loaded || boot) && filters.campus && !model.campuses.includes(filters.campus)) {
      setFilters((previous) => ({ ...previous, campus: '' }));
    }
  }, [model.campuses, filters.campus, region.loaded, boot]);

  const filtered = useMemo(() => filterEvents(model.all, filters), [model.all, filters]);
  const rows = useMemo(() => buildRows(filtered, model.bloodWeek), [filtered, model.bloodWeek]);
  const count = countEvents(filtered);
  const narrowed = hasActiveFilter(filters);
  const failure = region.refreshError ?? region.error;
  const hasList = model.all.length > 0;
  const ready = region.loaded || Boolean(boot);
  const showSkeleton = region.loading && !ready;
  const showEmpty = ready && !rows.length && !showSkeleton;

  const orderKey = rows.map((row) => row.key).join('|');
  useLayoutEffect(() => {
    const slot = listRef.current;
    if (!slot) return;
    const nodes = [...slot.querySelectorAll<HTMLElement>('[data-flip-key]')];
    if (!keyboardRef.current && !reduced) playFlip(nodes, rectsRef.current);
    rectsRef.current = captureRects(nodes);
  }, [orderKey, reduced]);

  useEffect(() => {
    void timeBrowserPhase(
      ROUTE,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, []);

  return (
    <div
      className="view plaza-page events-page event-browser event-browser--aligned shell-container"
      onKeyDownCapture={() => {
        keyboardRef.current = true;
      }}
      onPointerDown={() => {
        keyboardRef.current = false;
      }}
    >
      <PlazaHero
        edition="events"
        slides={ALBUM}
        eyebrow="NJU RED CROSS · 活动广场"
        title="把善意，化作行动"
        motto="人道 · 博爱 · 奉献"
        description={HERO_DESCRIPTION}
        ariaLabel="活动广场精选"
        actions={
          <>
            <ButtonLink href="#activity-results" variant="primary" iconAfter={ChevronRightIcon}>
              浏览可报名活动
            </ButtonLink>
            <ShellLink className="folio-secondary" href="/me?view=records">
              <UserIcon className="ico" />
              <span>我的报名</span>
            </ShellLink>
          </>
        }
      />
      <EventsCategories value={filters.kind} onSelect={toggleCategory} />
      <div className="stack-5">
        <DiscoveryFilters
          filters={filters}
          kindOptions={model.kindOptions}
          kindCounts={model.kindCounts}
          programmeCount={model.programmeCount}
          campuses={model.campuses}
          onSearch={(value) => setFilter('q', value)}
          onKind={(value) => setFilter('kind', value)}
          onCampus={(value) => setFilter('campus', value)}
          onRegion={(value) => setFilter('region', value)}
          onStatus={(value) => setFilter('status', value)}
          searchRef={searchRef}
          kindRef={kindRef}
          campusRef={campusRef}
          regionRef={regionRef}
          statusRef={statusRef}
        />
        <div className="events-results-head">
          <div className="events-results-heading">
            <h2>近期活动</h2>
            <p className="t-caption" role="status" aria-live="polite" aria-atomic="true">
              {ready ? `当前可查看 ${count} 项活动` : ''}
            </p>
          </div>
          <ActiveFilters filters={filters} onClear={clearOne} onClearAll={clearAll} />
        </div>
        <div
          id="activity-results"
          className="stack-4 discovery-results"
          ref={listRef}
          data-count={ready ? String(count) : undefined}
          data-layout={ready ? (count === 0 ? 'empty' : 'list') : undefined}
        >
          {showSkeleton ? (
            <div className="stack-4 events-loading" role="status" aria-label="正在加载活动列表">
              <SkeletonBlock className="events-skeleton" />
              <SkeletonBlock className="events-skeleton" />
              <SkeletonBlock className="events-skeleton" />
            </div>
          ) : null}
          {rows.length ? (
            <div className="event-list event-list--compact">
              {rows.map((row) => (
                <ActivityRow
                  key={row.key}
                  event={row.event}
                  href={row.href}
                  actionLabel={row.actionLabel}
                  sessionLabel={row.sessionLabel}
                  programme={row.programme}
                />
              ))}
            </div>
          ) : null}
          {showEmpty ? (
            <EmptyState
              icon={CalendarIcon}
              title={narrowed ? '没有符合条件的活动' : '暂时没有公开活动'}
              description={
                narrowed
                  ? '试试减少一个筛选条件，或清除筛选查看全部活动。'
                  : '新的急救培训、无偿献血宣传与生命教育课程发布后会出现在这里。'
              }
              actions={
                narrowed ? (
                  <Button variant="secondary" icon={CloseIcon} onClick={clearAll}>
                    清除筛选
                  </Button>
                ) : (
                  <ButtonLink href="/warmth" variant="primary" icon={HeartIcon}>
                    了解温暖连接
                  </ButtonLink>
                )
              }
            />
          ) : null}
          {failure ? (
            <ErrorState
              title={hasList ? '活动更新暂未完成，正在显示此前列表' : '活动列表无法加载'}
              error={failure}
              onRetry={() => void region.reload()}
            />
          ) : null}
        </div>
        <EventsGuide />
      </div>
    </div>
  );
}