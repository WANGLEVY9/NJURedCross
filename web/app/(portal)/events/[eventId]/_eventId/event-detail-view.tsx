'use client';

/**
 * `/events/[eventId]` — port of portal/pages/event-detail.js (407 lines).
 *
 * Native order is kept: read the public detail, then hand off to the special
 * registry, the closed-activity page (with the account-scoped progress card) or
 * the workflow roster before any booking chrome is built. There is no route
 * guard on this path (main.js:146), so an anonymous visitor reads the same
 * public detail and is asked to sign in only when a write needs an owner.
 *
 * The booking panel is driven by the selected session, the registration form
 * lives in a Drawer (create flow), and the one-time QR credential is the result
 * state — all three are frozen native behaviour, not a redesign.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { isClosedActivity } from '@njuredcross/shared/activity-status';
import type { RowEvent } from '@njuredcross/shared/activity-row-labels';
import { dateRange, fullDateTime } from '@njuredcross/shared/format';
import { Letterhead } from '@/components/portal/service-letterhead';
import { ActivityRow } from '@/components/portal/events/activity-row';
import { useLoginHref, usePortalSession } from '@/components/portal/session-gate';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { shellIcon } from '@/components/shell/icons';
import { ShellLink } from '@/components/shell/shell-link';
import { getAccountProfile } from '@/lib/auth';
import { leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { handoffFlash } from '@/components/auth/auth-bits';
import { useAuthNavigate } from '@/components/auth/signed-in-gate';
import { ActivityFacts, BarTrack, FeedbackRegion, GuidanceCards, errorFeedback, type Feedback } from '@/components/portal/events/activity-bits';
import { ClosedActivityView } from '@/components/portal/events/closed-activity';
import {
  detailRegistrationOpen,
  initialSession,
  loadEventDetail,
  peekEventDetail,
  type DetailEvent,
  type DetailPayload,
  type DetailSession,
} from '@/components/portal/events/event-detail-model';
import { RegistrationDrawer, type RegistrationAccount } from '@/components/portal/events/registration-drawer';
import { SessionChoices } from '@/components/portal/events/session-choices';
import { SpecialRegistryView } from '@/components/portal/events/special-registry';

const ChevronLeftIcon = shellIcon('chevronLeft');
const CalendarIcon = shellIcon('calendar');
const PinIcon = shellIcon('pin');
const ClockIcon = shellIcon('clock');
const UsersIcon = shellIcon('users');
const QrIcon = shellIcon('qr');
const MailIcon = shellIcon('mail');
const CheckIcon = shellIcon('check');
const LockIcon = shellIcon('lock');
const TargetIcon = shellIcon('target');

const ROUTE = '/events/[eventId]';

const GUIDANCE = [
  { icon: QrIcon, title: '现场签到', text: '携带校园卡或学生证，出示报名二维码或编号完成签到。' },
  { icon: UsersIcon, title: '候补通知', text: '名额已满时可加入候补；递补成功后会通过邮箱通知。' },
  { icon: MailIcon, title: '报名联系', text: '报名邮箱用于接收活动确认和必要通知，请留意收件箱。' },
];

/** The row contract has no null dates; the public detail projection allows them. */
function rowEvent(event: DetailEvent): RowEvent {
  return { ...event, endAt: event.endAt ?? undefined, registrationEnd: event.registrationEnd ?? undefined };
}

interface DrawerRequest {
  event: DetailEvent;
  account: RegistrationAccount;
  sessionId?: string;
}

export function EventDetailView({ eventId }: { eventId: string }) {
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();
  const [selectedId, setSelectedId] = useState(() => searchParams.get('session') ?? '');
  const [lastUrlKey, setLastUrlKey] = useState(urlKey);
  // A history entry (Back, a shared link, our own replaceState) re-reads the
  // URL, so the chosen session round-trips instead of drifting.
  if (lastUrlKey !== urlKey) {
    setLastUrlKey(urlKey);
    setSelectedId(searchParams.get('session') ?? '');
  }

  // matchRoute decodes the segment (router.js:110) but Next leaves reserved
  // escapes such as %3A intact, so encoding again at the API boundary would
  // request workflow%253A… and 404 every workflow event.
  const resolvedId = useMemo(() => {
    try {
      return decodeURIComponent(eventId);
    } catch {
      return '';
    }
  }, [eventId]);

  const load = useCallback(({ fresh }: { fresh: boolean }) => loadEventDetail(resolvedId, { fresh }), [resolvedId]);
  const region = useAsyncRegion<DetailPayload>({ load });
  const { data, error, refreshError, reload } = region;
  const [boot] = useState(() => peekEventDetail(resolvedId));
  const payload = data ?? boot;
  const event = payload?.event;
  const related = payload?.related ?? [];
  const sessions = event?.sessions ?? [];

  const selectedSession = event
    ? sessions.find((session) => session.sessionId === selectedId) ?? initialSession(event)
    : null;
  const registrationOpen = event ? detailRegistrationOpen(event) : false;
  const scope = selectedSession || event;
  const bookingOutcome = !registrationOpen
    ? '报名已关闭'
    : scope?.full
      ? '名额已满，提交后进入候补队列。'
      : '提交后直接确认，生成签到凭证。';
  const registerLabel = !registrationOpen ? '报名已关闭' : scope?.full ? '加入候补队列' : '立即报名';

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const dismissFeedback = useCallback(() => setFeedback(null), []);
  const { authenticated } = usePortalSession();
  const loginHref = useLoginHref();
  const go = useAuthNavigate('portal');

  const [drawer, setDrawer] = useState<DrawerRequest | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectSession = useCallback((session: DetailSession) => {
    setSelectedId(session.sessionId);
    const url = new URL(window.location.href);
    url.searchParams.set('session', session.sessionId);
    window.history.replaceState(window.history.state, '', url.pathname + (url.search || '') + url.hash);
  }, []);

  // Registration writes a record owned by an account, so ask for the account
  // before opening a form rather than after submitting it (event-detail.js:284).
  const openRegistration = useCallback(async () => {
    if (!event) return;
    if (!authenticated) {
      handoffFlash('info', '报名需要先登录', '登录后这条报名会归属到你的账号，可在会员中心查看。');
      go(loginHref);
      return;
    }
    let account: RegistrationAccount;
    try {
      const profile = await getAccountProfile();
      account = (profile.account ?? {}) as RegistrationAccount;
    } catch (failure) {
      setFeedback(errorFeedback(failure as Error, '个人资料读取失败'));
      return;
    }
    if (!account.realName || !account.emailVerified) {
      handoffFlash('error', '请先在会员中心完善姓名和邮箱验证', '');
      go('/me');
      return;
    }
    // The drawer keeps the event it was opened with: native re-reads the page
    // underneath on success, and the receipt must survive that refresh.
    setDrawer({ event, account, sessionId: selectedSession?.sessionId });
    setDrawerOpen(true);
  }, [event, authenticated, go, loginHref, selectedSession]);

  const onRegistered = useCallback(() => {
    void reload();
  }, [reload]);

  const registryType = event?.registryType ?? '';
  const workflowId = event?.workflowId ?? '';
  const closed = Boolean(event && isClosedActivity(event) && !event.scheduled);

  // The workflow roster is still native, so this handoff leaves the Next app
  // with the same `?event=` query the in-place native render used.
  useEffect(() => {
    if (!workflowId || registryType || closed) return;
    leaveTo(`/workflow-events?event=${encodeURIComponent(workflowId)}`);
  }, [workflowId, registryType, closed]);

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

  if (event && registryType) {
    return (
      <>
        <SpecialRegistryView event={event} onFeedback={setFeedback} />
        <FeedbackRegion feedback={feedback} onDismiss={dismissFeedback} />
      </>
    );
  }

  if (event && closed) {
    return (
      <>
        <ClosedActivityView event={event} />
        <FeedbackRegion feedback={feedback} onDismiss={dismissFeedback} />
      </>
    );
  }

  if (event && workflowId) {
    return (
      <div className="view ordinary-event-detail shell-container" role="status" aria-label="正在前往排班活动">
        <div className="pdetail">
          <div className="pdetail__main">
            <SkeletonBlock className="pdetail-skeleton pdetail-skeleton--lead" />
          </div>
        </div>
      </div>
    );
  }

  const showSkeleton = !payload && !error;

  return (
    <div className="view ordinary-event-detail shell-container" aria-busy={showSkeleton || undefined}>
      {event ? (
        <header className="pdetail__hero event-editorial-heading letter-title">
          <Letterhead service="/events" />
          <div className="row-3 row-wrap">
            <ShellLink href="/events" className="pdetail__back t-caption t-muted row-2">
              <ChevronLeftIcon className="ico ico--sm" aria-hidden />
              <span>返回活动广场</span>
            </ShellLink>
          </div>
          <div className="row-3 row-wrap">
            <Badge tone="accent">{event.type || '公益活动'}</Badge>
            {registrationOpen ? (
              <StatusIndicator
                label={event.full ? '名额已满 · 开放候补' : `剩余 ${event.remaining} 个名额`}
                tone={event.full ? 'warning' : 'success'}
                live
              />
            ) : (
              <StatusIndicator label={event.status} tone={event.status === '进行中' ? 'info' : 'idle'} />
            )}
          </div>
          <h1 className="t-display">{event.name}</h1>
          {registrationOpen ? (
            <Button className="event-fast" variant="primary" size="lg"
              onClick={sessions.length ? () => document.getElementById('event-sessions')?.focus() : openRegistration}>
              {sessions.length ? '选择报名场次' : scope?.full ? '申请候补' : '报名这场活动'}
            </Button>
          ) : null}
        </header>
      ) : null}

      <div className="pdetail">
        <div className="pdetail__main">
          {showSkeleton ? (
            <>
              <SkeletonBlock className="pdetail-skeleton pdetail-skeleton--lead" />
              <SkeletonBlock className="pdetail-skeleton pdetail-skeleton--copy" />
            </>
          ) : null}

          {event ? (
            <>
              {event.description ? (
                <section className="event-editorial-copy">
                  <h2 className="t-h2">活动介绍</h2>
                  <p className="t-prose">{event.description}</p>
                </section>
              ) : null}

              <ActivityFacts
                items={[
                  { label: '活动时间', value: dateRange(event.startAt, event.endAt), icon: CalendarIcon },
                  {
                    label: '地点',
                    value: [event.campus, event.location].filter(Boolean).join(' · ') || '待公布',
                    icon: PinIcon,
                  },
                  { label: '报名截止', value: fullDateTime(event.registrationEnd), icon: ClockIcon },
                  {
                    label: '报名名额',
                    value: event.capacity ? `剩余 ${event.remaining} / 共 ${event.capacity} 人` : '不限',
                    icon: UsersIcon,
                  },
                ]}
              />

              {sessions.length ? (
                <section className="stack-4">
                  <div className="section-head">
                    <div className="section-head__text">
                      <h2 id="event-sessions" tabIndex={-1} className="t-h2">场次安排</h2>
                      <p className="t-caption">报名时可以选择具体场次，名额分别计算。</p>
                    </div>
                  </div>
                  <SessionChoices
                    event={event}
                    selectedId={selectedSession?.sessionId}
                    onChange={selectSession}
                  />
                </section>
              ) : null}
            </>
          ) : null}

          {error ? (
            error.status === 404 ? (
              <EmptyState
                icon={CalendarIcon}
                title="这个活动不存在或尚未公开"
                description="链接可能已经过期，或者活动还在草稿状态。可以回到活动广场查看正在开放的活动。"
                actions={
                  <ButtonLink href="/events" variant="primary" icon={ChevronLeftIcon}>
                    返回活动广场
                  </ButtonLink>
                }
              />
            ) : (
              <ErrorState
                title="活动详情无法加载"
                error={error}
                onRetry={() => void reload()}
                onBack={() => go('/events')}
              />
            )
          ) : null}

          {refreshError ? (
            <ErrorState
              title="活动详情更新暂未完成，正在显示此前内容"
              error={refreshError}
              onRetry={() => void reload()}
            />
          ) : null}
        </div>

        <aside className="pdetail__aside">
          {showSkeleton ? <SkeletonBlock className="pdetail-skeleton pdetail-skeleton--lead" /> : null}
          {event ? (
            <>
              <Panel className="event-booking-panel">
                <div className="stack-4">
                  <div className="stack-2">
                    <p className="t-label">{sessions.length ? '所选场次剩余名额' : '剩余报名名额'}</p>
                    <div className="booking-count">
                      <b className="booking-number">{scope?.remaining == null ? '—' : String(scope.remaining)}</b>
                      <span>个名额</span>
                    </div>
                    <p className="booking-outcome">{bookingOutcome}</p>
                    <p className="t-caption">
                      {`报名截止：${fullDateTime(event.registrationEnd) || '以活动通知为准'}`}
                    </p>
                    <p className="t-caption">
                      {`全活动已确认 ${event.confirmed}${event.capacity ? ` / ${event.capacity}` : ''} 人`}
                    </p>
                    {event.capacity ? (
                      <BarTrack
                        segments={[
                          {
                            label: '已确认',
                            value: event.confirmed ?? 0,
                            color: event.full ? 'var(--warning)' : 'var(--accent)',
                          },
                          {
                            label: '剩余',
                            value: Math.max(0, event.capacity - (event.confirmed ?? 0)),
                            color: 'transparent',
                          },
                        ]}
                      />
                    ) : null}
                    {event.waitlisted ? <p className="t-caption">{`当前候补 ${event.waitlisted} 人`}</p> : null}
                  </div>
                  <hr className="divider" />
                  <Button
                    variant={registrationOpen ? 'primary' : 'secondary'}
                    size="lg"
                    block
                    icon={registrationOpen ? CheckIcon : LockIcon}
                    disabled={!registrationOpen}
                    onClick={openRegistration}
                  >
                    {registerLabel}
                  </Button>
                  <p className="t-caption">
                    {registrationOpen
                      ? '提交后，请在凭证上查看是否已确认或进入候补。'
                      : '该活动已不再接受新的报名。'}
                  </p>
                </div>
              </Panel>
              <Panel>
                <div className="stack-3">
                  <p className="t-label">已经报名？</p>
                  <p className="t-caption">登录后用编号查询进度。由他人代报时，还需填写报名邮箱。</p>
                  <ButtonLink href="/status" variant="secondary" block icon={TargetIcon}>
                    查询我的状态
                  </ButtonLink>
                </div>
              </Panel>
            </>
          ) : null}
        </aside>
        {event ? (
          <div className="pdetail__more">
            <GuidanceCards items={GUIDANCE} title="参加须知" />

            {related.length ? (
              <section className="stack-4">
                <div className="section-head">
                  <div className="section-head__text">
                    <h2 className="t-h2">你可能也想参加</h2>
                  </div>
                </div>
                <div className="rail">
                  {related.map((item) => (
                    <ActivityRow key={item.eventId} event={rowEvent(item)} />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>

      {drawer ? (
        <RegistrationDrawer
          event={drawer.event}
          account={drawer.account}
          sessionId={drawer.sessionId}
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          onDone={onRegistered}
          onFeedback={setFeedback}
        />
      ) : null}
      <FeedbackRegion feedback={feedback} onDismiss={dismissFeedback} />
    </div>
  );
}
