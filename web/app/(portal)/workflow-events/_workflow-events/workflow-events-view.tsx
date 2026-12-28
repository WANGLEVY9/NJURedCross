'use client';

/**
 * `/workflow-events` — port of `public/app/portal/pages/workflow-events.js`
 * (131 lines, the last unmigrated portal route).
 *
 * Native order is kept end to end:
 *   1. a deep-linked `event`/`slot` is prechecked against the public detail and
 *      a closed, never-scheduled activity hands off to the closed-activity page
 *      before any booking chrome exists (:43-44);
 *   2. the public shift list drives one of four bodies — recurring duty, an
 *      ordinary group, a single non-blood activity, or the blood calendar (:84-93);
 *   3. the account region and the wish collection only exist for a signed-in
 *      visitor (:95, :118);
 *   4. a 60s countdown refreshes everything, and every guard that native checks
 *      before touching the page is checked here too (:129).
 *
 * There is no route guard on this path (native main.js:144 registers it as a bare
 * `portalPage`), so an anonymous visitor reads the same public calendar and is
 * asked to sign in only where a write needs an owner.
 *
 * Two native round trips are deliberately not reproduced: the `{fresh:true}`
 * duplicate list read inside `refreshAll` (:122) — the web API layer has no
 * in-tab cache (lib/api.ts:17-21), so `list.reload()` is already a network read —
 * and the `readMine().then(list.reload())` bootstrap (:117), because React
 * re-renders the shift panels from the account payload without a second read.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { isClosedActivity } from '@njuredcross/shared/activity-status';
import { registrationIsHistorical } from '@njuredcross/shared/blood-lifecycle';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { PageHead } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { getOverlaySnapshot } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { ShellLink } from '@/components/shell/shell-link';
import { usePortalSession } from '@/components/portal/session-gate';
import { request, type ErrorLike } from '@/lib/api';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { ClosedActivityView } from '@/components/portal/events/closed-activity';
import type { DetailEvent } from '@/components/portal/events/event-detail-model';
import {
  FeedbackRegion,
  WishCollection,
  errorFeedback,
  type Feedback,
  type Participant,
  type WishItem,
} from '@/components/portal/events/activity-bits';
import {
  beijingToday,
  workflowGroupFor,
  type WorkflowEvent,
  type WorkflowRegistration,
} from '@/components/portal/events/activity-semantics';
import { BloodCalendar, INITIAL_CALENDAR, type CalendarState } from './blood-calendar';
import { OrdinarySessions } from './ordinary-sessions';
import { RecordsRegion, type MutationSet } from './records';
import { ShiftDetail, type SubmitFeedback } from './shift-detail';
import {
  NO_EVENTS,
  NO_RECORDS,
  loadMine,
  loadWishes,
  loadWorkflowEvents,
  registerPath,
  wishlistPath,
  type MinePayload,
  type RegisterResponse,
  type WishesPayload,
} from './workflow-data';
import { loginPathFor, patchWorkflowQuery, readWorkflowQuery } from './workflow-query';

const ChevronLeftIcon = shellIcon('chevronLeft');

const ROUTE = '/workflow-events';
const EMPTY_PARTICIPANT: Participant = {};
const NO_ATTENDANCE: readonly never[] = Object.freeze([]);

interface Precheck {
  status: 'idle' | 'pending' | 'done' | 'error';
  event: DetailEvent | null;
  error: ErrorLike | null;
}

interface TransientFeedback extends SubmitFeedback {
  id: string;
}

/** `WorkflowRegistration.ordinary` is `unknown`; native reads `r.ordinary?.groupId` (:48). */
function recordGroupId(record: WorkflowRegistration): string {
  const ordinary = record.ordinary as { groupId?: string } | null | undefined;
  return ordinary?.groupId ?? '';
}

export function WorkflowEventsView() {
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();
  const query = useMemo(() => readWorkflowQuery(urlKey), [urlKey]);
  const { eventId, bloodOnly, recordsOnly, week, weekParam, registration: requestedCode } = query;
  const requestedEvent = eventId || query.slot;

  const [selectedId, setSelectedId] = useState(() => query.slot || eventId);
  const [recordsView, setRecordsView] = useState<'active' | 'history'>(query.records);
  const [recordsViewChosen, setRecordsViewChosen] = useState(query.recordsChosen);
  const [lastUrlKey, setLastUrlKey] = useState(urlKey);
  const [precheck, setPrecheck] = useState<Precheck>(() => ({
    status: requestedEvent && !recordsOnly ? 'pending' : 'idle',
    event: null,
    error: null,
  }));
  // Back, a shared link and our own replaceState all re-read the URL, so the
  // chosen shift and the records classification round-trip instead of drifting
  // (the sibling idiom at events/[eventId]/_eventId/event-detail-view.tsx:88-93).
  if (lastUrlKey !== urlKey) {
    setLastUrlKey(urlKey);
    setSelectedId(query.slot || eventId);
    setRecordsView(query.records);
    setRecordsViewChosen(query.recordsChosen);
    setPrecheck({ status: requestedEvent && !recordsOnly ? 'pending' : 'idle', event: null, error: null });
  }

  const { session, authenticated } = usePortalSession();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const dismissFeedback = useCallback(() => setFeedback(null), []);
  const [syncLabel, setSyncLabel] = useState('正在同步班次…');
  const [today, setToday] = useState(() => beijingToday(Date.now()));
  const [calendar, setCalendar] = useState<CalendarState>(() => ({ ...INITIAL_CALENDAR, week }));

  const [outcomes, setOutcomes] = useState<Record<string, string>>({});
  const [uncertain, setUncertain] = useState<readonly string[]>([]);
  const [acknowledgments, setAcknowledgments] = useState<Record<string, boolean>>({});
  const [submitFeedback, setSubmitFeedback] = useState<TransientFeedback | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [wishlist, setWishlist] = useState<readonly WishItem[]>([]);
  const [participant, setParticipant] = useState<Participant>(EMPTY_PARTICIPANT);
  const [participantReady, setParticipantReady] = useState(false);
  const [participantError, setParticipantError] = useState<ErrorLike | null>(null);

  const submittingRef = useRef(false);
  const mutationsRef = useRef<Set<string>>(new Set());
  const mutations: MutationSet = mutationsRef;
  const countdownRef = useRef(60);
  const listFailure = useRef<ErrorLike | null>(null);
  const mineFailure = useRef<ErrorLike | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  /* ------------------------------------------------------------ precheck */

  const [precheckTick, setPrecheckTick] = useState(0);
  useEffect(() => {
    if (!requestedEvent || recordsOnly) return;
    let alive = true;
    void (async () => {
      try {
        const payload = await request<{ event: DetailEvent }>(
          `/api/public/events/${encodeURIComponent(`workflow:${requestedEvent}`)}`,
        );
        if (!alive) return;
        const closed = isClosedActivity(payload.event) && !payload.event.scheduled;
        setPrecheck({ status: 'done', event: closed ? payload.event : null, error: null });
      } catch (error) {
        if (!alive) return;
        const failure = error as ErrorLike;
        // A 404 just means the shift is not a published activity: native swallows
        // it and renders the booking page anyway (:44).
        setPrecheck(
          failure?.status === 404
            ? { status: 'done', event: null, error: null }
            : { status: 'error', event: null, error: failure },
        );
      }
    })();
    return () => {
      alive = false;
    };
  }, [requestedEvent, recordsOnly, precheckTick]);

  const retryPrecheck = useCallback(() => {
    setPrecheck({ status: 'pending', event: null, error: null });
    setPrecheckTick((value) => value + 1);
  }, []);

  const blocked = precheck.status === 'pending' || precheck.status === 'error' || precheck.event !== null;

  /* -------------------------------------------------------------- regions */

  const loadList = useCallback(async () => {
    try {
      const events = await loadWorkflowEvents();
      listFailure.current = null;
      countdownRef.current = 60;
      setSyncLabel('班次已更新');
      return events;
    } catch (error) {
      listFailure.current = error as ErrorLike;
      throw error;
    }
  }, []);

  const loadAccount = useCallback(async () => {
    try {
      const { mine, wishlist: wishes } = await loadMine();
      mineFailure.current = null;
      if (wishes) setWishlist(wishes);
      // An uncertain submit is resolved by the next account read, exactly as
      // native's `uncertainOutcomes` loop does (:51). The patch is computed
      // outside the updater so the updater stays pure under StrictMode.
      const resolved: Record<string, string> = {};
      for (const record of mine.registrations) {
        if (uncertain.includes(record.eventId)) {
          resolved[record.eventId] = `已查到报名记录：${record.result || record.status}。请查看下方进度。`;
        }
      }
      if (Object.keys(resolved).length) {
        setUncertain((previous) => previous.filter((id) => !(id in resolved)));
        setOutcomes((previous) => ({ ...previous, ...resolved }));
      }
      if (recordsOnly && requestedCode && !recordsViewChosen) {
        const target = mine.registrations.find((record) => record.code === requestedCode);
        setRecordsView(target && registrationIsHistorical(target) ? 'history' : 'active');
        setRecordsViewChosen(true);
      }
      setParticipant(mine.participant ?? EMPTY_PARTICIPANT);
      setParticipantReady(true);
      setParticipantError(null);
      return mine;
    } catch (error) {
      const failure = error as ErrorLike;
      mineFailure.current = failure;
      setParticipantError(failure);
      throw error;
    }
  }, [uncertain, recordsOnly, requestedCode, recordsViewChosen]);

  const loadWishRegion = useCallback(async () => {
    const payload = await loadWishes();
    setWishlist(payload.items);
    return payload;
  }, []);

  const list = useAsyncRegion<WorkflowEvent[]>({ load: loadList, lazy: blocked });
  const account = useAsyncRegion<MinePayload>({ load: loadAccount, lazy: blocked || !authenticated });
  const wishes = useAsyncRegion<WishesPayload>({ load: loadWishRegion, lazy: blocked || !authenticated });
  const { reload: reloadList } = list;
  const { reload: reloadAccount } = account;
  const { reload: reloadWishes } = wishes;

  const rows = list.data ?? NO_EVENTS;
  const registrations = account.data?.registrations ?? NO_RECORDS;
  const attendanceRequests = account.data?.attendanceRequests ?? NO_ATTENDANCE;

  /* ------------------------------------------------------------- selection */

  const legacyBlood = useMemo(
    () => (eventId ? rows.find((event) => event.id === eventId)?.blood : undefined),
    [rows, eventId],
  );
  const ordinaryGroup = useMemo(
    () => workflowGroupFor(rows, eventId || null, selectedId || null),
    [rows, eventId, selectedId],
  );
  const recurring = useMemo(
    () => rows.find((event) => event.id === eventId || event.id === selectedId)?.recurringDuty === true,
    [rows, eventId, selectedId],
  );
  // A stable string list, not a fresh Set: the memo below must not invalidate on
  // every poll (react-hooks/exhaustive-deps prefers joined keys over Set identity).
  const recurringGroupKey = useMemo(
    () => (recurring ? rows.filter((event) => event.recurringDuty).map((event) => event.ordinary?.groupId ?? '').join('|') : null),
    [rows, recurring],
  );
  const events = useMemo(() => {
    if (recurring) return rows.filter((event) => event.recurringDuty);
    if (ordinaryGroup) return rows.filter((event) => event.ordinary?.groupId === ordinaryGroup);
    if (eventId && !legacyBlood) return rows.filter((event) => event.id === eventId);
    if (bloodOnly || legacyBlood) return rows.filter((event) => event.blood);
    return rows;
  }, [rows, recurring, ordinaryGroup, eventId, legacyBlood, bloodOnly]);
  const blood = useMemo(() => events.filter((event) => event.blood), [events]);
  const nonBlood = useMemo(() => events.filter((event) => !event.blood), [events]);
  const selected = events.find((event) => event.id === selectedId);
  const calendarBranch = !(eventId && !legacyBlood) && blood.length > 0;

  // Native advances a scheduled deep link to the first open shift inside the
  // list render (:83); an effect keeps the same decision out of the render phase.
  useEffect(() => {
    if (selectedId !== eventId || !events.some((event) => event.scheduled)) return;
    if (events.find((event) => event.id === selectedId)?.registrationOpen) return;
    const replacement = events.find((event) => event.registrationOpen)?.id;
    if (replacement) setSelectedId(replacement);
  }, [events, selectedId, eventId]);

  // A redraw rebuilds native's feedback strip from `outcomes` (:72), so the
  // transient pending/error wording lives only until the next successful read.
  useEffect(() => {
    if (!list.data) return;
    setSubmitFeedback(null);
    setToday(beijingToday(Date.now()));
  }, [list.data]);

  /* -------------------------------------------------------------- refresh */

  const refreshAll = useCallback(
    async ({ fresh = false }: { fresh?: boolean } = {}) => {
      if (fresh && (submittingRef.current || mutationsRef.current.size)) return;
      const reads: Promise<unknown>[] = authenticated ? [reloadAccount(), reloadWishes()] : [];
      await Promise.all(reads);
      // `reload()` resolves void, so the failure is recorded by the load wrapper
      // instead of being read back from a `.region__refresh-error` node (:124).
      if (authenticated && mineFailure.current) throw new Error('报名记录暂未刷新');
      await reloadList();
      if (listFailure.current) throw new Error('班次暂未刷新');
    },
    [authenticated, reloadAccount, reloadWishes, reloadList],
  );

  const manualRefresh = useCallback(() => {
    void refreshAll({ fresh: true }).catch((error: ErrorLike) => setFeedback(errorFeedback(error, '刷新暂未完成')));
  }, [refreshAll]);

  const retryMine = useCallback(() => {
    void (async () => {
      await reloadAccount();
      if (mineFailure.current) {
        setFeedback(errorFeedback(mineFailure.current, '个人资料读取失败'));
        return;
      }
      await reloadList();
    })();
  }, [reloadAccount, reloadList]);

  const recheck = useCallback(() => {
    void refreshAll({ fresh: true }).catch((error: ErrorLike) => setFeedback(errorFeedback(error, '资料核对暂未完成')));
  }, [refreshAll]);

  useEffect(() => {
    const profileChanged = () => {
      if (authenticated) void refreshAll({ fresh: true }).catch(() => {});
    };
    window.addEventListener('account-profile-updated', profileChanged);
    return () => window.removeEventListener('account-profile-updated', profileChanged);
  }, [authenticated, refreshAll]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden || submittingRef.current || mutationsRef.current.size) return;
      // An open Drawer/Sheet/Modal is the web counterpart of native's open
      // `<details>` and select-menu guards: never redraw under a live draft.
      if (getOverlaySnapshot().length) return;
      if (document.querySelector('.select-menu__trigger[aria-expanded="true"], .workflow-page details[open]')) return;
      if (document.activeElement?.matches('.workflow-page input, .workflow-page textarea, .workflow-page select')) return;
      countdownRef.current -= 1;
      if (countdownRef.current > 0) return;
      countdownRef.current = 60;
      void refreshAll({ fresh: true }).catch(() => setSyncLabel('刷新暂未完成，稍后重试'));
    }, 1000);
    return () => clearInterval(timer);
  }, [refreshAll]);

  useEffect(() => {
    void timeBrowserPhase(
      ROUTE,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    return observePageResources();
  }, []);

  /* --------------------------------------------------------------- writes */

  const register = useCallback(
    (event: WorkflowEvent) => {
      const id = event.id;
      if (submittingRef.current || outcomes[id]) return;
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitFeedback({ id, state: 'pending', text: '正在提交报名，请稍候…' });
      void (async () => {
        try {
          // Native throws from the body factory before the request (:76); the
          // button is disabled until the tick exists, so this is a safety net.
          if (!acknowledgments[id]) throw new Error('请先阅读并确认参与须知');
          const response = await request<RegisterResponse>(registerPath(id), {
            method: 'POST',
            body: { consent: true },
          });
          const confirmed = response?.result?.status === '报名成功';
          const text = confirmed ? '报名成功。' : '报名已提交。';
          setOutcomes((previous) => ({ ...previous, [id]: text }));
          setSubmitFeedback({ id, state: 'success', text });
          setFeedback({
            tone: 'success',
            title: confirmed ? '报名成功' : '报名已提交',
            message: confirmed ? '名额已确认。' : '可查看报名记录。',
          });
          try {
            await refreshAll();
          } catch {
            setSubmitFeedback({ id, state: 'success', text: '报名已提交，记录稍后更新。' });
          }
        } catch (error) {
          const failure = error as ErrorLike;
          const isUncertain = failure?.status === 0 || (failure?.status ?? 0) >= 500;
          const text = isUncertain
            ? '提交结果确认中，稍后可在报名记录中查看。'
            : `报名未完成：${failure?.message ?? ''}`;
          setSubmitFeedback({ id, state: isUncertain ? 'uncertain' : 'error', text });
          if (isUncertain) {
            setOutcomes((previous) => ({ ...previous, [id]: text }));
            setUncertain((previous) => (previous.includes(id) ? previous : [...previous, id]));
          }
          setFeedback({
            tone: isUncertain ? 'warning' : 'error',
            title: isUncertain ? '提交结果待确认' : '报名未完成',
            message: text,
          });
        } finally {
          submittingRef.current = false;
          setSubmitting(false);
        }
      })();
    },
    [acknowledgments, outcomes, refreshAll],
  );

  const toggleWishlist = useCallback(
    async (event: WorkflowEvent) => {
      const subscribed = wishlist.some((item) => item.eventId === event.id);
      try {
        await request(wishlistPath(event.id), { method: subscribed ? 'DELETE' : 'POST', body: {} });
        setFeedback({ tone: 'success', title: subscribed ? '已取消提醒' : '已加入心愿清单' });
        await refreshAll();
      } catch (error) {
        setFeedback(errorFeedback(error as ErrorLike, '操作未完成'));
      }
    },
    [wishlist, refreshAll],
  );

  const cancelWish = useCallback(
    async (item: WishItem) => {
      try {
        await request(wishlistPath(item.eventId), { method: 'DELETE', body: {} });
        await refreshAll();
        setFeedback({ tone: 'success', title: '已取消空位提醒' });
      } catch (error) {
        setFeedback(errorFeedback(error as ErrorLike, '取消未完成'));
      }
    },
    [refreshAll],
  );

  /* ------------------------------------------------------------ navigation */

  const focusDetail = useCallback(() => {
    const node = detailRef.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, []);

  const showOrdinary = useCallback(
    (event: WorkflowEvent, options?: { focus?: boolean }) => {
      setSelectedId(event.id);
      patchWorkflowQuery({ event: event.id, slot: event.id });
      if (options?.focus !== false) focusDetail();
      if (authenticated) void reloadAccount();
    },
    [authenticated, focusDetail, reloadAccount],
  );

  const showBlood = useCallback(
    (event: WorkflowEvent, options?: { focus?: boolean }) => {
      setSelectedId(event.id);
      patchWorkflowQuery({ slot: event.id, week: calendar.week, type: 'blood' });
      if (options?.focus !== false) focusDetail();
      if (authenticated) void reloadAccount();
    },
    [authenticated, calendar.week, focusDetail, reloadAccount],
  );

  const returnToCalendar = useCallback(() => {
    const root = pageRef.current;
    if (!root) return;
    const slot = [...root.querySelectorAll<HTMLElement>('.blood-calendar__slot')].find(
      (node) => node.dataset.eventId === selectedId,
    );
    const target =
      (slot?.getClientRects().length ? slot : null) ??
      root.querySelector<HTMLElement>('.blood-calendar__date[aria-pressed="true"]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ behavior: 'instant', block: 'center' });
  }, [selectedId]);

  const viewRecords = useCallback(() => {
    const target = document.querySelector<HTMLElement>('#workflow-records');
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, []);

  const chooseRecordsView = useCallback(
    (value: 'active' | 'history') => {
      setRecordsView(value);
      setRecordsViewChosen(true);
      patchWorkflowQuery({ records: value });
      if (authenticated) void reloadAccount();
    },
    [authenticated, reloadAccount],
  );

  /* ---------------------------------------------------------------- render */

  const feedbackFor = useCallback(
    (id: string): SubmitFeedback => {
      if (submitFeedback && submitFeedback.id === id) return { state: submitFeedback.state, text: submitFeedback.text };
      if (uncertain.includes(id)) return { state: 'uncertain', text: outcomes[id] ?? '' };
      if (outcomes[id]) return { state: 'success', text: outcomes[id] };
      return { state: '', text: '' };
    },
    [submitFeedback, uncertain, outcomes],
  );

  const shiftProps = useCallback(
    (event: WorkflowEvent) => ({
      event,
      registrations,
      participant,
      participantReady,
      participantError,
      authenticated,
      session,
      subscribed: wishlist.some((item) => item.eventId === event.id),
      acknowledged: Boolean(acknowledgments[event.id]),
      outcome: outcomes[event.id] ?? '',
      feedback: feedbackFor(event.id),
      submitting,
      loginHref: loginPathFor(event, calendar.week),
      onAcknowledge: (checked: boolean) => setAcknowledgments((previous) => ({ ...previous, [event.id]: checked })),
      onRegister: () => register(event),
      onRetryMine: retryMine,
      onRecheck: recheck,
      onToggleWishlist: () => toggleWishlist(event),
      onFeedback: setFeedback,
      onRefresh: refreshAll,
      onViewRecords: viewRecords,
    }),
    [
      registrations,
      participant,
      participantReady,
      participantError,
      authenticated,
      session,
      wishlist,
      acknowledgments,
      outcomes,
      feedbackFor,
      submitting,
      calendar.week,
      register,
      retryMine,
      recheck,
      toggleWishlist,
      refreshAll,
      viewRecords,
    ],
  );

  const matchesRecord = useCallback(
    (record: WorkflowRegistration) => {
      if (recordsOnly && requestedCode) return record.code === requestedCode;
      if (recurringGroupKey !== null) return recurringGroupKey.split('|').includes(recordGroupId(record));
      if (ordinaryGroup) return recordGroupId(record) === ordinaryGroup;
      return !selectedId || record.eventId === selectedId;
    },
    [recordsOnly, requestedCode, recurringGroupKey, ordinaryGroup, selectedId],
  );

  const visibleRecords = useMemo(
    () =>
      registrations
        .filter(matchesRecord)
        .filter((record) => !recordsOnly || (recordsView === 'history') === registrationIsHistorical(record)),
    [registrations, matchesRecord, recordsOnly, recordsView],
  );

  if (precheck.status === 'pending') {
    return (
      <div className="view workflow-page shell-container stack-6" role="status" aria-label="正在读取活动">
        <SkeletonBlock className="workflow-skeleton" />
      </div>
    );
  }

  if (precheck.status === 'error') {
    return (
      <div className="view workflow-page shell-container stack-6">
        <ErrorState title="活动暂时无法读取" error={precheck.error} onRetry={retryPrecheck} />
      </div>
    );
  }

  if (precheck.event) {
    return (
      <>
        <ClosedActivityView event={precheck.event} />
        <FeedbackRegion feedback={feedback} onDismiss={dismissFeedback} />
      </>
    );
  }

  let listBody: ReactNode = null;
  if (list.data) {
    if (!events.length) {
      listBody = (
        <EmptyState
          title={eventId ? '该活动暂未开放报名' : '暂无开放活动'}
          description="活动需要完成审批并发布后才能报名。"
          actions={
            eventId ? (
              <ButtonLink href="/workflow-events" variant="secondary">
                查看全部流程活动
              </ButtonLink>
            ) : undefined
          }
        />
      );
    } else if (ordinaryGroup) {
      listBody = (
        <div className="stack-5">
          {events.some((event) => event.scheduled) ? (
            <BloodCalendar
              events={events}
              registrations={registrations}
              selectedId={selectedId}
              today={today}
              state={calendar}
              onStateChange={setCalendar}
              onSelect={showOrdinary}
            />
          ) : (
            <OrdinarySessions
              events={events}
              registrations={registrations}
              selectedId={selectedId}
              onSelect={showOrdinary}
            />
          )}
          <div className="workflow-detail-anchor" ref={detailRef} tabIndex={-1}>
            {selected ? <ShiftDetail key={selected.id} {...shiftProps(selected)} /> : null}
          </div>
        </div>
      );
    } else if (!calendarBranch) {
      listBody = (
        <div className="stack-5">
          {events.map((event) => (
            <ShiftDetail key={event.id} {...shiftProps(event)} />
          ))}
        </div>
      );
    } else {
      listBody = (
        <div className="stack-5">
          <BloodCalendar
            events={blood}
            registrations={registrations}
            selectedId={selectedId}
            today={today}
            state={calendar}
            onStateChange={setCalendar}
            onSelect={showBlood}
          />
          <div className="stack-5 workflow-detail-anchor" ref={detailRef} tabIndex={-1}>
            {selected ? (
              <>
                <div className="booking-return">
                  <p>已选班次 · 核对下方安排与个人信息后提交</p>
                  <Button variant="ghost" icon={ChevronLeftIcon} onClick={returnToCalendar}>
                    返回日历
                  </Button>
                </div>
                <ShiftDetail key={selected.id} {...shiftProps(selected)} />
              </>
            ) : null}
          </div>
          {nonBlood.map((event) => (
            <ShiftDetail key={event.id} {...shiftProps(event)} />
          ))}
        </div>
      );
    }
  }

  const recordsRegion = account.data ? (
    <RecordsRegion
      records={visibleRecords}
      recordsOnly={recordsOnly}
      recordsView={recordsView}
      onRecordsView={chooseRecordsView}
      attendanceRequests={attendanceRequests}
      profile={account.data.profile}
      showProfile={!eventId}
      mutations={mutations}
      onFeedback={setFeedback}
      refreshAll={refreshAll}
    />
  ) : null;

  return (
    <div className="view workflow-page shell-container stack-6" ref={pageRef}>
      <ShellLink href="/events" className="workflow-back">
        <ChevronLeftIcon className="ico ico--sm" aria-hidden />
        <span>活动广场</span>
      </ShellLink>
      <PageHead
        title={
          recordsOnly
            ? '我的报名与签到'
            : eventId
              ? '选择班次，确认参与'
              : bloodOnly || weekParam
                ? '献血车报名日历'
                : '我的活动与班次'
        }
        description={
          recordsOnly ? '每一次参与，都有清晰的下一步。' : '找到合适的时间与地点，让一次参与从这里开始。'
        }
      />
      <div className="row-between row-wrap booking-sync">
        <span className="t-caption" aria-live="off">
          {syncLabel}
        </span>
        <Button variant="secondary" size="sm" onClick={manualRefresh}>
          刷新班次
        </Button>
      </div>
      {recordsOnly ? (
        <>
          {account.loading && !account.loaded ? <SkeletonBlock className="workflow-skeleton" /> : null}
          {recordsRegion}
          {account.error ? (
            <ErrorState title="报名记录暂时无法读取" error={account.error} onRetry={reloadAccount} />
          ) : null}
          {account.refreshError ? (
            <div data-slot="region-refresh-error">
              <ErrorState title="报名记录暂时无法读取" error={account.refreshError} onRetry={reloadAccount} />
            </div>
          ) : null}
          <ButtonLink href="/workflow-events?type=blood" variant="secondary">
            浏览献血车日历
          </ButtonLink>
        </>
      ) : (
        <>
          {list.loading && !list.loaded ? <SkeletonBlock className="workflow-skeleton" /> : null}
          {listBody}
          {list.error ? <ErrorState title="班次暂时无法读取" error={list.error} onRetry={reloadList} /> : null}
          {list.refreshError ? (
            <div data-slot="region-refresh-error">
              <ErrorState title="班次暂时无法读取" error={list.refreshError} onRetry={reloadList} />
            </div>
          ) : null}
          {authenticated ? (
            <>
              {account.loading && !account.loaded ? <SkeletonBlock className="workflow-skeleton" /> : null}
              {recordsRegion}
              {account.error ? (
                <ErrorState title="报名记录暂时无法读取" error={account.error} onRetry={reloadAccount} />
              ) : null}
              {account.refreshError ? (
                <div data-slot="region-refresh-error">
                  <ErrorState title="报名记录暂时无法读取" error={account.refreshError} onRetry={reloadAccount} />
                </div>
              ) : null}
              {wishes.loading && !wishes.loaded ? <SkeletonBlock className="workflow-skeleton" /> : null}
              {wishes.data ? (
                <WishCollection
                  events={wishes.data.events}
                  items={wishes.data.items}
                  onCancel={(item) => (
                    <Button variant="ghost" size="sm" onClick={() => void cancelWish(item)}>
                      取消提醒
                    </Button>
                  )}
                />
              ) : null}
              {wishes.error ? (
                <ErrorState title="心愿清单暂时无法读取" error={wishes.error} onRetry={reloadWishes} />
              ) : null}
              {wishes.refreshError ? (
                <div data-slot="region-refresh-error">
                  <ErrorState title="心愿清单暂时无法读取" error={wishes.refreshError} onRetry={reloadWishes} />
                </div>
              ) : null}
            </>
          ) : null}
        </>
      )}
      <FeedbackRegion feedback={feedback} onDismiss={dismissFeedback} />
    </div>
  );
}