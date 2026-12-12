'use client';

/**
 * 会员中心 (`/me`) — port of public/app/portal/pages/me.js and its two bodies.
 *
 * me.js is an 8-line dispatcher: `await birthdayAvailable()` then dynamic-import
 * me-birthday.js (412 lines) or me-legacy.js (277 lines). `birthdayAvailable()`
 * (portal/warmth-rollout.js) is a *public API probe* — GET
 * /api/public/warmth/capabilities, `birthday.enabled === true &&
 * birthday.ready === true`, any throw → false. It is not server config and not
 * a build flag, so the web port keeps the same probe and the same silent legacy
 * fallback (no banner, no spinner text about "warmth").
 *
 * Both bodies share `loadProfile` byte-for-byte, the same hero, the same
 * `memberHours` region, the same toolbar and the same session actions; they
 * differ only in the record rows they show and in the warmth slot. That common
 * skeleton lives here and in profile-panel / member-hero / member-hours /
 * records / skills-panel; the differences are the `legacy` flag on
 * EnrollmentsPanel and the two branches of WarmthSlot.
 *
 * `?view=` is addressable (member-workspace.js:14-30): profile | records |
 * skills | warmth, default profile, unknown → profile. Panels stay mounted and
 * only toggle `hidden`, so an unsaved profile or skill form survives a tab
 * switch. Writing the tab back uses history.replaceState (see me-url.ts), never
 * a Next navigation, which would remount and discard those edits.
 *
 * Telemetry: `request()` self-reports the single `api` phase; this file only
 * adds `paint` + resource observation. `navigation` is reported by the gate,
 * by redirectIfAuthError and by signOut.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { logout } from '@/lib/auth';
import { isMigrated, leaveTo } from '@/lib/navigation';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { shellIcon } from '@/components/shell/icons';
import {
  blessingErrorFeedback,
  redirectIfAuthError,
  type BlessingFeedback,
  type BlessingFeedbackSink,
} from '@/components/portal/blessing-letter';
import { AsyncRegion, useAsyncRegion } from '@/components/ui/async-region';
import { Button, ButtonLink, IconButton } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { MemberHero } from './member-hero';
import { MemberHours } from './member-hours';
import { ProfilePanel } from './profile-panel';
import { SkillsPanel } from './skills-panel';
import { WarmthSlot } from './warmth-slot';
import { MaterialsNotice, RegistrationsPanel, SubmissionsPanel } from './records';
import {
  createWorkflowFeed,
  loadBirthdayCapability,
  loadLegacyExtras,
  loadMemberPayload,
  loadWarmthExtras,
  type MemberPayload,
  type WarmthExtras,
} from './me-data';
import { ME_VIEWS, ME_VIEW_LABELS, patchQuery, resolveView, viewForFocus, type MeView } from './me-url';

const SearchIcon = shellIcon('search');
const LockIcon = shellIcon('lock');
const CloseIcon = shellIcon('close');

const TAB_ITEMS = ME_VIEWS.map((value) => ({ value, label: ME_VIEW_LABELS[value] }));

/** Same affordance as community-view.tsx:56-71 — a toast the reader can dismiss. */
function MeFeedback({ feedback, onDismiss }: { feedback: BlessingFeedback | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(onDismiss, 7000);
    return () => clearTimeout(timer);
  }, [feedback, onDismiss]);
  if (!feedback) return null;
  return (
    <div className="me-feedback" role="status" aria-live="polite" aria-atomic="true">
      <Notice tone={feedback.tone} title={feedback.title}>
        {feedback.message}
      </Notice>
      <IconButton label="关闭提示" icon={CloseIcon} variant="ghost" size="sm" onClick={onDismiss} />
    </div>
  );
}

export function MeView() {
  const pathname = usePathname();
  const route = pathname || '/me';
  const router = useRouter();
  const searchParams = useSearchParams();
  const viewParam = searchParams.get('view');

  const [view, setView] = useState<MeView>(() => resolveView(viewParam));
  const [feedback, setFeedback] = useState<BlessingFeedback | null>(null);
  const push = useCallback<BlessingFeedbackSink>((next) => setFeedback(next), []);
  const dismiss = useCallback(() => setFeedback(null), []);

  /* --- data regions ------------------------------------------------------- */

  const capability = useAsyncRegion<boolean>({ load: loadBirthdayCapability });
  const birthday = capability.data === true;
  const ready = capability.loaded;

  const member = useAsyncRegion<MemberPayload>({ load: loadMemberPayload, lazy: true });
  const reloadMember = member.reload;

  const extrasLoader = useCallback(
    () => (birthday ? loadWarmthExtras() : loadLegacyExtras()),
    [birthday],
  );
  const extras = useAsyncRegion<WarmthExtras>({ load: extrasLoader, lazy: true });
  const reloadExtras = extras.reload;

  const feed = useMemo(() => createWorkflowFeed(), []);

  /**
   * me-birthday.js:355-370 starts the four extra reads *before* awaiting
   * portal.me(), so the records paint first and the warmth slot fills in after.
   * Two independent regions give exactly that ordering without a staged render.
   */
  useEffect(() => {
    if (!ready) return;
    void reloadExtras();
    void reloadMember();
  }, [ready, reloadExtras, reloadMember]);

  const reloadAll = useCallback(async () => {
    await Promise.all([reloadExtras(), reloadMember()]);
  }, [reloadExtras, reloadMember]);

  useEffect(() => {
    redirectIfAuthError(member.error, route);
  }, [member.error, route]);

  /* --- view switching + ?focus= ------------------------------------------ */

  const show = useCallback((value: MeView, persist = true) => {
    setView(value);
    if (persist) patchQuery({ view: value });
  }, []);

  // A query change (including the mc-quick links, which are Next links once /me
  // is enrolled) re-resolves the view; an unknown value falls back to profile.
  useEffect(() => {
    setView(resolveView(viewParam));
  }, [viewParam]);

  const pendingFocus = useRef<string | null>(null);
  // Declared after the query effect so it wins on mount, exactly as
  // member-workspace.js:16-20 overrides `active` before the first show().
  useEffect(() => {
    const target = new URLSearchParams(window.location.search).get('focus') || window.location.hash.slice(1);
    if (!target) return;
    pendingFocus.current = target;
    const mapped = viewForFocus(target);
    if (mapped) setView(mapped);
  }, []);

  const reveal = useCallback(
    (id: string) => {
      const panel = document.getElementById(id)?.closest<HTMLElement>('.member-view');
      const value = panel?.id.slice('member-view-'.length);
      if (value && (ME_VIEWS as readonly string[]).includes(value)) show(value as MeView);
    },
    [show],
  );

  const scrollToSection = useCallback(
    (id: string) => {
      requestAnimationFrame(() => {
        reveal(id);
        document.getElementById(id)?.scrollIntoView({
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          block: 'start',
        });
      });
    },
    [reveal],
  );

  // Birthday only: me-legacy.js has no focus handling at all.
  useEffect(() => {
    if (!birthday || !member.loaded || !extras.loaded) return;
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    scrollToSection(target);
    patchQuery({ focus: null });
  }, [birthday, member.loaded, extras.loaded, scrollToSection]);

  /* --- telemetry ---------------------------------------------------------- */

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

  /* --- session actions ---------------------------------------------------- */

  const goHome = useCallback(() => {
    void timeBrowserPhase(route, 'navigation', () => {
      if (isMigrated('/')) router.replace('/');
      else leaveTo('/');
    });
  }, [route, router]);

  const signOut = useCallback(async () => {
    try {
      await logout();
      push({ tone: 'success', title: '已退出登录', message: '浏览公开内容不受影响。' });
      goHome();
    } catch (error) {
      const failure = blessingErrorFeedback(error, '退出失败');
      if (failure) push(failure);
    }
  }, [push, goHome]);

  /* --- render ------------------------------------------------------------- */

  const registrations = member.data?.registrations ?? [];
  const submissions = member.data?.submissions ?? [];
  const enrollments = member.data?.enrollments ?? [];

  return (
    <div className="view member-page shell-container" data-slot="region" aria-busy={member.loading || undefined}>
      <MeFeedback feedback={feedback} onDismiss={dismiss} />
      <MemberHero />

      <div className="member-toolbar">
        <p className="t-caption">在这里查看与你的账号关联的资料和记录。</p>
        <div className="row-3 row-wrap">
          <ButtonLink variant="ghost" icon={SearchIcon} href="/status">编号查询</ButtonLink>
          <ButtonLink variant="ghost" icon={LockIcon} href="/change-password">修改密码</ButtonLink>
        </div>
      </div>

      <section className="member-workspace">
        <Segmented
          className="member-tabs"
          items={TAB_ITEMS}
          value={view}
          onChange={(next) => show(resolveView(next))}
          ariaLabel="会员功能"
          role="tablist"
          layout="equal"
        />

        <div
          id="member-view-profile"
          className="member-view stack-5"
          role="tabpanel"
          tabIndex={0}
          aria-label={ME_VIEW_LABELS.profile}
          hidden={view !== 'profile'}
        >
          <ProfilePanel push={push} />
        </div>

        <div
          id="member-view-records"
          className="member-view stack-5"
          role="tabpanel"
          tabIndex={0}
          aria-label={ME_VIEW_LABELS.records}
          hidden={view !== 'records'}
        >
          <section id="member-records" className="stack-5 member-anchor">
            <AsyncRegion
              load={feed.load}
              errorTitle="活动志愿时长暂时无法加载"
              skeleton={<SkeletonBlock className="min-h-40" />}
            >
              {(data) => <MemberHours data={data} />}
            </AsyncRegion>

            {member.error ? (
              <ErrorState title="个人记录无法加载" error={member.error} onRetry={reloadAll} onBack={goHome} />
            ) : member.data ? (
              <>
                <RegistrationsPanel rows={registrations} />
                <SubmissionsPanel rows={submissions} />
                <MaterialsNotice />
              </>
            ) : (
              <Panel>
                <div className="stack-4">
                  <p className="t-caption" role="status">正在加载会员记录…</p>
                  <SkeletonBlock className="min-h-60" />
                </div>
              </Panel>
            )}
          </section>
        </div>

        <div
          id="member-view-skills"
          className="member-view stack-5"
          role="tabpanel"
          tabIndex={0}
          aria-label={ME_VIEW_LABELS.skills}
          hidden={view !== 'skills'}
        >
          <SkillsPanel push={push} />
        </div>

        <div
          id="member-view-warmth"
          className="member-view stack-5"
          role="tabpanel"
          tabIndex={0}
          aria-label={ME_VIEW_LABELS.warmth}
          hidden={view !== 'warmth'}
        >
          {member.error ? (
            <ErrorState title="温暖连接记录无法加载" error={member.error} onRetry={reloadAll} />
          ) : !member.loaded || !extras.loaded ? (
            <SkeletonBlock className="min-h-40" />
          ) : (
            <WarmthSlot
              birthday={birthday}
              extras={extras.data}
              enrollments={enrollments}
              push={push}
              reload={reloadAll}
              scrollToSection={scrollToSection}
              route={route}
            />
          )}
        </div>
      </section>

      <div className="member-session-actions">
        <p className="t-caption">公开页面不会展示你的个人资料。</p>
        <Button variant="ghost" onClick={signOut}>退出登录</Button>
      </div>
    </div>
  );
}