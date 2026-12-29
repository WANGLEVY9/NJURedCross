'use client';

/**
 * community-birthday.tsx — the birthday branch shell (community-birthday.js:554-1564).
 *
 * The shell owns what the native `communityPage` closure owned: the six region
 * controllers, the tab, the server-filtered `submissionsView`, and the 1500ms
 * todo debounce (:563-569). Each region owns its own buckets, drawers and
 * one-shot deep link, so `?interest=` / `?submission=` are consumed there.
 *
 * Two ordering constraints that are easy to break:
 *  - `useAsyncRegion` refreshes its `loadRef` inside an effect (async-region.tsx:61),
 *    so a view switch must reload from an effect declared AFTER the hooks, never
 *    synchronously in the change handler — that would refetch the previous view.
 *  - `submissionsView` is a server-side filter (:812 passes it to the endpoint),
 *    hence a reload; `interestsView` is client-side bucketing, hence redraw only.
 *
 * Deliberate divergence: an unknown `?tab=` normalizes to interests. Native kept
 * the raw string and fell through to the interests panel with no segment active.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { buttonVariants } from '@/components/ui/button';
import { PageHead } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { ReloadAction, useAsyncRegion } from '@/components/ui/async-region';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { ConsoleLink } from '@/components/console/console-link';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { cn } from '@/lib/cn';
import {
  fetchBlessingLibrary,
  fetchInterests,
  fetchMatchingPreview,
  fetchOverview,
  fetchSubmissions,
  fetchWarmthBlacklist,
  fetchWarmthReports,
} from './community-api';
import { bindCommunityFlash, patchQuery } from './community-bits';
import { InterestsRegion } from './birthday/interests-region';
import { SubmissionsRegion } from './birthday/submissions-region';
import { ReportsRegion } from './birthday/reports-region';
import { LibraryRegion } from './birthday/library-region';
import { MatchingRegion } from './birthday/matching-region';
import { PilotRegion } from './birthday/pilot-region';
import { SUBMISSIONS_VIEWS, type InterestsData, type SubmissionsView } from './birthday/region-contract';

const ExternalIcon = CONSOLE_ICONS.external ?? FALLBACK_ICON;

/** Native tabControl (:614-622), same order and labels. */
const BIRTHDAY_TABS = [
  { value: 'interests', label: '参与人员' },
  { value: 'submissions', label: '投稿池审核' },
  { value: 'reports', label: '举报处理' },
  { value: 'library', label: '祝福库' },
  { value: 'matching', label: '匹配预览' },
  { value: 'pilot', label: '我的参与' },
] as const;

type BirthdayTab = (typeof BIRTHDAY_TABS)[number]['value'];

/** Native :556-557 — `blacklist` is an alias kept alive by older todo links. */
function normalizeTab(value: string | null): BirthdayTab {
  if (value === 'blacklist') return 'interests';
  const match = BIRTHDAY_TABS.find((item) => item.value === value);
  return match ? match.value : 'interests';
}

function normalizeSubmissionsView(value: string | null): SubmissionsView {
  const match = SUBMISSIONS_VIEWS.find((item) => item === value);
  return match ?? 'active';
}

export function CommunityBirthday() {
  const { refreshTodos } = useConsoleChrome();
  const { notify } = useFlash();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<BirthdayTab>(() => normalizeTab(searchParams.get('tab')));
  const [submissionsView, setSubmissionsView] = useState<SubmissionsView>(() =>
    normalizeSubmissionsView(searchParams.get('submissionsView')),
  );

  const interests = useAsyncRegion<InterestsData>({
    load: () => Promise.all([fetchInterests(), fetchWarmthBlacklist()]).then(([rows, blacklist]) => ({ interests: rows, blacklist })),
    lazy: true,
  });
  const submissions = useAsyncRegion({ load: () => fetchSubmissions(submissionsView), lazy: true });
  const reports = useAsyncRegion({ load: () => fetchWarmthReports(), lazy: true });
  const library = useAsyncRegion({ load: () => fetchBlessingLibrary(), lazy: true });
  const matching = useAsyncRegion({ load: () => fetchMatchingPreview(), lazy: true });
  const pilot = useAsyncRegion({ load: () => fetchOverview(), lazy: true });

  const todoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleTodos = useCallback(() => {
    if (todoTimer.current) clearTimeout(todoTimer.current);
    todoTimer.current = setTimeout(() => {
      todoTimer.current = null;
      void refreshTodos();
    }, 1500);
  }, [refreshTodos]);

  useEffect(() => () => {
    if (todoTimer.current) clearTimeout(todoTimer.current);
  }, []);

  // Drawer bodies render outside FlashProvider; bind the relay for CopyableCode.
  useEffect(() => {
    bindCommunityFlash(notify);
    return () => bindCommunityFlash(null);
  }, [notify]);

  const active =
    tab === 'submissions' ? submissions
      : tab === 'reports' ? reports
        : tab === 'library' ? library
          : tab === 'matching' ? matching
            : tab === 'pilot' ? pilot
              : interests;

  // Controllers are spread objects, so hook deps take the stable members as locals.
  const { ensureLoaded: ensureActive } = active;
  const { reload: reloadSubmissions } = submissions;

  // Lazy panels: only the active region loads (native renderTab → ensureLoaded).
  useEffect(() => {
    ensureActive();
  }, [ensureActive]);

  // View switch reloads with the new filter; the hooks above already refreshed
  // their loadRef in this commit, so the fetch sees the new view.
  const viewRef = useRef(submissionsView);
  useEffect(() => {
    if (viewRef.current === submissionsView) return;
    viewRef.current = submissionsView;
    void reloadSubmissions();
  }, [submissionsView, reloadSubmissions]);

  const switchTab = useCallback((value: string) => {
    const next = normalizeTab(value);
    setTab(next);
    patchQuery({ tab: next, interest: null, submission: null });
  }, []);

  const switchSubmissionsView = useCallback((value: SubmissionsView) => {
    setSubmissionsView(value);
    patchQuery({ submissionsView: value, interest: null, submission: null });
  }, []);

  return (
    <div className="care-workspace stack-6">
      <PageHead
        label="成员关怀 · 两条项目线"
        title="内建管理"
        description="按项目管理参加记录、内容审核与举报，检查发送规则和处理结果。"
        meta={<StatusIndicator label="生日祝福按计划发送" tone="info" />}
        actions={
          <ConsoleLink href="/warmth" data-slot="button" className={cn(buttonVariants({ variant: 'ghost' }))}>
            <span>公众端项目页</span>
            <ExternalIcon aria-hidden className="size-4" />
          </ConsoleLink>
        }
      />

      <div className="care-view-tools flex min-w-0 flex-wrap items-center gap-3">
        <Segmented items={[...BIRTHDAY_TABS]} value={tab} ariaLabel="温暖连接视图" role="radiogroup" onChange={switchTab} />
        <span className="flex-1" />
        <ReloadAction reload={active.reload} />
      </div>

      {tab === 'interests' ? <InterestsRegion region={interests} scheduleTodos={scheduleTodos} /> : null}
      {tab === 'submissions' ? (
        <SubmissionsRegion
          region={submissions}
          scheduleTodos={scheduleTodos}
          view={submissionsView}
          onViewChange={switchSubmissionsView}
        />
      ) : null}
      {tab === 'reports' ? <ReportsRegion region={reports} scheduleTodos={scheduleTodos} /> : null}
      {tab === 'library' ? <LibraryRegion region={library} scheduleTodos={scheduleTodos} /> : null}
      {tab === 'matching' ? <MatchingRegion region={matching} scheduleTodos={scheduleTodos} /> : null}
      {tab === 'pilot' ? <PilotRegion region={pilot} scheduleTodos={scheduleTodos} /> : null}
    </div>
  );
}
