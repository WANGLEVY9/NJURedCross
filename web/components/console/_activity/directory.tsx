'use client';

/**
 * The activity directory — port of renderList() (activity-workspace-page.js:163-235).
 *
 * Grouping rules are business semantics, not decoration, so they are reproduced
 * exactly: seven organisational categories plus 未分类, one合成 card per schedule
 * project and one for the blood van, each stopping at the current natural week.
 *
 * Focus preservation (§2.2 step 7) is achieved structurally: every card is keyed
 * by its stable row id, so a directory refresh patches the existing DOM instead of
 * remounting the list. The native activeElement-index hack is therefore unnecessary
 * and deliberately not ported.
 */
import { useMemo, useRef, type ReactNode } from 'react';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import { workspaceCategories } from '@njuredcross/shared/activity-workspace';
import { weekRowContainingDate, type WeekGroupRow } from '@njuredcross/shared/activity-projects';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import type { FieldHandle } from '@/components/ui/field';
import { SkeletonLine } from '@/components/ui/skeleton';
import { ActivityRegionTag } from './activity-bits';
import { ClearFilters, DirectoryFilters } from './directory-filters';
import {
  activityConfig,
  matchesStage,
  shanghaiToday,
  workspaceHref,
  type ActivityWorkspaceValue,
} from './use-activity-workspace';
import type { ActivityRow } from './workspace-model';

const ChevronRight = CONSOLE_ICONS.chevronRight;

/** See the boundary note in use-activity-workspace.ts: flags are read for truthiness only. */
function currentWeek(rows: ActivityRow[]): ActivityRow | null {
  return weekRowContainingDate(rows as unknown as WeekGroupRow[], shanghaiToday()) as ActivityRow | null;
}

function representative(group: ActivityRow[], selected: string): ActivityRow {
  return group.find((row) => row.id === selected) || currentWeek(group) || group[0];
}

interface CardEntry {
  kind: 'card';
  key: string;
  row: ActivityRow;
  categoryName: string;
  weeks: number;
  pressed: boolean;
}

interface BloodEntry {
  kind: 'blood';
  key: string;
  active: ActivityRow;
  weeks: number;
  pressed: boolean;
  historyTarget: string;
}

type Entry = CardEntry | BloodEntry;

interface Section {
  name: string;
  entries: Entry[];
}

/**
 * `visible` drives the cards; `allRows` is the unfiltered projection, because the
 * blood van's history shortcuts must still reach an archived week when the current
 * filters hide it (native :204 reads records(), not the filtered rows).
 */
export function groupDirectory(
  visible: ActivityRow[],
  allRows: ActivityRow[],
  selected: string,
): { sections: Section[]; total: number } {
  const groups = new Map<string, Entry[]>([...workspaceCategories(''), '未分类'].map((name) => [name, []]));
  const schedules = new Map<string, ActivityRow[]>();
  const blood: ActivityRow[] = [];

  const add = (name: string, entry: Entry) => {
    const bucket = groups.get(name);
    if (bucket) bucket.push(entry);
    else groups.set(name, [entry]);
  };

  for (const row of visible) {
    const config = activityConfig(row.event);
    if (config.source?.kind === 'generated_blood') {
      blood.push(row);
      continue;
    }
    if (row.event && scheduledSession(row.event)) {
      const key = config.special?.rootId || row.id;
      const bucket = schedules.get(key);
      if (bucket) bucket.push(row);
      else schedules.set(key, [row]);
      continue;
    }
    const categoryName = row.category || '未分类';
    add(categoryName, {
      kind: 'card',
      key: row.id,
      row,
      categoryName,
      weeks: 0,
      pressed: row.id === selected,
    });
  }

  for (const [key, group] of schedules) {
    const active = representative(group, selected);
    add('排班专项', {
      kind: 'card',
      key: `schedule:${key}`,
      row: active,
      categoryName: '排班专项',
      weeks: group.length,
      pressed: group.some((row) => row.id === selected),
    });
  }

  if (blood.length) {
    const active = representative(blood, selected);
    const archived = allRows.filter((row) => {
      const config = activityConfig(row.event);
      return config.source?.kind === 'generated_blood' && (config.bloodWeekArchive || row.stage === '已结束');
    });
    const historyTarget = archived.find((row) => row.id === selected) || archived[0] || active;
    add('献血车专项', {
      kind: 'blood',
      key: 'blood-directory',
      active,
      weeks: blood.length,
      pressed: blood.some((row) => row.id === selected),
      historyTarget: historyTarget.id,
    });
  }

  const sections: Section[] = [];
  let total = 0;
  for (const [name, entries] of groups) {
    if (!entries.length) continue;
    total += entries.length;
    sections.push({ name, entries });
  }
  return { sections, total };
}

function CardFacts({ row, detail }: { row: ActivityRow; detail?: ReactNode }) {
  // 满员特例 (native :176): only a registering row with a known occupancy reads 报名已满.
  const full = row.stage === '报名中' && row.occupancy;
  return (
    <span className="activity-v2-card__facts">
      <span className="activity-v2-badge" data-stage={row.stage || ''}>
        {full ? '报名已满' : row.statusLabel || row.stage || '未分类'}
      </span>
      <ActivityRegionTag record={row} />
      {detail}
    </span>
  );
}

function CardHead({ name }: { name: string }) {
  return (
    <span className="activity-v2-card__head">
      <strong title={name}>{name}</strong>
      <ChevronRight className="activity-v2-card__entry" aria-hidden />
    </span>
  );
}

function DirectoryCard({ entry, onSelect }: { entry: CardEntry; onSelect: (id: string) => void }) {
  const { row, categoryName, weeks, pressed } = entry;
  const sessions = row.sessionCount ?? 1;
  const config = activityConfig(row.event);
  const registry = config.special?.type === 'province-service' || config.special?.type === 'component-donation';
  return (
    <li>
      <button
        type="button"
        className="activity-v2-card"
        data-record={weeks ? undefined : row.id}
        data-region={row.region || ''}
        data-category={categoryName}
        data-sessions={String(sessions)}
        aria-pressed={pressed}
        onClick={() => onSelect(row.id)}
      >
        <CardHead name={row.name} />
        <CardFacts
          row={row}
          detail={<span className="activity-v2-card__date">{registry ? '长期开放' : row.date || '日期待定'}</span>}
        />
        {weeks ? (
          <span className="activity-v2-card__count">{weeks} 周排班</span>
        ) : registry ? (
          <span className="activity-v2-card__count">自主登记</span>
        ) : sessions === 0 && row.draft ? (
          <span className="activity-v2-card__count">场次待定</span>
        ) : sessions > 1 ? (
          <small className="activity-v2-card__count">{sessions} 个场次</small>
        ) : (
          <span className="activity-v2-card__count">1 个场次</span>
        )}
      </button>
    </li>
  );
}

function BloodCard({ entry, pathname, onSelect }: { entry: BloodEntry; pathname: string; onSelect: (id: string) => void }) {
  const { active, weeks, pressed, historyTarget } = entry;
  const shortcut = (task: 'checkins' | 'hours') =>
    workspaceHref(pathname, {
      draft: null,
      event: historyTarget,
      history: '1',
      scheduleTask: task,
      rosterView: 'list',
    });
  return (
    <li>
      <div
        className="activity-v2-card activity-blood-directory"
        data-category="献血车专项"
        data-region="nanjing"
        aria-current={pressed}
      >
        <button type="button" className="activity-blood-directory__main" onClick={() => onSelect(active.id)}>
          <CardHead name="市血液献血车" />
          <CardFacts row={active} detail={<span className="activity-v2-card__count">{weeks} 周排班</span>} />
        </button>
        <div className="activity-blood-directory__shortcuts">
          <ButtonLink variant="ghost" size="sm" href={shortcut('checkins')} className="activity-blood-directory__shortcut">
            历史签到
          </ButtonLink>
          <ButtonLink variant="ghost" size="sm" href={shortcut('hours')} className="activity-blood-directory__shortcut">
            历史时长
          </ButtonLink>
        </div>
      </div>
    </li>
  );
}

/** Three placeholder cards, exactly as native :681 paints before the first read. */
function DirectorySkeleton() {
  return (
    <div className="activity-v2-list" aria-hidden>
      {[0, 1, 2].map((index) => (
        <div className="activity-v2-card activity-v2-card--skeleton" key={index}>
          <SkeletonLine width="w-70" />
          <SkeletonLine width="w-40" />
        </div>
      ))}
    </div>
  );
}

export function ActivityDirectory({ value }: { value: ActivityWorkspaceValue }) {
  const {
    rows,
    selected,
    query,
    recycling,
    loading,
    loaded,
    error,
    refreshError,
    reload,
    select,
    setFilter,
    clearFilters,
    filtersActive,
    pathname,
  } = value;
  const { q, stage, region, category, history } = query;
  const searchRef = useRef<FieldHandle | null>(null);

  const visible = useMemo(
    () =>
      rows.filter(
        (row) =>
          (!history || row.stage === '已结束') &&
          (!q || row.name?.includes(q)) &&
          matchesStage(row, stage) &&
          (!region || row.region === region) &&
          (!category || row.category === category),
      ),
    [rows, history, q, stage, region, category],
  );

  const { sections, total } = useMemo(() => groupDirectory(visible, rows, selected), [visible, rows, selected]);

  const emptyDescription = recycling
    ? '移入回收站的活动会出现在这里。'
    : stage === 'active'
      ? '当前没有未结束活动，可切换到“全部”或“已结束”查看。'
      : '请调整筛选条件。';

  return (
    <aside className="activity-v2-directory" aria-label="活动筛选与目录" id="activity-directory">
      <div className="activity-v2-directory-head">
        <h2 className="t-h3">{recycling ? '活动回收站' : '活动列表'}</h2>
        <span className="activity-v2-directory-count t-caption t-muted" aria-live="polite">
          {total} 项
        </span>
        <ClearFilters visible={filtersActive} onClear={clearFilters} searchRef={searchRef} />
      </div>
      <DirectoryFilters query={query} recycling={recycling} onFilter={setFilter} searchRef={searchRef} />
      <div className="activity-v2-directory-results">
        {loading && !loaded ? (
          <DirectorySkeleton />
        ) : error ? (
          <ErrorState title="活动列表暂时无法加载" error={error} onRetry={() => void reload()} />
        ) : (
          <>
            <div className="activity-v2-list">
              {sections.map((section, index) => {
                const headingId = `activity-category-${index}`;
                return (
                  <section className="activity-v2-group" data-category={section.name} aria-labelledby={headingId} key={section.name}>
                    <header className="activity-v2-group__head">
                      <h3 id={headingId}>{section.name}</h3>
                      <span>{section.entries.length} 项</span>
                    </header>
                    <ul role="list" aria-labelledby={headingId}>
                      {section.entries.map((entry) =>
                        entry.kind === 'blood' ? (
                          <BloodCard entry={entry} pathname={pathname} onSelect={select} key={entry.key} />
                        ) : (
                          <DirectoryCard entry={entry} onSelect={select} key={entry.key} />
                        ),
                      )}
                    </ul>
                  </section>
                );
              })}
              {total ? null : <EmptyState title="没有符合条件的活动" description={emptyDescription} />}
            </div>
            {refreshError ? (
              <ErrorState title="活动目录刷新失败" error={refreshError} onRetry={() => void reload()} />
            ) : null}
          </>
        )}
      </div>
    </aside>
  );
}