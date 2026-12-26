'use client';

/**
 * 宣传展示 (`/showcase`) — port of portal/pages/showcase.js + showcase-board.js.
 *
 * Public first paint: main.js includes this path in `publicFirstPaint`, so there
 * is no session read, no gate and no skeleton waiting on an account. The feed is
 * one frozen `useAsyncRegion`; the two boards and the column chips are derived
 * from it, never re-grouped client-side.
 *
 * `/outreach` deliberately embeds no showcase stream, so this is the only home of
 * the feed. Link-only entries and the coverless design are rendered, not dropped.
 */
import { Letterhead, ServiceBackLink } from '@/components/portal/service-letterhead';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Chip } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { shellIcon } from '@/components/shell/icons';
import { isMigrated, leaveTo } from '@/lib/navigation';
import { DUR, EASE, useReducedMotion } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import { BoardSection } from './showcase-board';
import { loadShowcase } from './showcase-data';
import { EMPTY_SHOWCASE, filterPosts, groupCount, hasBoard, postCategories, type ShowcaseModel } from './showcase-model';

const MegaphoneIcon = shellIcon('megaphone');

const INTRO =
  '公众号推文与已通过的文创作品在这里汇成一块展示墙：推文按栏目分节，文创按类别分节，点击即可查看。';

export function ShowcaseView() {
  const pathname = usePathname();
  const router = useRouter();
  const route = pathname || '/showcase';
  const reduced = useReducedMotion();

  const region = useAsyncRegion<ShowcaseModel>({ load: loadShowcase });
  const reload = region.reload;
  const model = region.data ?? EMPTY_SHOWCASE;
  const [category, setCategory] = useState('');

  const posts = model.posts;
  const designs = model.designs;
  const categories = postCategories(posts);
  const filtered = filterPosts(posts, category);
  const failure = region.refreshError ?? region.error;
  const ready = region.loaded;
  const empty = ready && !hasBoard(filtered) && !hasBoard(designs);

  // A column that disappears from a refreshed feed must not strand the filter.
  useEffect(() => {
    if (category && !categories.includes(category)) setCategory('');
  }, [categories, category]);

  /**
   * Native retry re-navigates to /showcase with replace (showcase.js:27). The
   * React router has no page module to re-run, so the region's own reload is what
   * actually refetches; the replace keeps native's history semantics.
   */
  const retry = useCallback(() => {
    void timeBrowserPhase(route, 'navigation', () => {
      if (isMigrated(route)) router.replace(route);
      else leaveTo(route);
    });
    void reload();
  }, [route, router, reload]);

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);

  // stagger (showcase-board.js:147): the boards enter once per render of the
  // feed, including after a column change. WAAPI keeps it out of SSR markup.
  const boardsRef = useRef<HTMLDivElement | null>(null);
  const signature = `${category}|${posts?.total ?? 0}|${designs?.total ?? 0}`;
  useLayoutEffect(() => {
    const node = boardsRef.current;
    if (!node || reduced) return;
    [...node.children].forEach((child, index) => {
      (child as HTMLElement).animate(
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: DUR.slow, delay: index * 60, easing: EASE.out, fill: 'backwards' },
      );
    });
  }, [signature, reduced]);

  return (
    <div className="view showcase-page shell-container">
      <header className="showcase-head letter-title">
        <Letterhead service="/showcase" />
        <ServiceBackLink />
        <p className="t-label showcase-head__label">宣传展示</p>
        <h1 className="t-h1 showcase-head__title">来自南京大学红十字会的精选内容</h1>
        <p className="showcase-prose">{INTRO}</p>
      </header>

      <div className="stack-6 showcase-feed" aria-busy={region.loading || undefined}>
        {region.loading && !ready ? (
          <div className="stack-6" role="status" aria-label="正在加载展示墙">
            <SkeletonBlock className="showcase-skeleton" />
            <SkeletonBlock className="showcase-skeleton" />
          </div>
        ) : null}

        {ready && categories.length > 1 ? (
          <div className="showcase-filters" role="group" aria-label="推文栏目筛选">
            <Chip selected={!category} onClick={() => setCategory('')}>
              全部栏目
            </Chip>
            {categories.map((name) => (
              <Chip
                key={name}
                selected={category === name}
                count={groupCount(posts, name)}
                onClick={() => setCategory((previous) => (previous === name ? '' : name))}
              >
                {name}
              </Chip>
            ))}
          </div>
        ) : null}

        {empty ? (
          <EmptyState
            icon={MegaphoneIcon}
            title="展示墙还在准备中"
            description="内容发布后会自动出现在这里，包括公众号文章与已通过的文创作品。"
            actions={
              <ButtonLink href="/events" variant="secondary">
                去活动广场看看
              </ButtonLink>
            }
          />
        ) : null}

        {ready && !empty ? (
          <div className="stack-6 showcase-boards" ref={boardsRef}>
            {hasBoard(filtered) ? <BoardSection board={filtered} kind="post" /> : null}
            {hasBoard(designs) ? <BoardSection board={designs} kind="design" /> : null}
          </div>
        ) : null}

        {failure ? (
          <ErrorState
            title={ready ? '展示墙更新暂未完成，正在显示此前内容' : '展示墙暂时无法加载'}
            error={failure}
            onRetry={retry}
          />
        ) : null}
      </div>
    </div>
  );
}