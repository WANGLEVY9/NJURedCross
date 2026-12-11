'use client';

/**
 * Shared birthday-blessing letter surface — port of public/app/portal/blessing-letter.js.
 *
 * Consumed by both /community (or its /warmth alias) and /me, so the letter, the
 * report-status notice and the two letter overlays exist exactly once.
 *
 * Frozen-contract mapping (web/NOTES.md §11.8):
 *   renderBlessingLetter      → <BlessingLetter> (pure, reusable inline or in an overlay)
 *   openBlessingLetterModal   → <BlessingLetterDrawer>  (Drawer, not native Modal:
 *                               Modal is reserved for irreversible confirmations)
 *   openBlessingReportDialog  → <BlessingReportDrawer>  (Drawer + draft guard)
 *
 * This module is also the base of the shared layer's dependency graph, so it owns
 * the layer's public vocabulary: the two item shapes, the feedback sink that
 * replaces the native toast (no toast primitive exists in web yet), the auth
 * redirect and the Asia/Shanghai display formatter.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { cn } from '@/lib/cn';
import { ApiError, request, type ErrorLike } from '@/lib/api';
import { shake } from '@/lib/motion';
import { leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';

const AlertIcon = shellIcon('alert');
const ShieldIcon = shellIcon('shield');
const CheckIcon = shellIcon('check');

/* --------------------------------------------------------------------------
   Public vocabulary
   -------------------------------------------------------------------------- */

/** One row of `GET /api/public/warmth/blessings/mine` (server.js:4874-4882). */
export interface WrittenBlessing {
  id: string;
  status?: string;
  content?: string;
  excerpt?: string;
  submittedAt?: string | null;
  delivery?: string;
  deliveryKey?: string;
  nickname?: string;
  campus?: string;
  senderCampus?: string;
  reviewNote?: string;
  previousReviewNote?: string;
  friendNickname?: string;
  friendBirthdayCalendar?: string;
  friendBirthday?: string;
  friendEmail?: string;
  scheduledDate?: string;
  friendDeliveryStatus?: string;
}

/** One row of `GET /api/public/warmth/blessings/delivered` (server.js:4930-4947). */
export interface DeliveredBlessing {
  id: string;
  submissionId: string;
  content?: string;
  nickname?: string;
  senderCampus?: string;
  writtenLabel?: string;
  withdrawn?: boolean;
  source?: string;
  reported?: boolean;
  reportId?: string;
  reportStatus?: string;
  reportResolution?: string;
  reportAcknowledged?: boolean;
  deliveredAt?: string | null;
}

/** A term/description pair, as the native definitionList and receipt take them. */
export type BlessingRow = readonly [string, ReactNode];

/**
 * The native toast payload. `web` has no toast primitive yet, so every helper
 * here hands the same {tone,title,message} to an inline Notice + role="status"
 * (COMMUNITY_MORNING_SPEC.md:839) or to a page-supplied sink — never silently
 * dropped.
 */
export interface BlessingFeedback {
  tone: NoticeTone;
  title: string;
  message: string;
}

export type BlessingFeedbackSink = (feedback: BlessingFeedback) => void;

/** Inline feedback when the caller has no sink of its own. */
export function BlessingFeedbackNotice({ feedback, className }: { feedback: BlessingFeedback | null; className?: string }) {
  if (!feedback) return null;
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className={className}>
      <Notice tone={feedback.tone} title={feedback.title}>
        {feedback.message}
      </Notice>
    </div>
  );
}

/**
 * Local feedback state plus an optional page sink. `push` is stable so it can be
 * handed to imperative helpers (deleteWrittenBlessing) without re-triggering
 * their effects.
 */
export function useBlessingFeedback(sink?: BlessingFeedbackSink | null) {
  const [feedback, setFeedback] = useState<BlessingFeedback | null>(null);
  const sinkRef = useRef<BlessingFeedbackSink | null>(sink ?? null);
  useLayoutEffect(() => {
    sinkRef.current = sink ?? null;
  });
  const push = useCallback((next: BlessingFeedback) => {
    setFeedback(next);
    sinkRef.current?.(next);
  }, []);
  const clear = useCallback(() => setFeedback(null), []);
  return { feedback, push, clear };
}

/** Port of core/toast.js:141-147 — same titles, same fallback message. */
export function blessingErrorFeedback(error: unknown, fallbackTitle: string): BlessingFeedback | null {
  const failure = error as ErrorLike & { name?: string };
  if (failure?.name === 'AbortError') return null;
  return {
    tone: 'error',
    title: failure?.status === 0 ? '网络连接中断' : fallbackTitle,
    message: failure?.message || '请稍后重试，或联系平台管理员。',
  };
}

/* --------------------------------------------------------------------------
   Auth + display formatting (ports of portal/auth-gate.js and core/format.js)
   -------------------------------------------------------------------------- */

/** Where to send someone so they come back to exactly where they were. */
export function loginHref(): string {
  return `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

/**
 * A 401 from a write leaves for the sign-in screen. `/login` is unmigrated, so
 * this is a full document load through the single leaveTo boundary.
 */
export function redirectIfAuthError(error: unknown, route: string): boolean {
  if (!(error instanceof ApiError) || !error.isAuth) return false;
  const href = loginHref();
  void timeBrowserPhase(route, 'navigation', () => leaveTo(href));
  return true;
}

const TZ = 'Asia/Shanghai';
const FULL_DATE_TIME = new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });
const ORIGIN_PARTS = new Intl.DateTimeFormat('zh-CN', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hour12: false,
});

/** core/format.js:16-25 — SeaTable stores "2026-09-15 14:30" without the T. */
function toDate(value?: string | null): Date | null {
  if (!value) return null;
  const text = String(value).trim();
  if (!text) return null;
  const normalised = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text) ? text.replace(' ', 'T') : text;
  const date = new Date(normalised);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** core/format.js:52-55 — minute precision, Asia/Shanghai, em dash fallback. */
export function fullDateTime(value?: string | null, fallback = '—'): string {
  const parsed = toDate(value);
  return parsed ? FULL_DATE_TIME.format(parsed) : fallback;
}

/** blessing-letter.js:16-24 — 「xxxx年xx月xx日 早上/下午/晚上」. */
export function letterOriginTime(value?: string | null): string {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const parts = ORIGIN_PARTS.formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || '';
  const hour = Number(get('hour')) % 24;
  const period = hour >= 5 && hour < 12 ? '早上' : hour >= 12 && hour < 18 ? '下午' : '晚上';
  return `${get('year')}年${get('month')}月${get('day')}日 ${period}`;
}

/* --------------------------------------------------------------------------
   Letter + notice + the two list shapes the native primitives own
   -------------------------------------------------------------------------- */

export interface BlessingLetterProps {
  content?: string;
  nickname?: string;
  campus?: string;
  origin?: string;
  submittedAt?: string | null;
  seal?: string;
  className?: string;
}

/** blessing-letter.js:26-40. Styles live in app/styles/blessing.css. */
export function BlessingLetter({ content = '', nickname = '', campus = '', origin = '', submittedAt = null, seal = '', className }: BlessingLetterProps) {
  // The native fallback for a missing timestamp is "now", which the server and
  // the client would render differently. Only the client may produce it.
  const [clientOrigin, setClientOrigin] = useState('');
  useEffect(() => {
    if (!origin && !submittedAt) setClientOrigin(letterOriginTime(null));
  }, [origin, submittedAt]);
  const originLabel = origin || (submittedAt ? letterOriginTime(submittedAt) : clientOrigin);

  return (
    <div className={cn('warmth-letter', className)}>
      {seal ? <span className="warmth-letter__seal">{seal}</span> : null}
      <p className="blessing-preview__content">{content}</p>
      <p className="warmth-letter__signature">
        <span className="warmth-letter__signature-name">{`来自：${nickname || '匿名'}`}</span>
        <span>{`TA的校区：${campus ? `${campus}校区` : '—'}`}</span>
        <span>{`这份心意来自 ${originLabel}`}</span>
      </p>
    </div>
  );
}

/** blessing-letter.js:42-50 — the report outcome is announced at the top. */
export function BlessingReportNotice({
  reported = false,
  reportStatus = '',
  reportResolution = '',
}: {
  reported?: boolean;
  reportStatus?: string;
  reportResolution?: string;
}) {
  if (!reported && !reportStatus) return null;
  if (reportStatus === '已处理') {
    return (
      <Notice tone="success" title="举报状态">
        {`举报已受理：${reportResolution || '管理员已核实并处理你的举报。'}`}
      </Notice>
    );
  }
  if (reportStatus === '已驳回') {
    return (
      <Notice tone="neutral" title="举报状态">
        {`举报未予受理：${reportResolution || '管理员核实后未予受理。'}`}
      </Notice>
    );
  }
  return (
    <Notice tone="warning" title="举报状态">
      举报已提交，管理员正在处理，处理结果会在这里显示。
    </Notice>
  );
}

/**
 * primitives.js:854-869 `definitionList`. No React primitive exists for it, so
 * the same dl/dt/dd semantics and geometry are composed with utilities.
 */
export function BlessingDefinitionList({ rows, className }: { rows: BlessingRow[]; className?: string }) {
  if (!rows.length) return null;
  return (
    <dl className={cn('grid gap-3', className)} data-slot="definition-list">
      {rows.map(([term, description], index) => (
        <div key={`${term}-${index}`} className="grid grid-cols-[92px_minmax(0,1fr)] items-start gap-4">
          <dt className="t-caption t-muted">{term}</dt>
          <dd className="t-secondary m-0 min-w-0 break-words">{description}</dd>
        </div>
      ))}
    </dl>
  );
}

/** primitives.js:806-818 `receipt` — the post-submit confirmation block. */
export function BlessingReceipt({ title, rows, className }: { title: string; rows: BlessingRow[]; className?: string }) {
  return (
    <div className={cn('grid gap-3 rounded-lg border border-success/30 bg-success-soft p-5', className)} data-slot="receipt">
      <div className="row-2">
        <CheckIcon className="ico ico--sm" />
        <b className="t-title">{title}</b>
      </div>
      <dl className="grid gap-2">
        {rows.map(([term, description], index) => (
          <div key={`${term}-${index}`} className="flex gap-4 text-secondary">
            <dt className="w-[88px] flex-none text-muted">{term}</dt>
            <dd className="m-0 min-w-0 font-mono break-all">{description}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* --------------------------------------------------------------------------
   Read a letter (native Modal → Drawer, NOTES §11.8)
   -------------------------------------------------------------------------- */

export interface BlessingLetterDrawerProps extends BlessingLetterProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  rows?: BlessingRow[];
  reportable?: boolean;
  reported?: boolean;
  reportStatus?: string;
  reportResolution?: string;
  onReport?: () => void;
}

/** blessing-letter.js:52-68. Closing returns focus through the overlay host. */
export function BlessingLetterDrawer({
  open,
  onOpenChange,
  title = '生日祝福',
  rows = [],
  reportable = false,
  reported = false,
  reportStatus = '',
  reportResolution = '',
  onReport,
  content,
  nickname,
  campus,
  origin,
  submittedAt,
  seal,
}: BlessingLetterDrawerProps) {
  const reportAction = reported ? (
    <Badge tone="neutral" icon={ShieldIcon}>
      已举报
    </Badge>
  ) : reportable && onReport ? (
    <Button
      variant="ghost"
      size="sm"
      icon={AlertIcon}
      onClick={() => {
        // Native closes first, then opens the report form (blessing-letter.js:56).
        onOpenChange(false);
        onReport();
      }}
    >
      举报
    </Button>
  ) : null;

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      width={680}
      footer={
        <>
          {reportAction}
          <span className="flex-1" />
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <BlessingReportNotice reported={reported} reportStatus={reportStatus} reportResolution={reportResolution} />
        <BlessingLetter content={content} nickname={nickname} campus={campus} origin={origin} submittedAt={submittedAt} seal={seal} />
        <BlessingDefinitionList rows={rows} />
      </div>
    </Drawer>
  );
}

/* --------------------------------------------------------------------------
   Report a delivered letter (native Modal → Drawer + draft guard)
   -------------------------------------------------------------------------- */

export interface BlessingReportDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  submissionId: string;
  onDone?: () => void;
  feedback?: BlessingFeedbackSink | null;
  route?: string;
}

/** blessing-letter.js:71-95, with the frozen create/edit draft guard added. */
export function BlessingReportDrawer({ open, onOpenChange, submissionId, onDone, feedback: sink, route }: BlessingReportDrawerProps) {
  const pathname = usePathname();
  const telemetryRoute = route ?? pathname;
  const [controller, setController] = useState<OverlayController | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { feedback, push } = useBlessingFeedback(sink);
  const reasonRef = useRef<FieldHandle | null>(null);
  const reasonWrapRef = useRef<HTMLDivElement | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      busyRef.current = false;
    };
  }, []);

  // Reset on open, not on close: clearing the draft while the close guard is
  // still evaluating would make a dirty drawer look pristine.
  useEffect(() => {
    if (!open) return;
    setReason('');
    setError(null);
    setBusy(false);
  }, [open]);

  useLayoutEffect(() => {
    draftRef.current = reason;
    busyRef.current = busy;
  });
  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  const submit = async () => {
    if (busyRef.current) return;
    setError(null);
    const trimmed = reason.trim();
    if (!trimmed) {
      setError('请填写举报理由');
      shake(reasonWrapRef.current);
      reasonRef.current?.focus();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      await request<{ message?: string }>(`/api/public/warmth/blessings/${encodeURIComponent(submissionId)}/report`, {
        method: 'POST',
        body: { reason: trimmed },
      });
      if (!mounted.current) return;
      push({ tone: 'success', title: '举报已提交', message: '管理员会核实并处理。' });
      guard?.markSaved();
      onOpenChange(false);
      onDone?.();
    } catch (failure) {
      if (!mounted.current) return;
      if (redirectIfAuthError(failure, telemetryRoute)) return;
      if (failure instanceof ApiError && (failure.status === 400 || failure.isConflict)) {
        // Native keeps this on the field, not in a toast (blessing-letter.js:91).
        setError(failure.message);
        shake(reasonWrapRef.current);
        return;
      }
      const reported = blessingErrorFeedback(failure, '举报失败');
      if (reported) push(reported);
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      title="举报这条祝福"
      width={480}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="danger" icon={AlertIcon} loading={busy} onClick={() => void submit()}>
            提交举报
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <Notice tone="warning">举报会推送给管理端核实处理；请如实填写理由。</Notice>
        <div ref={reasonWrapRef}>
          <Field
            ref={reasonRef}
            label="举报理由"
            name="reportReason"
            multiline
            rows={4}
            maxLength={500}
            required
            placeholder="请说明这条祝福的问题，例如包含联系方式、语气不当或涉及隐私。"
            value={reason}
            error={error}
            onInput={(event) => {
              setReason(event.target.value);
              setError(null);
            }}
          />
        </div>
        {sink ? null : <BlessingFeedbackNotice feedback={feedback} />}
      </div>
    </Drawer>
  );
}