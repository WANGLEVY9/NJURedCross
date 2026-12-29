'use client';

/**
 * 我的状态 (`/status`) — port of public/app/portal/pages/status.js (209 lines).
 *
 * This is a registration-lookup page, not a health/status page. One endpoint,
 * POST /api/public/registrations/lookup, fired only by the 查询状态 button or
 * Enter in either field. No polling, no auto-refresh, no retry loop.
 *
 * Gate: main.js registers /status without a guard; status.js:199 swaps the form
 * for `loginRequiredPanel` while the header stays. So: soft gate via
 * usePortalSession + PortalLoginPanel, never PortalGate. A 401 mid-lookup DOES
 * leave for /login — native status.js:150 calls redirectIfAuthError, ported as
 * useAuthRedirect (unlike /tasks, which deliberately keeps the visitor).
 *
 * Telemetry: `request()` self-reports the single `api` phase (see lookup-data).
 * This page owns only `paint` (double rAF); PortalShell already mounts
 * observePageResources and the `session` phase.
 *
 * Failure faces, all native-verbatim:
 *   404        → EmptyState 没有找到匹配的记录 + 重新报名 (primary, /events)
 *   429        → Notice warning 查询过于频繁 with the server message
 *   timeout    → lookup-data arms native's 12s read deadline (api.js:181/198);
 *                the 408 surfaces as the generic face with 数据加载超时，请重试。
 *   anything else → back to the idle EmptyState + reportError as a fixed
 *                   role="status" Notice (web has no toast primitive; the
 *                   tasks-view feedback pattern, native duration 8000ms)
 *   AbortError → silent, exactly as toast.js:142.
 *
 * Deliberate deviation: native runWithLoading returns undefined when a lookup
 * is already in flight, so Enter-during-load threw a TypeError toast. busyRef
 * keeps one request in flight instead; the button's busy face is unchanged.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { fullDateTime } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink, IconButton } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';
import { PortalLoginPanel, useAuthRedirect, usePortalSession } from '@/components/portal/session-gate';
import { ApiError, type ErrorLike } from '@/lib/api';
import { shake } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import { lookupRegistration, type RegistrationLookup } from './lookup-data';
import { StatusDefinitionList } from './definition-list';
import { Letterhead } from '@/components/portal/service-letterhead';
import { StatusTimeline } from './status-timeline';

const ChevronLeftIcon = shellIcon('chevronLeft');
const LockIcon = shellIcon('lock');
const TargetIcon = shellIcon('target');
const MailIcon = shellIcon('mail');
const SearchIcon = shellIcon('search');
const HelpIcon = shellIcon('help');
const CalendarIcon = shellIcon('calendar');
const ArrowRightIcon = shellIcon('arrowRight');
const CloseIcon = shellIcon('close');

/** status.js:90 — the native validation regex, verbatim. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Result =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; registration: RegistrationLookup }
  | { kind: 'notfound' }
  | { kind: 'ratelimited'; message: string };

interface Feedback {
  tone: NoticeTone;
  title: string;
  message: string;
}

/** reportError (toast.js:141-147) → one fixed, self-dismissing polite region. */
function StatusFeedback({ feedback, onDismiss }: { feedback: Feedback | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(onDismiss, 8000);
    return () => clearTimeout(timer);
  }, [feedback, onDismiss]);
  if (!feedback) return null;
  return (
    <div className="status-feedback" role="status" aria-live="polite" aria-atomic="true">
      <Notice tone={feedback.tone} title={feedback.title}>
        {feedback.message}
      </Notice>
      <IconButton label="关闭提示" icon={CloseIcon} variant="ghost" size="sm" onClick={onDismiss} />
    </div>
  );
}

/**
 * The success panel (status.js:108-147). Native builds `panel panel--raised`
 * with a label+h2 head, a definition list / divider / timeline body and a
 * caption+ghost-button foot. The frozen Panel provides the frame; `flush`
 * hands the head/body padding to site.css so the native panel__head /
 * panel__body / panel__foot geometry is reproduced 1:1.
 *
 * Tone logic is native's explicit ternary (status.js:122-124), not statusTone:
 * cancelled → error; 已签到/已确认 → success; everything else (including 未知)
 * → warning; live only for 候补. The tone words are the shared vocabulary and
 * StatusIndicator owns the colours, so no colour is mapped here.
 */
function LookupResult({ registration }: { registration: RegistrationLookup }) {
  const cancelled = Boolean(registration.cancelledAt);
  const label = cancelled ? '已取消' : registration.status || '未知';
  const tone = cancelled
    ? 'error'
    : registration.status === '已签到' || registration.status === '已确认'
      ? 'success'
      : 'warning';
  const live = !cancelled && registration.status === '候补';

  return (
    <Panel
      className="status-result"
      flush
      footer={
        <div className="status-result__foot">
          <span className="t-caption">需要取消报名或修改信息？请联系活动负责人，以便候补同学及时递补。</span>
          <ButtonLink className="status-result__more" href="/events" variant="ghost" size="sm" iconAfter={ArrowRightIcon}>
            浏览其他活动
          </ButtonLink>
        </div>
      }
    >
      <header className="status-result__head">
        <div className="status-result__heading">
          <p className="t-label">查询结果</p>
          <h2 className="t-h2">{registration.eventName}</h2>
        </div>
        <StatusIndicator label={label} tone={tone} live={live} />
      </header>
      <div className="status-result__body stack-5">
        <StatusDefinitionList
          rows={[
            ['报名编号', <code className="t-data" key="code">{registration.code}</code>],
            ['活动状态', registration.eventStatus || '—'],
            ['活动时间', fullDateTime(registration.startAt)],
            ['地点', registration.location || '待公布'],
            registration.status === '候补' ? ['候补顺序', `第 ${registration.waitlist} 位`] : null,
          ]}
        />
        <hr className="status-divider" />
        <StatusTimeline registration={registration} />
      </div>
    </Panel>
  );
}

export function StatusView() {
  const pathname = usePathname();
  const route = pathname || '/status';
  const searchParams = useSearchParams();
  /** status.js:51 — ?code= prefills the code field; status.js:206 focuses email once. */
  const initialCode = searchParams.get('code') || '';
  const { authenticated, ready } = usePortalSession();
  const redirectIfAuthError = useAuthRedirect();

  const codeRef = useRef<FieldHandle>(null);
  const emailRef = useRef<FieldHandle>(null);
  const busyRef = useRef(false);
  const focusedRef = useRef(false);
  const resultRef = useRef<HTMLDivElement>(null);

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const dismiss = useCallback(() => setFeedback(null), []);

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

  // status.js:204-207 — showIdle() once the signed-in face is up. The session
  // is live (onSessionChange), so a sign-out elsewhere clears the region and a
  // sign-in elsewhere seeds idle without a reload; a completed lookup is kept.
  useEffect(() => {
    if (!ready) return;
    if (!authenticated) {
      setResult(null);
      return;
    }
    setResult((current) => current ?? { kind: 'idle' });
  }, [ready, authenticated]);

  useEffect(() => {
    if (!result || result.kind === 'loading' || result.kind === 'idle') return;
    // Keep focus with a visitor who already moved outside this form.
    if (document.activeElement !== document.body && !document.activeElement?.closest('.status-form')) return;
    resultRef.current?.focus({ preventScroll: true });
    resultRef.current?.scrollIntoView({ block: 'nearest' });
  }, [result]);

  // status.js:206 — one rAF focus on the email field when ?code= arrived.
  useEffect(() => {
    if (!ready || !authenticated || !initialCode || focusedRef.current) return;
    focusedRef.current = true;
    const frame = requestAnimationFrame(() => emailRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [ready, authenticated, initialCode]);

  const lookup = useCallback(async () => {
    // Native quirk guarded: runWithLoading returns undefined while loading, so
    // a second Enter used to surface a TypeError toast. One request in flight.
    if (busyRef.current) return;
    const codeField = codeRef.current;
    const emailField = emailRef.current;
    codeField?.setError(null);
    emailField?.setError(null);
    const code = (codeField?.value ?? '').trim();
    const email = (emailField?.value ?? '').trim();

    let invalid: FieldHandle | null = null;
    if (!code) {
      codeField?.setError('请填写报名编号');
      invalid = codeField;
    }
    if (email && !EMAIL_PATTERN.test(email)) {
      emailField?.setError('请填写有效的邮箱地址');
      invalid = invalid ?? emailField;
    }
    if (invalid) {
      // Native shakes the whole field node (primitives.js field), not the input.
      const node = invalid.control?.closest('[data-slot="field"]') ?? invalid.control;
      shake(node instanceof HTMLElement ? node : null);
      invalid.focus();
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setResult({ kind: 'loading' });
    try {
      const registration = await lookupRegistration(code, email);
      const unchanged = (codeField?.value ?? '').trim() === code && (emailField?.value ?? '').trim() === email;
      setResult(unchanged ? { kind: 'found', registration } : { kind: 'idle' });
    } catch (error) {
      // status.js:150 — a 401 leaves for /login; native clears the slot first.
      if (redirectIfAuthError(error as ErrorLike)) {
        setResult(null);
        return;
      }
      if (error instanceof ApiError && error.status === 404) {
        setResult({ kind: 'notfound' });
        return;
      }
      if (error instanceof ApiError && error.isRateLimited) {
        setResult({ kind: 'ratelimited', message: error.message });
        return;
      }
      setResult({ kind: 'idle' });
      const failure = error as ErrorLike & { name?: string };
      if (failure?.name !== 'AbortError') {
        setFeedback({
          tone: 'error',
          title: failure?.status === 0 ? '网络连接中断' : '查询未完成',
          message: failure?.message || '请稍后重试，或联系平台管理员。',
        });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [redirectIfAuthError]);

  return (
    <div className="view status-page shell-container">
      <div className="status-formpage">
        <header className="status-head letter-title">
          <Letterhead service="/status" />
          <ShellLink className="status-back t-caption t-muted" href="/">
            <ChevronLeftIcon aria-hidden className="ico ico--sm" />
            <span>返回首页</span>
          </ShellLink>
          <div className="status-head__eyebrow">
            <p className="t-label status-head__label">我的状态</p>
            <Badge tone="accent" icon={LockIcon}>
              {authenticated ? '报名查询' : '需要登录'}
            </Badge>
          </div>
          <h1 className="t-h1 status-head__title">查询我的报名与候补进度</h1>
          <p className="status-prose">{authenticated ? '输入报名编号，查看确认状态、候补顺序和签到记录。' : '请先登录，再查询报名状态、候补顺序和签到记录。'}</p>
        </header>

        {!ready ? (
          <div className="stack-4" role="status" aria-label="正在校验登录状态">
            <SkeletonBlock className="status-skeleton" />
            <SkeletonBlock className="status-skeleton" />
          </div>
        ) : !authenticated ? (
          <PortalLoginPanel what="查询我的记录" hint="登录后可以直接在会员中心看到全部报名、投稿与温暖连接记录。" />
        ) : (
          <Panel className="status-form">
            <div className="stack-4">
              {/* Field has no onKeyDown prop; Enter bubbles from either input,
                  matching the two native keydown listeners (status.js:171-176). */}
              <div
                className="status-formgrid"
                onInput={() => { if (!busy) setResult({ kind: 'idle' }); }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) void lookup();
                }}
              >
                <Field
                  ref={codeRef}
                  label="报名编号"
                  name="code"
                  required
                  placeholder="REG-XXXXXXXX-XXXXXX"
                  defaultValue={initialCode}
                  icon={TargetIcon}
                  hint="可在报名凭证或确认邮件中找到。"
                />
                <Field
                  ref={emailRef}
                  label="报名邮箱"
                  name="email"
                  type="email"
                  placeholder="your_id@smail.nju.edu.cn"
                  icon={MailIcon}
                  hint="仅在他人代报时填写报名所用的邮箱。"
                />
              </div>
              <div className="status-form__actions">
                <ShellLink className="status-records" href="/me?view=records">找不到编号？查看我的报名 <ArrowRightIcon aria-hidden /></ShellLink>
                <Button variant="primary" icon={SearchIcon} loading={busy} onClick={() => void lookup()}>
                  查询状态
                </Button>
              </div>
            </div>
          </Panel>
        )}

        {authenticated && result && result.kind !== 'idle' ? (
          <div ref={resultRef} className="stack-5 status-outcome" role="region" aria-label="查询结果" tabIndex={-1}>
            {result?.kind === 'loading' ? (
              <div role="status" aria-label="正在查询报名记录">
                <SkeletonBlock className="status-skeleton" />
              </div>
            ) : null}
            {result?.kind === 'notfound' ? (
              <EmptyState
                icon={HelpIcon}
                title="没有找到匹配的记录"
                description="请核对含 REG- 前缀的完整编号。由他人代报时，请同时填写报名时使用的邮箱。"
                actions={
                  <ButtonLink href="/events" variant="primary" icon={CalendarIcon}>
                    重新报名
                  </ButtonLink>
                }
              />
            ) : null}
            {result?.kind === 'ratelimited' ? (
              <Notice tone="warning" title="查询过于频繁">
                {result.message}
              </Notice>
            ) : null}
            {result?.kind === 'found' ? <LookupResult registration={result.registration} /> : null}
          </div>
        ) : null}
      </div>
      <StatusFeedback feedback={feedback} onDismiss={dismiss} />
    </div>
  );
}
