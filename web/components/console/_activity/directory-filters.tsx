'use client';

/**
 * Directory filters — port of activity-workspace-page.js:95-120 and :646-659.
 *
 * The native page kept all four filters in memory and lost them on reload. Here
 * every one of them is URL state (§2.6, Owner requirement): `q`, `stage`,
 * `region`, `category`. The search box keeps a local draft only for the 150ms
 * debounce (:95); the URL is still the single source of truth, so a shared link
 * reproduces the exact view and Back/Forward move through filter states.
 *
 * Presentation: one compact filter bar — sr-only field labels (the triggers
 * carry the axis names), a natural-width stage rail that scrolls horizontally
 * at directory width, and two side-by-side selects. Semantics, debounce and
 * focus return are unchanged.
 */
import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { Search } from 'lucide-react';
import { workspaceCategories } from '@njuredcross/shared/activity-workspace';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Segmented } from '@/components/ui/segmented';
import { REGION_OPTIONS, STAGE_FILTERS, type WorkspaceQuery } from './use-activity-workspace';

export type FilterPatch = Partial<Pick<WorkspaceQuery, 'q' | 'stage' | 'region' | 'category'>>;

const SEARCH_DEBOUNCE_MS = 150;

export interface DirectoryFiltersProps {
  query: WorkspaceQuery;
  /** The recycling directory has no stage axis (native :658). */
  recycling: boolean;
  onFilter: (patch: FilterPatch) => void;
  searchRef?: RefObject<FieldHandle | null>;
}

export function DirectoryFilters({ query, recycling, onFilter, searchRef }: DirectoryFiltersProps) {
  const { q, stage, region, category } = query;
  const [text, setText] = useState(q);
  const localRef = useRef<FieldHandle | null>(null);
  const handle = searchRef ?? localRef;

  // An external change (清除筛选, Back, a shared link) wins over the local draft.
  useEffect(() => setText(q), [q]);

  useEffect(() => {
    if (text === q) return;
    const timer = window.setTimeout(() => onFilter({ q: text }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text, q, onFilter]);

  const categories = workspaceCategories(region);

  return (
    <section className="activity-v2-directory-section" aria-label="活动筛选">
      <Field
        ref={handle}
        name="q"
        label="搜索活动"
        labelHidden
        type="search"
        placeholder="输入活动名称"
        icon={Search}
        value={text}
        onInput={(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
          setText(event.target.value)
        }
      />
      {recycling ? null : (
        <div className="activity-v2-stage-filter">
          <span className="activity-v2-filter-label" id="activity-stage-filter-label">
            阶段
          </span>
          <div className="activity-v2-stage-scroll">
            <Segmented
              role="radiogroup"
              ariaLabel="活动阶段筛选"
              layout="inline"
              items={STAGE_FILTERS}
              value={stage}
              onChange={(value) => onFilter({ stage: value })}
            />
          </div>
        </div>
      )}
      <div className="activity-v2-filters">
        <Field
          name="region"
          label="地区"
          labelHidden
          options={REGION_OPTIONS.map((option) => (option.value === '' ? { ...option, label: '全部地区' } : option))}
          value={region}
          onInput={(event) => onFilter({ region: event.target.value })}
        />
        <Field
          name="category"
          label="类别"
          labelHidden
          options={[{ value: '', label: '全部类别' }, ...categories.map((value) => ({ value, label: value }))]}
          value={category}
          onInput={(event) => onFilter({ category: event.target.value })}
        />
      </div>
    </section>
  );
}

/**
 * 「清除筛选」 lives in the directory head (native :661) and is hidden while all
 * four filters sit at their defaults (:234). Clearing returns focus to the search
 * box (:654) so keyboard users are not dropped at the top of the document.
 */
export function ClearFilters({
  visible,
  onClear,
  searchRef,
}: {
  visible: boolean;
  onClear: () => void;
  searchRef?: RefObject<FieldHandle | null>;
}) {
  if (!visible) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => {
        onClear();
        searchRef?.current?.focus();
      }}
    >
      清除筛选
    </Button>
  );
}