'use client';

/**
 * 内建广场 · warmth side — port of portal/pages/warmth.js and its two branches.
 *
 * Three renders, one tree (§12 Q7):
 *   loading   capability probe in flight → real hero + 4 skeleton/static cards
 *   birthday  capabilities.birthday.enabled && .ready === true
 *   legacy    anything else, including a failed probe (Q14: silent fallback)
 *
 * The hero and the two game entries live ABOVE the branch switch so they are
 * never remounted when the capability resolves (Q25 allows lifting the hero:
 * there is no `.page-art` layer on this page). The page root is the single
 * `.shell-container`; `.community-page` keeps only vertical rhythm.
 *
 * Region split (Q14): the capability probe is public and never clears; the
 * participation model is private and clears on 401/403. They are two separate
 * useAsyncRegion controllers, never one wrapper around the whole page.
 */
import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { COMMUNITY_SLIDES } from '@njuredcross/shared/plaza-slides';
import { PlazaHero } from '@/components/portal/plaza-hero';
import { PlazaFlow } from '@/components/portal/plaza-flow';
import type { BlessingFeedback } from '@/components/portal/blessing-letter';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ButtonLink, IconButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import { getSessionState, onSessionChange } from '@/lib/api';
import { cn } from '@/lib/cn';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { BirthdayCards, BirthdaySections } from './birthday-view';
import {
  BIRTHDAY_HERO_DESCRIPTION,
  BIRTHDAY_HERO_TITLE,
  BIRTHDAY_PROGRAMS,
  HERO_ACTION_HREF,
  HERO_ACTION_LABEL,
  HERO_ARIA_LABEL,
  HERO_LABEL,
  HERO_MOTTO,
  LEGACY_GUIDE_LEAD,
  LEGACY_GUIDE_TITLE,
  LEGACY_HERO_DESCRIPTION,
  LEGACY_HERO_TITLE,
  LEGACY_STEPS,
  LEGACY_SUPPORT,
  LOADING_STATUS_TEXT,
} from './community-copy';
import { EMPTY_WARMTH_STATE, loadBirthdayCapability, loadWarmthState, type WarmthState } from './community-data';
import { ClimateCard, UnoCard, AvalonCard } from './game-cards';
import { MahjongCard } from './mahjong-card';
import { LegacyCards } from './legacy-view';
import { useCommunityNavigate } from './navigate';
import { ProgramSkeleton } from './program-cards';

const InboxIcon = shellIcon('inbox');
const CloseIcon = shellIcon('close');

/** Native toast → a fixed, self-dismissing role="status" region (no toast primitive in web). */
function CommunityFeedback({ feedback, onDismiss }: { feedback: BlessingFeedback | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(onDismiss, 7000);
    return () => clearTimeout(timer);
  }, [feedback, onDismiss]);
  if (!feedback) return null;
  return (
    <div className="community-feedback" role="status" aria-live="polite" aria-atomic="true">
      <Notice tone={feedback.tone} title={feedback.title}>
        {feedback.message}
      </Notice>
      <IconButton label="关闭提示" icon={CloseIcon} variant="ghost" size="sm" onClick={onDismiss} />
    </div>
  );
}

const ALBUM = [...COMMUNITY_SLIDES.slice(1), ...COMMUNITY_SLIDES.slice(0, 1)];

export function CommunityView() {
  const pathname = usePathname();
  // Q22 / A3: the real pathname, never a hard-coded '/community'.
  const route = pathname || '/community';
  const navigate = useCommunityNavigate(route);

  const [session, setSession] = useState(() => getSessionState());
  const [feedback, setFeedback] = useState<BlessingFeedback | null>(null);
  const push = useCallback((next: BlessingFeedback) => setFeedback(next), []);
  const dismiss = useCallback(() => setFeedback(null), []);

  const capability = useAsyncRegion<boolean>({ load: loadBirthdayCapability });
  const state = useAsyncRegion<WarmthState>({ load: loadWarmthState, lazy: true });
  const reloadState = state.reload;

  const authenticated = session.authenticated;
  const loading = !capability.loaded;
  const birthday = capability.data === true;
  const model = state.data ?? EMPTY_WARMTH_STATE;

  // Q16: a real-time subscription, not native's one-shot snapshot.
  useEffect(() => onSessionChange(setSession), []);

  const [stateLoading, setStateLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setStateLoading(authenticated);
    void reloadState().finally(() => {
      if (!cancelled) setStateLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [authenticated, reloadState]);

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    return observePageResources();
  }, [route]);

  const refresh = useCallback(() => {
    void reloadState();
  }, [reloadState]);

  const heroTitle = !loading && !birthday ? LEGACY_HERO_TITLE : BIRTHDAY_HERO_TITLE;
  const heroDescription = !loading && !birthday ? LEGACY_HERO_DESCRIPTION : BIRTHDAY_HERO_DESCRIPTION;

  return (
    <div
      className="view plaza-page community-view plaza-surface shell-container"
      data-slot="region"
      aria-busy={loading || state.loading || undefined}
    >
      <PlazaHero
        edition="community"
        slides={ALBUM}
        eyebrow={HERO_LABEL}
        title={heroTitle}
        motto={HERO_MOTTO}
        description={heroDescription}
        ariaLabel={HERO_ARIA_LABEL}
        actions={
          <>
          <ButtonLink href={HERO_ACTION_HREF} variant="primary" icon={InboxIcon}>
            {HERO_ACTION_LABEL}
          </ButtonLink>
          <ButtonLink href="#campus-plans" variant="secondary">查看计划</ButtonLink>
          </>
        }
      />
      <div className="community-page" id="campus-plans">
        <div className="folio-heading"><h2>同伴计划</h2><p>写一封信、认识一位同学，或相约一场桌游。</p></div>
        <div className={cn('community-programs', loading ? 'community-programs--loading' : 'stagger')}>
          {loading ? (
            <>
              {BIRTHDAY_PROGRAMS.map((program) => (
                <ProgramSkeleton key={program.id} program={program} />
              ))}
            </>
          ) : birthday ? (
            <BirthdayCards
              model={model}
              authenticated={authenticated}
              stateLoading={stateLoading}
              route={route}
              refresh={refresh}
              feedback={push}
              navigate={navigate}
            />
          ) : (
            <LegacyCards route={route} refresh={refresh} feedback={push} navigate={navigate} />
          )}
          <UnoCard />
          <ClimateCard />
          <MahjongCard />
          <AvalonCard />
        </div>
        {loading ? (
          <span className="sr-only" role="status">
            {LOADING_STATUS_TEXT}
          </span>
        ) : null}
        {!loading && birthday ? (
          <BirthdaySections
            model={model}
            authenticated={authenticated}
            authError={state.error}
            route={route}
            refresh={refresh}
            feedback={push}
            navigate={navigate}
          />
        ) : null}
        {!loading ? (
          <PlazaFlow
            label={LEGACY_GUIDE_TITLE}
            lead={LEGACY_GUIDE_LEAD}
            steps={LEGACY_STEPS.map(({ title, description }) => ({ title, description }))}
            support={LEGACY_SUPPORT}
          />
        ) : null}
      </div>
      <CommunityFeedback feedback={feedback} onDismiss={dismiss} />
    </div>
  );
}