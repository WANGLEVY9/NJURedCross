'use client';

/**
 * submission-review-drawer.tsx — birthday 投稿审核 (community-birthday.js:202-442).
 *
 * Three decisions (approve / return / reject), footer appearance follows the
 * decision (`SUBMIT_APPEARANCE`, native :233-247), only `待审核` is actionable,
 * `已拒绝` offers 撤销拒绝并重新审核 (reopen). Validation copy and blocking level are
 * verbatim (spec §4.2): reject → 「直接拒绝必须填写理由」, return → 「退回投稿必须填写审核意见」,
 * server 400 → the message lands back on the note field with a shake.
 *
 * Completion flow (native :343-419): write → markSaved → incremental `onDone`
 * (applyReview) → next pending → the SAME drawer switches to a success notice with
 * 下一条 / 完成. R3/D5: only `markSaved()`, never `release()`; the guard reads React
 * state (`readFields`) so the snapshot survives the body swap into the done phase.
 * R4: a failed "find next" read degrades to 完成 plus a neutral notice — it never
 * reports success for a read that did not happen.
 *
 * Busy is always dropped BEFORE `close()` (overlay/draft.ts:70). Drawer bodies
 * render outside FlashProvider → `notifyCommunity` relay.
 */
import { useCallback, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { birthdayLabel } from '@njuredcross/shared/warmth-options';
import { relative } from '@njuredcross/shared/format';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { StatusFor } from '@/components/ui/status-indicator';
import { Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import {
  fetchSubmissions,
  reviewSubmission,
  type ReviewResult,
  type SubmissionDecision,
  type SubmissionReview,
  type SubmissionRow,
} from '../community-api';
import { DefinitionList, communityFailure, notifyCommunity } from '../community-bits';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const UserIcon = CONSOLE_ICONS.user ?? FALLBACK_ICON;
const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;

const PENDING_STATUS = '待审核';
const APPROVED_STATUS = '已通过';

type ReviewDecision = Exclude<SubmissionDecision, 'reopen'>;

/** Keeps the footer action aligned with the selected decision (native :233-237). */
const SUBMIT_APPEARANCE: Record<ReviewDecision, { variant: 'primary' | 'secondary' | 'danger'; label: string }> = {
  approve: { variant: 'primary', label: '通过审核' },
  return: { variant: 'secondary', label: '退回修改' },
  reject: { variant: 'danger', label: '直接拒绝' },
};

const FALLBACK_STATUS: Record<ReviewDecision, string> = {
  approve: APPROVED_STATUS,
  return: '需修改',
  reject: '已拒绝',
};

const DONE_LABEL: Record<ReviewDecision, string> = {
  approve: '已通过审核',
  return: '已退回修改',
  reject: '已直接拒绝',
};

export interface SubmissionReviewDetails {
  decision: SubmissionDecision;
  id: string;
  status: string;
  review: SubmissionReview | null;
}

export interface SubmissionReviewOutcome {
  nextSubmissionKnown: boolean;
  nextSubmission: SubmissionRow | null;
}

export interface SubmissionReviewDrawerProps {
  submission: SubmissionRow;
  /** Incremental list update (native applyReview); returns the next pending row. */
  onDone: (details: SubmissionReviewDetails) => SubmissionReviewOutcome | Promise<SubmissionReviewOutcome>;
  onOpenMember: (participantRef: string) => void;
  onOpenNext: (submission: SubmissionRow) => void;
  onOpenChange: (open: boolean) => void;
}

interface DoneState {
  label: string;
  next: SubmissionRow | null;
  lookupFailed: boolean;
}

function shakeField(handle: FieldHandle | null): void {
  const node = handle?.control?.closest('[data-slot="field"]');
  shake(node instanceof HTMLElement ? node : (handle?.control ?? null));
}

export function SubmissionReviewDrawer({
  submission,
  onDone,
  onOpenMember,
  onOpenNext,
  onOpenChange,
}: SubmissionReviewDrawerProps): ReactElement {
  const [decision, setDecision] = useState<ReviewDecision>('approve');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const savedRef = useRef(false);
  const [done, setDone] = useState<DoneState | null>(null);
  const [controller, setController] = useState<OverlayController | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);

  const actionable = submission.status === PENDING_STATUS;
  const missing = submission.status === APPROVED_STATUS && submission.libraryMissing;
  const rejected = submission.status === '已拒绝';
  const friendDelivery = submission.delivery === '写给挚友';

  // readFields keeps the snapshot in React state: the done phase replaces the body
  // (no inputs left in the DOM), which would otherwise look like a dirty draft.
  const guard = useDrawerDraft(controller, {
    readFields: () => [{ note }],
    readExtraState: () => ({ decision }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const navigate = useCallback(
    async (next: () => void) => {
      if (controller) {
        const closed = await controller.close();
        if (!closed) return;
      } else {
        onOpenChange(false);
      }
      next();
    },
    [controller, onOpenChange],
  );

  /** 投稿人 → 成员资料：先过草稿守卫，再关抽屉（不嵌套 confirm）。 */
  const openMember = useCallback(async () => {
    if (busyRef.current) return;
    const allowed = guard ? await guard.canLeave() : true;
    if (!allowed) return;
    // The user already decided to discard; rebaseline so close() does not ask twice.
    guard?.markSaved();
    await navigate(() => onOpenMember(submission.actor ?? ''));
  }, [guard, navigate, onOpenMember, submission.actor]);

  const submit = useCallback(async () => {
    if (busyRef.current || savedRef.current || !actionable) return;
    setNoteError(null);
    const value = note.trim();
    if (decision !== 'approve' && !value) {
      setNoteError(decision === 'reject' ? '直接拒绝必须填写理由' : '退回投稿必须填写审核意见');
      shakeField(noteRef.current);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      if (decision === 'reject') {
        const confirmed = await confirmAction({
          title: '直接拒绝这条投稿？',
          description: '拒绝后成员会立即看到结果。如需重新审核，需要管理员先撤销拒绝。',
          confirmLabel: '直接拒绝',
          tone: 'danger',
          details: [`投稿编号：${submission.id}`, `理由：${value}`],
        });
        if (!confirmed) return;
      }

      let payload: ReviewResult;
      try {
        payload = await reviewSubmission(submission.id, { decision, note: value });
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 400) {
          setNoteError(caught.message);
          shakeField(noteRef.current);
        } else {
          notifyCommunity(communityFailure(caught, '审核未完成'));
        }
        return;
      }

      savedRef.current = true;
      guard?.markSaved();
      if (decision !== 'approve') {
        notifyCommunity({
          tone: 'success',
          title: decision === 'reject' ? '投稿已直接拒绝' : '投稿已退回',
          message: payload.message,
        });
      }

      const reviewedStatus = payload.submission?.status || FALLBACK_STATUS[decision];
      let outcome: SubmissionReviewOutcome = { nextSubmissionKnown: false, nextSubmission: null };
      try {
        outcome = await onDone({
          decision,
          id: submission.id,
          status: reviewedStatus,
          review: payload.submission?.review || null,
        });
      } catch (caught) {
        notifyCommunity(communityFailure(caught, '审核已保存，列表刷新失败'));
      }

      let nextSubmission = outcome?.nextSubmission ?? null;
      let lookupFailed = false;
      if (outcome?.nextSubmissionKnown !== true) {
        try {
          const list = await fetchSubmissions('active');
          nextSubmission = (list.submissions || []).find((row) => row.status === PENDING_STATUS && row.id !== submission.id) || null;
        } catch {
          // R4: keep the degradation, but say the follow-up read did not succeed.
          nextSubmission = null;
          lookupFailed = true;
        }
      }

      busyRef.current = false;
      setBusy(false);
      setDone({ label: DONE_LABEL[decision], next: nextSubmission, lookupFailed });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [actionable, note, decision, submission.id, guard, onDone]);

  const recover = useCallback(async () => {
    if (!missing || busyRef.current || savedRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await reviewSubmission(submission.id, { decision: 'approve', note: '', recoverLibrary: true });
      savedRef.current = true;
      guard?.markSaved();
      notifyCommunity({ tone: 'success', title: '祝福已补入库', message: result.message });
      busyRef.current = false;
      setBusy(false);
      close();
      await onDone({ id: submission.id, decision: 'approve', status: APPROVED_STATUS, review: result.submission?.review ?? submission.review ?? null });
    } catch (caught) {
      notifyCommunity(communityFailure(caught, savedRef.current ? '入库已完成，列表刷新失败' : '入库未完成'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [missing, submission, guard, close, onDone]);

  const reopen = useCallback(async () => {
    const confirmed = await confirmAction({
      title: '撤销拒绝并重新审核？',
      description: '撤销后这条投稿会回到「待审核」，原拒绝理由会被清空。',
      confirmLabel: '撤销拒绝',
      tone: 'danger',
    });
    if (!confirmed) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await reviewSubmission(submission.id, { decision: 'reopen', note: '' });
      guard?.markSaved();
      notifyCommunity({ tone: 'success', title: '已撤销拒绝', message: payload.message });
      busyRef.current = false;
      setBusy(false);
      close();
      await onDone({ decision: 'reopen', id: submission.id, status: PENDING_STATUS, review: null });
    } catch (caught) {
      notifyCommunity(communityFailure(caught, '操作未完成'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [submission.id, guard, close, onDone]);

  const appearance = SUBMIT_APPEARANCE[decision] || SUBMIT_APPEARANCE.approve;

  let footer: ReactNode;
  let body: ReactNode;
  if (done) {
    const nextRow = done.next;
    body = (
      <div className="stack-4">
        <Notice tone="success" title="审核完成">
          {`${done.label}：投稿 ${submission.id}。${
            done.next ? '还有待处理的稿件，可以直接继续审核。' : '没有其他待处理的稿件了，本次审核流程结束。'
          }`}
        </Notice>
        {done.lookupFailed ? <Notice tone="neutral">未能确认是否还有下一条待处理稿件。</Notice> : null}
      </div>
    );
    footer = (
      <>
        <span className="flex-1" />
        {nextRow ? (
          <Button variant="primary" icon={ArrowRightIcon} onClick={() => void navigate(() => onOpenNext(nextRow))}>
            下一条
          </Button>
        ) : (
          <Button variant="primary" onClick={close}>完成</Button>
        )}
      </>
    );
  } else {
    body = (
      <div className="stack-4">
        <div className="flex flex-wrap items-center gap-3">
          <StatusFor value={submission.status} />
          <Button variant="ghost" size="sm" icon={UserIcon} onClick={() => void openMember()}>
            {submission.actor || '查看投稿人'}
          </Button>
        </div>
        <DefinitionList
          rows={[
            ['署名昵称', submission.nickname || '—'],
            ['投递方式', submission.delivery || '—'],
            ...(friendDelivery
              ? ([
                  ['挚友昵称', submission.friendNickname || '—'],
                  ['挚友生日', birthdayLabel({ birthdayCalendar: submission.friendBirthdayCalendar, birthdayMonthDay: submission.friendBirthday })],
                  ['收件邮箱', submission.friendEmail || '—'],
                  ['计划投递日期', submission.scheduledDate || '—'],
                ] as [string, ReactNode][])
              : []),
          ] as ([string, ReactNode] | null | false)[]}
        />
        <div className="stack-2">
          <p className="t-label">投稿内容</p>
          <div className="content-preview t-secondary">{submission.content}</div>
        </div>
        {actionable ? (
          <>
            <div className="flex flex-col gap-1.5" data-slot="field">
              <p className="t-label text-ink-secondary">审核结果</p>
              <Segmented
                items={[
                  { value: 'approve', label: '审核通过' },
                  { value: 'return', label: '退回修改' },
                  { value: 'reject', label: '直接拒绝' },
                ]}
                value={decision}
                ariaLabel="审核结果"
                role="radiogroup"
                onChange={(value) => {
                  setDecision(value as ReviewDecision);
                  setNoteError(null);
                }}
              />
            </div>
            <Field
              ref={noteRef}
              label="审核意见"
              name="note"
              multiline
              rows={3}
              maxLength={500}
              placeholder="退回时必须写明原因，例如包含联系方式、语气不当或涉及隐私"
              value={note}
              error={noteError}
              onInput={(event) => setNote(event.target.value)}
            />
          </>
        ) : (
          <Notice tone={rejected || missing || submission.libraryUnknown ? 'warning' : 'info'}>
            {`当前状态为「${submission.status}」。${
              missing ? '祝福库缺少这条投稿。补入时会再次核对并保留原审核记录，成功后会尝试通知投稿人。'
                : submission.libraryUnknown ? '祝福库暂时无法核对，请稍后刷新列表。'
                : rejected ? '如需重新审核，请使用下方的撤销拒绝按钮。' : '该投稿已经完成审核，不能重复提交审核结果。'
            }`}
          </Notice>
        )}
        <Notice tone="info">
          {friendDelivery
            ? '审核通过后将在计划生日当天自动发送一次邮件；当天投递时段已到时，可能很快发送。'
            : '审核通过不会立即触发匹配或发送。'}
        </Notice>
      </div>
    );
    footer = actionable ? (
      <>
        <span className="flex-1" />
        <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
        <Button variant={appearance.variant} icon={CheckIcon} loading={busy} onClick={() => void submit()}>
          {appearance.label}
        </Button>
      </>
    ) : rejected ? (
      <>
        <span className="flex-1" />
        <Button variant="ghost" onClick={close} disabled={busy}>关闭</Button>
        <Button variant="danger" icon={RefreshIcon} loading={busy} onClick={() => void reopen()}>撤销拒绝并重新审核</Button>
      </>
    ) : (
      <>
        <span className="flex-1" />
        <Button variant="ghost" onClick={close} disabled={busy}>关闭</Button>
        {missing && <Button variant="primary" icon={RefreshIcon} loading={busy} onClick={() => void recover()}>补入祝福库</Button>}
      </>
    );
  }

  return (
    <Drawer
      open
      eyebrow="投稿审核"
      title={`投稿 ${submission.id}`}
      description={relative(submission.submittedAt)}
      width={500}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={footer}
    >
      {body}
    </Drawer>
  );
}