'use client';

/**
 * Discovery filter bar — port of events.js:39-101 and :201-206.
 *
 * Five controls in one row: search, organisational kind, campus, region and
 * status. The two segmented groups both start with 「全部」, so each carries a
 * visible text label (a real node, not CSS content) while keeping its own radio
 * group name for assistive tech.
 *
 * Dropdowns update incrementally: Field/SelectMenu reconcile options by value,
 * so a changed count only rewrites the description and the selected value —
 * the control is never rebuilt and focus is never lost (events.js:81, :93).
 */
import { useMemo, type RefObject } from 'react';
import { EVENT_CATEGORIES } from '@njuredcross/shared/event-category';
import { Field, type FieldHandle, type FieldOption } from '@/components/ui/field';
import { Segmented, type SegmentedItem } from '@/components/ui/segmented';
import type { EventsFilters } from './events-query';
import { SearchField, type SearchFieldHandle } from './search-field';

const REGION_ITEMS: SegmentedItem[] = EVENT_CATEGORIES.filter((item) => item.value !== 'blood').map((item) => ({
  value: item.value,
  label: item.label,
  compactLabel: item.value === 'nanjing' ? '南京' : item.value === 'suzhou' ? '苏州' : undefined,
}));

const STATUS_ITEMS: SegmentedItem[] = [
  { value: '', label: '全部' },
  { value: '报名中', label: '报名中' },
  { value: '进行中', label: '进行中' },
  { value: '已结束', label: '已结束' },
];

export interface DiscoveryFiltersProps {
  filters: EventsFilters;
  kindOptions: readonly string[];
  kindCounts: Record<string, number>;
  programmeCount: number;
  campuses: readonly string[];
  onSearch: (value: string) => void;
  onKind: (value: string) => void;
  onCampus: (value: string) => void;
  onRegion: (value: string) => void;
  onStatus: (value: string) => void;
  searchRef: RefObject<SearchFieldHandle | null>;
  kindRef: RefObject<FieldHandle | null>;
  campusRef: RefObject<FieldHandle | null>;
  regionRef: RefObject<HTMLDivElement | null>;
  statusRef: RefObject<HTMLDivElement | null>;
}

export function DiscoveryFilters({
  filters,
  kindOptions,
  kindCounts,
  programmeCount,
  campuses,
  onSearch,
  onKind,
  onCampus,
  onRegion,
  onStatus,
  searchRef,
  kindRef,
  campusRef,
  regionRef,
  statusRef,
}: DiscoveryFiltersProps) {
  const kindChoices = useMemo<FieldOption[]>(
    () => [
      { value: '', label: '全部类别', description: `${programmeCount} 项活动` },
      ...kindOptions.map((value) => ({ value, label: value, description: `${kindCounts[value] ?? 0} 项活动` })),
    ],
    [kindOptions, kindCounts, programmeCount],
  );

  // Campus options come from the loaded activities, so the control can never
  // offer a value that would filter the list down to nothing.
  const campusChoices = useMemo<FieldOption[]>(
    () => [{ value: '', label: '全部校区' }, ...campuses.map((value) => ({ value, label: value }))],
    [campuses],
  );

  return (
    <div className="discovery-filters">
      <div className="discovery-filters__search">
        <SearchField ref={searchRef} value={filters.q} label="搜索活动" placeholder="搜索活动名称、类型或地点" onSearch={onSearch} />
      </div>
      <div className="discovery-filters__group discovery-filters__kind">
        <Field
          ref={kindRef}
          className="activity-category-field"
          label="活动类别"
          labelHidden
          name="activity-kind"
          value={filters.kind}
          options={kindChoices}
          onInput={(event) => onKind(event.target.value)}
        />
      </div>
      <div className="discovery-filters__group discovery-filters__campus">
        <Field
          ref={campusRef}
          label="校区"
          labelHidden
          name="activity-campus"
          value={filters.campus}
          options={campusChoices}
          onInput={(event) => onCampus(event.target.value)}
        />
      </div>
      <div className="discovery-filters__group discovery-filters__region" ref={regionRef}>
        <span className="discovery-filters__label">地区</span>
        <Segmented role="radiogroup" layout="equal" items={REGION_ITEMS} value={filters.region} onChange={onRegion} ariaLabel="按地区筛选" />
      </div>
      <div className="discovery-filters__group discovery-filters__status" ref={statusRef}>
        <span className="discovery-filters__label">状态</span>
        <Segmented role="radiogroup" layout="equal" items={STATUS_ITEMS} value={filters.status} onChange={onStatus} ariaLabel="按状态筛选" />
      </div>
    </div>
  );
}