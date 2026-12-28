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
 * Layout (Owner review 2026-12): the page is a framed band (identity copy +
 * hours instrument + a caption bar carrying the account-service links) over a
 * two-column workspace — a sticky rail tablist on the left, the mounted-hidden
 * tabpanels on the right. The rail replaces the old Segmented track but keeps
 * the same tablist contract (roving tabindex, arrow/Home/End, aria-selected,
 * aria-controls) and the same `?view=` write-back. Below 1024px the workspace
 * and the rail collapse to a single column / horizontal strip.
 *
 * Telemetry: `request()` self-reports the single `api` phase; this file only
 * adds `paint` + resource observation. `navigation` is reported by the gate,
 * by redirectIfAuthError and by signOut.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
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
import { useNarrow } from './use-narrow';

const SearchIcon = shellIcon('search');
const LockIcon = shellIcon('lock');
const CloseIcon = shellIcon('close');

/** Rail glyphs + one-line hints; the hints reuse the mc-quick entry notes. */
const RAIL_ICONS: Record<MeView, ReturnType<typeof shellIcon>> = {
  profile: shellIcon('user'),
  records: shellIcon('list'),
  skills: shellIcon('sparkle'),
  warmth: shellIcon('heart'),
};
const ME_VIEW_HINTS: Record<MeView, string> = {
  profile: '姓名、学号与联系方式',
  records: '报名、投稿与时长进度',
  skills: '技能星级与任务申请',
  warmth: '同行名片与好友邀约',
};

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

  /* The rail is a vertical tablist on desktop and a horizontal strip below
     1024px; both orientations accept the four arrows plus Home/End, and the
     roving tabindex follows `view` so ?view= deep links land on a focusable tab. */
  const railNarrow = useNarrow('(max-width: 1023px)');
  const onTabKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = ME_VIEWS.indexOf(view);
      const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex =
        event.key === 'Home' ? 0 : event.key === 'End' ? ME_VIEWS.length - 1 : (index + delta + ME_VIEWS.length) % ME_VIEWS.length;
      const next = ME_VIEWS[nextIndex];
      if (!next) return;
      show(next);
      document.getElementById(`member-tab-${next}`)?.focus();
    },
    [show, view],
  );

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

      {/* Framed band: identity copy + hours instrument, caption bar below. */}
      <div className="member-band">
        <MemberHero />
        <div className="member-toolbar">
          <p className="t-caption">在这里查看与你的账号关联的资料和记录。</p>
          <div className="row-3 row-wrap">
            <ButtonLink variant="ghost" icon={SearchIcon} href="/status">编号查询</ButtonLink>
            <ButtonLink variant="ghost" icon={LockIcon} href="/change-password">修改密码</ButtonLink>
          </div>
        </div>
      </div>

      <section className="member-workspace">
        <div className="member-rail">
          <p className="member-rail__label t-label">会员功能</p>
          <div
            className="member-tabs"
            role="tablist"
            aria-label="会员功能"
            aria-orientation={railNarrow ? 'horizontal' : 'vertical'}
            onKeyDown={onTabKeyDown}
          >
            {ME_VIEWS.map((value) => {
              const Icon = RAIL_ICONS[value];
              const selected = view === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  id={`member-tab-${value}`}
                  className="member-tab"
                  data-value={value}
                  aria-controls={`member-view-${value}`}
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => show(value)}
                >
                  <span className="member-tab__icon" aria-hidden>
                    <Icon className="ico" />
                  </span>
                  <span className="member-tab__text">
                    <b>{ME_VIEW_LABELS[value]}</b>
                    <small>{ME_VIEW_HINTS[value]}</small>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="member-rail__note t-caption">切换栏目不会丢失未保存的填写。</p>
        </div>

        <div className="member-content">
        <div
          id="member-view-profile"
          className="member-view stack-5"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby="member-tab-profile"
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
          aria-labelledby="member-tab-records"
          aria-label={ME_VIEW_LABELS.records}
          hidden={view !== 'records'}
        >
          <section id="member-records" className="stack-5 member-anchor">
            <div className="member-records-cols">
              <AsyncRegion
                load={feed.load}
                errorTitle="活动志愿时长暂时无法加载"
                skeleton={<SkeletonBlock className="min-h-40" />}
              >
                {(data) => <MemberHours data={data} />}
              </AsyncRegion>

              <div className="member-records-side stack-5">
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
              </div>
            </div>
          </section>
        </div>

        <div
          id="member-view-skills"
          className="member-view stack-5"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby="member-tab-skills"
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
          aria-labelledby="member-tab-warmth"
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
        </div>
      </section>

      <div className="member-session-actions">
        <p className="t-caption">公开页面不会展示你的个人资料。</p>
        <Button variant="ghost" onClick={signOut}>退出登录</Button>
      </div>
    </div>
  );
}