'use client';

/**
 * community-legacy.tsx — the COMPLETE legacy branch (CONSOLE_COMMUNITY_SPEC.md §2.3).
 *
 * Verbatim port of `public/app/console/pages/community-legacy.js` (585 lines):
 * four tabs (参加登记 / 投稿池审核 / 匹配预览 / 我的参与), three drawers
 * (interest detail — no guard; submission review — 2 decisions, guarded; join —
 * consent model, guarded), the one-shot deep link, and the warning page head.
 *
 * This branch renders by default (capabilities gate off / error / timeout, or
 * `?program=morning`), so it makes the whole slice verifiable without B·C.
 *
 * Frozen contracts honoured here:
 *  - every read goes through community-api → request<T> (one `api` telemetry
 *    record each; never wrapped); paint/resource telemetry lives in the module.
 *  - always <Drawer> (never useMediaQuery→Sheet): base.css turns `.overlay-drawer`
 *    into a bottom sheet purely in CSS at ≤720px (§4.1 / A11). Deliberate
 *    divergence from the materials reject-drawer, reported.
 *  - write success → guard.markSaved() (never release(), D5/R3), then busyRef
 *    cleared BEFORE close() (§11.30: the guard refuses close while isBusy()).
 *  - tab / deep-link URL writes use history.replaceState via patchQuery (§4.4/A4).
 *  - legacy Segmented keeps the default role="tablist" (a11y parity, §6.2).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { FREQUENCY_LABEL, PROGRAM_LABEL } from '@njuredcross/shared/warmth-console';
import { fullDateTime, relative, text } from '@njuredcross/shared/format';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatusFor, StatusIndicator } from '@/components/ui/status-indicator';
import { Notice } from '@/components/ui/notice';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHead } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { MetricRow } from '@/components/ui/metric';
import { ReloadAction, SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Checkbox } from '@/components/ui/controls';
import { Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { ConsoleLink } from '@/components/console/console-link';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { cn } from '@/lib/cn';
import { shake } from '@/lib/motion';
import { ApiError } from '@/lib/api';
import { tableStateOptions } from '@/lib/table-state';
import {
  decideInterest,
  fetchInterests,
  fetchMatchingPreview,
  fetchOverview,
  fetchSubmissions,
  reviewSubmission,
  submitConsent,
  withdrawConsent,
  type EnrollmentEntry,
  type InterestRow,
  type SubmissionRow,
} from './community-api';
import {
  CommunityRegion,
  CopyableCode,
  DefinitionList,
  DonutChart,
  bindCommunityFlash,
  communityFailure,
  patchQuery,
} from './community-bits';

/* Native glyphs resolved once at module load (react-hooks/static-components). */
const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;
const UserIcon = CONSOLE_ICONS.user ?? FALLBACK_ICON;
const EyeIcon = CONSOLE_ICONS.eye ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const CloseIcon = CONSOLE_ICONS.close ?? FALLBACK_ICON;
const ExternalIcon = CONSOLE_ICONS.external ?? FALLBACK_ICON;
const LockIcon = CONSOLE_ICONS.lock ?? FALLBACK_ICON;
const AlertIcon = CONSOLE_ICONS.alert ?? FALLBACK_ICON;
const HandshakeIcon = CONSOLE_ICONS.handshake ?? FALLBACK_ICON;
const InboxIcon = CONSOLE_ICONS.inbox ?? FALLBACK_ICON;
const UsersIcon = CONSOLE_ICONS.users ?? FALLBACK_ICON;
const HeartIcon = CONSOLE_ICONS.heart ?? FALLBACK_ICON;
const SparkleIcon = CONSOLE_ICONS.sparkle ?? FALLBACK_ICON;
const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;

type LegacyTab = 'interests' | 'submissions' | 'matching' | 'pilot';

const LEGACY_TABS = [
  { value: 'interests', label: '参加登记' },
  { value: 'submissions', label: '投稿池审核' },
  { value: 'matching', label: '匹配预览' },
  { value: 'pilot', label: '我的参与' },
];

/** renderTab() ternary fallback (legacy:558): anything else lands on interests. */
function normalizeLegacyTab(value: string | null): LegacyTab {
  return value === 'submissions' || value === 'matching' || value === 'pilot' ? value : 'interests';
}

/** Shake the whole field block, as messages-view does (control may be null). */
function shakeField(handle: FieldHandle | null): void {
  const node = handle?.control?.closest('[data-slot="field"]');
  shake(node instanceof HTMLElement ? node : (handle?.control ?? null));
}

const INTEREST_COLUMNS: DataTableColumn<InterestRow>[] = [
  { key: 'nickname', label: '显示昵称', strong: true },
  { key: 'program', label: '项目', render: (row) => <Badge tone="accent">{PROGRAM_LABEL[row.program] || row.program}</Badge> },
  { key: 'frequency', label: '频率', render: (row) => <span className="t-caption">{FREQUENCY_LABEL[row.frequency] || row.frequency}</span> },
  { key: 'campus', label: '校区', render: (row) => <span className="t-caption">{text(row.campus)}</span> },
  { key: 'contactEmail', label: '联系邮箱', render: (row) => <span className="t-caption">{row.contactEmail}</span> },
  { key: 'status', label: '状态', sortable: false, render: (row) => <StatusFor value={row.status} /> },
  { key: 'submittedAt', label: '登记时间', render: (row) => <span className="t-caption">{relative(row.submittedAt)}</span> },
];

const SUBMISSION_COLUMNS: DataTableColumn<SubmissionRow>[] = [
  { key: 'id', label: '投稿编号', mono: true, render: (row) => <code className="t-data">{row.id}</code> },
  { key: 'program', label: '项目', render: (row) => <Badge tone="accent">{PROGRAM_LABEL[row.program] || row.program}</Badge> },
  { key: 'content', label: '内容摘要', strong: true, render: (row) => <span className="t-secondary line-clamp-2">{row.content}</span> },
  { key: 'tone', label: '语气' },
  { key: 'actor', label: '投稿人' },
  { key: 'status', label: '状态', sortable: false, render: (row) => <StatusFor value={row.status} /> },
  { key: 'submittedAt', label: '提交时间', render: (row) => <span className="t-caption">{relative(row.submittedAt)}</span> },
];

/**
 * Native `region()` is deliberately NOT a card (activity-bits.tsx:6): typography
 * plus a hairline rule. Reproduced with Tailwind so no `_activity` import and no
 * re-declaration of the global `.wsregion` geometry is needed.
 */
function LegacyRegion({ label, title, description, dense = false, children }: { label?: string; title: string; description?: ReactNode; dense?: boolean; children: ReactNode }) {
  return (
    <section className={cn('grid min-w-0', dense ? 'gap-3' : 'gap-4')}>
      <div className="flex items-end gap-4 border-b border-line pb-3">
        <div className="grid min-w-0 flex-1 gap-1">
          {label ? <p className="t-label text-accent">{label}</p> : null}
          <h2 className="t-h3 text-ink">{title}</h2>
          {description ? <p className="t-secondary t-muted">{description}</p> : null}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/* --------------------------------------------------------------------------
   Interest drawer — read-only detail + actions, NO draft guard (§4.1).
   -------------------------------------------------------------------------- */

function InterestDrawer({ interest, onDone, onOpenChange }: { interest: InterestRow; onDone: () => void; onOpenChange: (open: boolean) => void }) {
  const { notify } = useFlash();
  const [controller, setController] = useState<OverlayController | null>(null);
  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const programLabel = PROGRAM_LABEL[interest.program] || interest.program;
  const frequencyLabel = FREQUENCY_LABEL[interest.frequency] || interest.frequency;

  const withdraw = async () => {
    const confirmed = await confirmAction({
      title: '登记退出这个参加意愿？',
      description: `${interest.nickname} 将被移出「${programLabel}」的候选池与发送队列。`,
      confirmLabel: '登记退出',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await decideInterest(interest.id, 'withdraw');
      notify({ tone: 'success', title: '已登记退出', message: interest.nickname });
      onDone();
      close();
    } catch (error) {
      notify(communityFailure(error, '操作未完成'));
    }
  };

  const confirm = async () => {
    try {
      await decideInterest(interest.id, 'confirm');
      notify({ tone: 'success', title: '已确认参加', message: `${interest.nickname} 进入候选池` });
      onDone();
      close();
    } catch (error) {
      notify(communityFailure(error, '操作未完成'));
    }
  };

  return (
    <Drawer
      open
      eyebrow={`${programLabel} · 参加登记`}
      title={interest.nickname}
      description={`${frequencyLabel} · ${relative(interest.submittedAt)}`}
      width={480}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <Button variant="danger" size="sm" icon={CloseIcon} onClick={() => void withdraw()}>登记退出</Button>
          <span className="flex-1" />
          <Button variant="primary" size="sm" icon={CheckIcon} disabled={interest.status === '已确认'} onClick={() => void confirm()}>确认参加</Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="flex flex-wrap items-center gap-3">
          <StatusFor value={interest.status} />
          <Badge tone="neutral" icon={ShieldIcon}>同意版本 v1</Badge>
        </div>
        <DefinitionList
          rows={[
            ['登记编号', <CopyableCode key="id" value={interest.id} />],
            ['项目', programLabel],
            ['显示昵称', interest.nickname],
            ['联系邮箱', interest.contactEmail],
            ['校区', text(interest.campus)],
            interest.birthdayMonthDay ? ['生日（月-日）', interest.birthdayMonthDay] : null,
            ['接收频率', frequencyLabel],
            ['登记时间', fullDateTime(interest.submittedAt)],
            interest.handledBy ? ['处理人', `${interest.handledBy} · ${fullDateTime(interest.handledAt)}`] : null,
          ] as ([string, ReactNode] | null | false)[]}
        />
        {interest.note ? (
          <div className="stack-2">
            <p className="t-label">参与者备注</p>
            <div className="content-preview t-secondary">{interest.note}</div>
          </div>
        ) : null}
        <Notice tone="info" title="确认的含义">确认参加只表示这个人进入候选池。任何内容仍需经过人工审核，并由管理员确认批次后才会由平台转达。</Notice>
        <Notice tone="warning" title="退出的含义">登记退出会立即把这个人移出候选池与发送队列，且不可被匹配预览统计。</Notice>
      </div>
    </Drawer>
  );
}

/* --------------------------------------------------------------------------
   Submission review drawer — legacy 2 decisions (approve / return), guarded.
   -------------------------------------------------------------------------- */

function SubmissionReviewDrawer({ submission, onDone, onOpenChange }: { submission: SubmissionRow; onDone: () => void; onOpenChange: (open: boolean) => void }) {
  const { notify } = useFlash();
  const [decision, setDecision] = useState<'approve' | 'return'>('approve');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ decision }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    setNoteError(null);
    const value = note.trim();
    if (decision === 'return' && !value) {
      setNoteError('退回投稿必须填写审核意见');
      shakeField(noteRef.current);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await reviewSubmission(submission.id, { decision, note: value });
      guard?.markSaved();
      notify({ tone: 'success', title: decision === 'approve' ? '投稿审核通过' : '投稿已退回', message: payload.message });
      // §11.30: the guard refuses close while isBusy(); drop busy before close().
      busyRef.current = false;
      setBusy(false);
      onDone();
      close();
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        setNoteError(error.message);
        shakeField(noteRef.current);
        return;
      }
      notify(communityFailure(error, '审核未完成'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [submission.id, decision, note, guard, notify, onDone, close]);

  return (
    <Drawer
      open
      eyebrow={`${PROGRAM_LABEL[submission.program] || submission.program} · 投稿审核`}
      title={`投稿 ${submission.id}`}
      description={`${submission.tone} · ${relative(submission.submittedAt)}`}
      width={500}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant="primary" icon={CheckIcon} loading={busy} onClick={() => void submit()}>提交审核结果</Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="flex flex-wrap items-center gap-3">
          <StatusFor value={submission.status} />
          <Badge tone="neutral" icon={UserIcon}>{submission.actor}</Badge>
        </div>
        <div className="stack-2">
          <p className="t-label">投稿内容</p>
          <div className="content-preview t-secondary">{submission.content}</div>
        </div>
        <div className="flex flex-col gap-1.5" data-slot="field">
          <p className="t-label text-ink-secondary">审核结果</p>
          <Segmented
            items={[
              { value: 'approve', label: '审核通过' },
              { value: 'return', label: '退回修改' },
            ]}
            value={decision}
            ariaLabel="审核结果"
            onChange={(value) => setDecision(value as 'approve' | 'return')}
          />
        </div>
        <Field
          ref={noteRef}
          label="审核意见"
          name="note"
          multiline
          rows={3}
          placeholder="退回时必须写明原因，例如包含联系方式、语气不当或涉及隐私"
          maxLength={500}
          value={note}
          error={noteError}
          onInput={(event) => setNote(event.target.value)}
        />
        <Notice tone="info">审核通过不会触发匹配或发送。发送仍需管理员在确认批次后逐步执行。</Notice>
      </div>
    </Drawer>
  );
}

/* --------------------------------------------------------------------------
   Join drawer — legacy consent model (W9), guarded.
   -------------------------------------------------------------------------- */

function JoinDrawer({ onDone, onOpenChange }: { onDone: () => void; onOpenChange: (open: boolean) => void }) {
  const { notify } = useFlash();
  const [program, setProgram] = useState<'birthday' | 'morning'>('birthday');
  const [frequency, setFrequency] = useState<'weekly' | 'once'>('weekly');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const consentRef = useRef<HTMLDivElement | null>(null);

  // consent is a Radix button (not a native input), so fieldSnapshot misses it;
  // it joins program/frequency in readExtraState to keep the dirty guard whole.
  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ program, frequency, consent }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    if (!consent) {
      shake(consentRef.current);
      notify({ tone: 'warning', title: '需要明确同意', message: '请先确认自愿参加与随时退出的规则。' });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await submitConsent({ program, frequency, contentMode: 'reviewed', consent: true });
      guard?.markSaved();
      notify({ tone: 'success', title: '已记录参加意愿', message: payload.message });
      busyRef.current = false;
      setBusy(false);
      onDone();
      close();
    } catch (error) {
      notify(communityFailure(error, '未能记录参加意愿'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [program, frequency, consent, guard, notify, onDone, close]);

  return (
    <Drawer
      open
      eyebrow="温暖连接 · 管理员试点"
      title="加入项目"
      description="保存后可在参与记录中查看。"
      width={460}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant="primary" icon={CheckIcon} loading={busy} onClick={() => void submit()}>记录参加意愿</Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="flex flex-col gap-1.5" data-slot="field">
          <p className="t-label text-ink-secondary">项目</p>
          <Segmented
            items={[
              { value: 'birthday', label: '生日祝福' },
              { value: 'morning', label: '早安晚安' },
            ]}
            value={program}
            ariaLabel="项目"
            onChange={(value) => setProgram(value as 'birthday' | 'morning')}
          />
        </div>
        <div className="flex flex-col gap-1.5" data-slot="field">
          <p className="t-label text-ink-secondary">接收频率</p>
          <Segmented
            items={[
              { value: 'weekly', label: '按周期接收' },
              { value: 'once', label: '只参加一次' },
            ]}
            value={frequency}
            ariaLabel="接收频率"
            onChange={(value) => setFrequency(value as 'weekly' | 'once')}
          />
        </div>
        <div ref={consentRef}>
          <Checkbox
            name="consent"
            label="我自愿参加，并确认可以随时退出"
            description="选择要参与的计划。"
            checked={consent}
            onCheckedChange={(value) => setConsent(value === true)}
          />
        </div>
      </div>
    </Drawer>
  );
}

/* --------------------------------------------------------------------------
   The branch itself.
   -------------------------------------------------------------------------- */

export function CommunityLegacy() {
  const { refreshTodos } = useConsoleChrome();
  const { notify } = useFlash();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<LegacyTab>(() => normalizeLegacyTab(searchParams.get('tab')));
  const [interestTarget, setInterestTarget] = useState<{ row: InterestRow; onDone: () => void } | null>(null);
  const [submissionTarget, setSubmissionTarget] = useState<SubmissionRow | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const targetHandled = useRef(false);

  const interests = useAsyncRegion({ load: () => fetchInterests(), lazy: true });
  const submissions = useAsyncRegion({ load: () => fetchSubmissions(), lazy: true });
  const matching = useAsyncRegion({ load: () => fetchMatchingPreview(), lazy: true });
  const pilot = useAsyncRegion({ load: () => fetchOverview(), lazy: true });

  // Controllers are spread objects, so hook deps take the stable members as locals.
  const { data: interestsData, reload: reloadInterests, ensureLoaded: ensureInterests } = interests;
  const { data: submissionsData, reload: reloadSubmissions, ensureLoaded: ensureSubmissions } = submissions;
  const { ensureLoaded: ensureMatching } = matching;
  const { reload: reloadPilot, ensureLoaded: ensurePilot } = pilot;

  // Drawer bodies render outside FlashProvider; bind the relay for CopyableCode.
  useEffect(() => {
    bindCommunityFlash(notify);
    return () => bindCommunityFlash(null);
  }, [notify]);

  // Lazy tab panels: only the active region loads (native ensureLoaded).
  useEffect(() => {
    const ensure = tab === 'submissions' ? ensureSubmissions : tab === 'matching' ? ensureMatching : tab === 'pilot' ? ensurePilot : ensureInterests;
    ensure();
  }, [tab, ensureInterests, ensureSubmissions, ensureMatching, ensurePilot]);

  // One-shot deep link (?interest= / ?submission=), consumed once rows arrive.
  useEffect(() => {
    if (targetHandled.current) return;
    const kind = tab === 'interests' ? 'interest' : tab === 'submissions' ? 'submission' : null;
    if (!kind || !searchParams.has(kind)) return;
    const rows = kind === 'interest' ? interestsData?.interests : submissionsData?.submissions;
    if (!rows) return;
    targetHandled.current = true;
    const id = searchParams.get(kind)?.trim();
    const program = searchParams.get('program');
    const target = id ? rows.find((row) => row.id === id && (!program || row.program === program)) : null;
    if (!target) {
      notify({ tone: 'warning', title: '当前列表未找到对应记录', message: '记录可能已变化，或你暂时没有查看权限。' });
      return;
    }
    if (kind === 'interest') {
      setInterestTarget({ row: target as InterestRow, onDone: () => { void reloadInterests(); void refreshTodos(); } });
    } else {
      setSubmissionTarget(target as SubmissionRow);
    }
  }, [tab, interestsData, reloadInterests, submissionsData, searchParams, notify, refreshTodos]);

  const switchTab = useCallback((value: string) => {
    const next = normalizeLegacyTab(value);
    setTab(next);
    targetHandled.current = true;
    patchQuery({ tab: next, interest: null, submission: null });
  }, []);

  const openInterestTodos = useCallback((row: InterestRow) => {
    setInterestTarget({ row, onDone: () => { void reloadInterests(); void refreshTodos(); } });
  }, [reloadInterests, refreshTodos]);

  // The menu's 登记退出 path reloads only (native legacy:364), no todo refresh.
  const openInterestReload = useCallback((row: InterestRow) => {
    setInterestTarget({ row, onDone: () => { void reloadInterests(); } });
  }, [reloadInterests]);

  const confirmInterest = useCallback(async (row: InterestRow) => {
    try {
      await decideInterest(row.id, 'confirm');
      notify({ tone: 'success', title: '已确认参加', message: row.nickname });
      void reloadInterests();
    } catch (error) {
      notify(communityFailure(error, '操作未完成'));
    }
  }, [reloadInterests, notify]);

  const submissionDone = useCallback(() => { void reloadSubmissions(); void refreshTodos(); }, [reloadSubmissions, refreshTodos]);
  const joinDone = useCallback(() => { void reloadPilot(); }, [reloadPilot]);

  const withdrawPilot = useCallback(async (entry: EnrollmentEntry) => {
    const confirmed = await confirmAction({
      title: `退出${PROGRAM_LABEL[entry.program] || entry.program}？`,
      description: '退出后不会再进入匹配与发送队列。你随时可以重新加入。',
      confirmLabel: '退出项目',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await withdrawConsent(entry.program);
      notify({ tone: 'success', title: '已退出项目' });
      void reloadPilot();
    } catch (error) {
      notify(communityFailure(error, '退出未完成'));
    }
  }, [reloadPilot, notify]);

  const active = tab === 'submissions' ? submissions : tab === 'matching' ? matching : tab === 'pilot' ? pilot : interests;

  return (
    <div className="stack-6">
      <PageHead
        label="成员关怀 · 两条项目线"
        title="内建管理"
        description="按项目管理参加记录、内容审核与举报，检查发送规则和处理结果。"
        meta={<StatusIndicator label="默认不自动发送" tone="warning" />}
        actions={
          <ConsoleLink href="/warmth" data-slot="button" className={cn(buttonVariants({ variant: 'ghost' }))}>
            <span>公众端项目页</span>
            <ExternalIcon aria-hidden className="size-4" />
          </ConsoleLink>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Segmented items={LEGACY_TABS} value={tab} ariaLabel="温暖连接视图" onChange={switchTab} />
        <span className="flex-1" />
        <ReloadAction reload={active.reload} />
      </div>

      {tab === 'interests' ? (
        <CommunityRegion
          region={interests}
          errorTitle="参加登记无法加载"
          skeleton={<div className="stack-6"><SkeletonMetrics count={4} /><SkeletonRows count={6} /></div>}
        >
          {(payload) => {
            if (!payload.interests.length) {
              return (
                <EmptyState
                  icon={HandshakeIcon}
                  title="还没有参加登记"
                  description="同学在公众端「温暖连接」页面自愿加入后会进入这个队列，等待人工确认。平台不会代替任何人加入。"
                  actions={
                    <ConsoleLink href="/warmth" data-slot="button" className={cn(buttonVariants({ variant: 'secondary' }))}>
                      <span>查看公众端页面</span>
                      <ExternalIcon aria-hidden className="size-4" />
                    </ConsoleLink>
                  }
                />
              );
            }
            const tableState = tableStateOptions({
              prefix: 'communityInterests',
              sortKeys: ['nickname', 'program', 'frequency', 'campus', 'contactEmail', 'submittedAt'],
              clearTargets: ['interest', 'submission'],
            });
            return (
              <div className="stack-4">
                <MetricRow columns={4}>
                  <SummaryMetric label="登记总数" value={payload.stats.total} unit="人" />
                  <SummaryMetric label="待人工确认" value={payload.stats.pending} unit="人" tone={payload.stats.pending ? 'warning' : ''} />
                  <SummaryMetric label="已确认" value={payload.stats.accepted} unit="人" />
                  <SummaryMetric label="已退出" value={payload.stats.withdrawn} unit="人" />
                </MetricRow>
                <DataTable
                  columns={INTEREST_COLUMNS}
                  rows={payload.interests}
                  getKey={(row) => row.id}
                  searchPlaceholder="搜索昵称、项目或校区"
                  countLabel={(count) => `${count} 条登记`}
                  onRowClick={openInterestTodos}
                  buildRowMenu={(row) => [
                    { label: '查看登记详情', icon: EyeIcon, onSelect: () => openInterestTodos(row) },
                    { separator: true },
                    { label: '确认参加', icon: CheckIcon, disabled: row.status === '已确认', onSelect: () => { void confirmInterest(row); } },
                    { label: '登记退出', icon: CloseIcon, variant: 'danger', onSelect: () => openInterestReload(row) },
                  ]}
                  {...tableState}
                />
                <Notice tone="neutral" icon={LockIcon}>联系邮箱在返回前已做脱敏处理。确认参加不等于同意发送：真实发送前仍需管理员逐批确认。</Notice>
              </div>
            );
          }}
        </CommunityRegion>
      ) : null}

      {tab === 'submissions' ? (
        <CommunityRegion region={submissions} errorTitle="投稿池无法加载" skeleton={<SkeletonRows count={6} />}>
          {(payload) => {
            if (!payload.submissions.length) {
              return (
                <EmptyState
                  icon={InboxIcon}
                  title="投稿池还是空的"
                  description="只有已主动加入项目的参与者才能投稿。投稿会先进入待审核队列，审核通过也不会自动发送。"
                />
              );
            }
            const tableState = tableStateOptions({
              prefix: 'communitySubmissions',
              sortKeys: ['id', 'program', 'content', 'tone', 'actor', 'submittedAt'],
              clearTargets: ['interest', 'submission'],
            });
            return (
              <div className="stack-4">
                <MetricRow columns={3}>
                  <SummaryMetric label="投稿总数" value={payload.stats.total} unit="条" />
                  <SummaryMetric label="待审核" value={payload.stats.pending} unit="条" tone={payload.stats.pending ? 'warning' : ''} />
                  <SummaryMetric label="已通过" value={payload.stats.approved} unit="条" />
                </MetricRow>
                <DataTable
                  columns={SUBMISSION_COLUMNS}
                  rows={payload.submissions}
                  getKey={(row) => row.id}
                  searchPlaceholder="搜索内容、项目或投稿人"
                  countLabel={(count) => `${count} 条投稿`}
                  onRowClick={(row) => setSubmissionTarget(row)}
                  {...tableState}
                />
              </div>
            );
          }}
        </CommunityRegion>
      ) : null}

      {tab === 'matching' ? (
        <CommunityRegion region={matching} errorTitle="匹配预览无法加载" skeleton={<SkeletonRows count={4} />}>
          {(payload) => (
            <div className="stack-4">
              <Notice tone="warning" icon={AlertIcon} title="预览模式：不创建关系、不发送消息">{payload.message}</Notice>
              <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                <div className="stack-6">
                  <LegacyRegion
                    label="候选统计"
                    title={`共 ${payload.candidateCount} 位候选参与者`}
                    description="只统计已明确同意且未退出的参与者数量，不生成任何配对关系。"
                    dense
                  >
                    <div className="stack-4">
                      {payload.byProgram.map((entry) => (
                        <div key={entry.program} className="stack-2">
                          <div className="flex items-center justify-between">
                            <span className="t-secondary t-strong">{PROGRAM_LABEL[entry.program] || entry.program}</span>
                            <span className="t-data">{`${entry.eligible} 人`}</span>
                          </div>
                          <p className="t-caption">{`其中按周期接收 ${entry.weekly} 人`}</p>
                        </div>
                      ))}
                    </div>
                  </LegacyRegion>
                </div>
                <div className="stack-6">
                  <LegacyRegion label="构成" title="候选分布" dense>
                    {payload.candidateCount ? (
                      <DonutChart
                        segments={payload.byProgram.map((entry, index) => ({
                          label: PROGRAM_LABEL[entry.program] || entry.program,
                          value: entry.eligible,
                          color: index === 0 ? 'var(--accent)' : 'var(--info)',
                        }))}
                        centerValue={payload.candidateCount}
                        centerLabel="候选总数"
                      />
                    ) : (
                      <EmptyState icon={UsersIcon} title="还没有候选参与者" description="需要有人自愿加入并被确认后才会进入候选统计。" />
                    )}
                  </LegacyRegion>
                  <LegacyRegion label="生成时间" title="预览快照" dense>
                    <DefinitionList
                      rows={[
                        ['生成时间', fullDateTime(payload.generatedAt)],
                        ['模式', payload.mode],
                        ['配对关系', `${payload.pairs.length} 组（始终为 0）`],
                        ['人工确认', payload.requiresManualApproval ? '必需' : '不需要'],
                      ] as ([string, ReactNode] | null | false)[]}
                    />
                  </LegacyRegion>
                </div>
              </div>
            </div>
          )}
        </CommunityRegion>
      ) : null}

      {tab === 'pilot' ? (
        <CommunityRegion region={pilot} errorTitle="试点状态无法加载" skeleton={<SkeletonRows count={3} />}>
          {(payload) => (
            <div className="stack-4">
              <MetricRow columns={2}>
                <SummaryMetric label="当前有效同意" value={payload.stats.active} unit="条" />
                <SummaryMetric label="我参与的项目" value={payload.stats.currentUserActive} unit="个" />
              </MetricRow>
              {payload.current.length ? (
                <div className="stack-3">
                  {payload.current.map((entry) => (
                    <div key={entry.id} className="pilot-row">
                      <span className="flex-none text-muted">
                        {entry.program === 'birthday' ? <SparkleIcon aria-hidden className="size-6" /> : <HandshakeIcon aria-hidden className="size-6" />}
                      </span>
                      <div className="stack-1 flex-1">
                        <b className="t-secondary t-strong">{PROGRAM_LABEL[entry.program] || entry.program}</b>
                        <p className="t-caption">{`${FREQUENCY_LABEL[entry.frequency ?? ''] || entry.frequency} · 更新于 ${relative(entry.updatedAt)}`}</p>
                      </div>
                      <StatusIndicator label="已加入" tone="success" />
                      <Button variant="danger" size="sm" icon={CloseIcon} onClick={() => void withdrawPilot(entry)}>退出项目</Button>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={HeartIcon}
                  title="你还没有参加任何温暖连接项目"
                  description="管理员也可以作为普通参与者加入试点，用来验证同意、审核与退出流程是否顺畅。"
                  actions={<Button variant="primary" icon={PlusIcon} onClick={() => setJoinOpen(true)}>加入项目</Button>}
                />
              )}
              {payload.current.length ? (
                <Button variant="secondary" icon={PlusIcon} onClick={() => setJoinOpen(true)}>加入另一个项目</Button>
              ) : null}
            </div>
          )}
        </CommunityRegion>
      ) : null}

      {interestTarget ? (
        <InterestDrawer
          interest={interestTarget.row}
          onDone={interestTarget.onDone}
          onOpenChange={(open) => { if (!open) setInterestTarget(null); }}
        />
      ) : null}
      {submissionTarget ? (
        <SubmissionReviewDrawer
          submission={submissionTarget}
          onDone={submissionDone}
          onOpenChange={(open) => { if (!open) setSubmissionTarget(null); }}
        />
      ) : null}
      {joinOpen ? <JoinDrawer onDone={joinDone} onOpenChange={(open) => { if (!open) setJoinOpen(false); }} /> : null}
    </div>
  );
}