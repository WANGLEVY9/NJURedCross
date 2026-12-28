'use client';

/**
 * CONSOLE_ACTIVITY_SPEC §5.3 — the purpose-built irreversible confirmations.
 *
 * `confirmAction` resolves a bare `Promise<boolean>`; it cannot express a pending
 * payload, a confirm-label switch or a disabled cancel button, so the four
 * idempotent flows get their own Modal on the shared overlay store (§5.4 row 5
 * keeps the three-button layout, row 6 keeps the recycle copy verbatim).
 *
 * Invariants preserved from activity-workspace-page.js:259-274 / :486-527:
 *   1. `requestId` is minted once, inside `makePayload`; `useUncertainAction`
 *      reuses the pending object on retry, so a recheck never re-writes.
 *   2. success → pending cleared, overlay closed, success flash, incremental sync.
 *   3. no status / 5xx → pending kept, confirm label becomes 「核对操作结果」,
 *      alternative irreversible buttons hidden, warning flash.
 *   4. explicit 4xx → pending cleared, error reported; the cancel-activity path
 *      additionally locks every action until the menu is reopened (`:517`).
 *   5. while pending, cancel is disabled and the close guard blocks busy+pending.
 *
 * The guard reads a ref mirrored from state in an effect, and the success path
 * clears that ref *before* asking the overlay to close — otherwise the guard
 * would still see the pre-commit `busy:true` and refuse (NOTES §11.30).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Modal } from '@/components/ui/overlay';
import { useFlash } from '@/components/console/flash';
import { useUncertainAction } from './uncertain-action';
import { applyRemoval, applyRestoration, removeDraft, reopenRunningReview, type RemovalMode, type RemovalState } from './draft-api';
import type { ActivityRow } from './workspace-model';

export interface RemovalDialogAction {
  /** Payload discriminator; also selects the success message. */
  mode: string;
  label: string;
  primary?: boolean;
  /** Hidden once the result is uncertain — a second irreversible write (§5.3.3). */
  hideWhenUncertain?: boolean;
}

export interface RemovalDialogReason {
  label: string;
  required?: boolean;
  maxLength?: number;
}

export interface RemovalDialogProps<T> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: ReactNode;
  actions: RemovalDialogAction[];
  reason?: RemovalDialogReason | null;
  dismissible?: boolean;
  /** Must mint `requestId: crypto.randomUUID()` here — never at module scope. */
  makePayload: (mode: string, reason: string) => T;
  send: (payload: T) => Promise<unknown>;
  successMessage: (mode: string) => string;
  uncertainTitle?: string;
  uncertainMessage?: string;
  lockOnClientError?: boolean;
  onDone?: (mode: string) => void | Promise<void>;
  width?: number;
}

export function ActivityRemovalDialog<T>({
  open,
  onOpenChange,
  title,
  body,
  actions,
  reason = null,
  dismissible = true,
  makePayload,
  send,
  successMessage,
  uncertainTitle,
  uncertainMessage,
  lockOnClientError = false,
  onDone,
  width,
}: RemovalDialogProps<T>) {
  const { notify } = useFlash();
  const [reasonValue, setReasonValue] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  // Written only when a payload is actually minted, so a recheck keeps the mode
  // of the original request rather than the button that was clicked again.
  const modeRef = useRef('');
  const guardRef = useRef({ busy: false, pending: false });

  const primary = useMemo(() => actions.find((action) => action.primary) ?? actions[actions.length - 1], [actions]);
  const secondary = useMemo(() => actions.filter((action) => action !== primary), [actions, primary]);
  const { pending, busy, uncertain, confirmLabel, run, reset } = useUncertainAction<T>({
    confirmLabel: primary?.label ?? '确认',
    uncertainTitle,
    uncertainMessage,
  });

  useEffect(() => {
    guardRef.current = { busy, pending: pending !== null };
  }, [busy, pending]);

  // Each opening starts from a clean slate, exactly like native's per-click locals.
  useEffect(() => {
    if (!open) return;
    setReasonValue('');
    setReasonError(null);
    setAttempted(false);
    modeRef.current = '';
    guardRef.current = { busy: false, pending: false };
    reset();
  }, [open, reset]);

  const locked = lockOnClientError && attempted && !pending && !uncertain && !busy;
  const reasonRequired = reason?.required === true;
  const reasonMaxLength = reason?.maxLength ?? 500;
  const reasonLabel = reason?.label ?? '原因（选填）';

  const beforeClose = useCallback(() => !guardRef.current.busy && !guardRef.current.pending, []);

  const submit = useCallback(
    async (mode: string) => {
      if (busy || locked) return;
      const text = reasonValue.trim();
      if (reasonRequired && !text) {
        setReasonError('请填写原因');
        return;
      }
      if (text.length > reasonMaxLength) {
        setReasonError(`原因不能超过 ${reasonMaxLength} 字`);
        return;
      }
      setReasonError(null);
      modeRef.current = mode;
      setAttempted(true);
      const ok = await run(() => makePayload(mode, reasonValue), send);
      if (!ok) return;
      const usedMode = modeRef.current;
      // Clear the guard before closing: state has not committed yet (NOTES §11.30).
      guardRef.current = { busy: false, pending: false };
      notify({ tone: 'success', title: successMessage(usedMode) });
      await onDone?.(usedMode);
      onOpenChange(false);
    },
    [busy, locked, reasonValue, reasonRequired, reasonMaxLength, run, makePayload, send, notify, successMessage, onDone, onOpenChange],
  );

  const footer = (
    <>
      <Button variant="ghost" disabled={busy || pending !== null} onClick={() => onOpenChange(false)}>
        取消
      </Button>
      <span className="flex-1" />
      {secondary.map((action) =>
        uncertain && action.hideWhenUncertain ? null : (
          <Button key={action.mode} disabled={busy || locked} onClick={() => void submit(action.mode)}>
            {action.label}
          </Button>
        ),
      )}
      {primary ? (
        <Button variant="primary" disabled={busy || locked} loading={busy} onClick={() => void submit(primary.mode)}>
          {uncertain ? confirmLabel : primary.label}
        </Button>
      ) : null}
    </>
  );

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      tone="danger"
      width={width}
      dismissible={dismissible && !busy && pending === null}
      beforeClose={beforeClose}
      footer={footer}
    >
      <div className="stack-3">
        {body}
        {locked ? <Notice tone="warning">操作未完成，请关闭后重新打开更多操作。</Notice> : null}
        {reason ? (
          <Field
            name="removal-reason"
            label={reasonLabel}
            required={reasonRequired}
            multiline
            maxLength={reasonMaxLength}
            value={reasonValue}
            disabled={pending !== null}
            error={reasonError}
            onInput={(event) => setReasonValue(event.target.value)}
          />
        ) : null}
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------------------
   取消活动 / 结束项目 / 仅结束 — activity-workspace-page.js:506-528
   -------------------------------------------------------------------------- */

export interface CancelActivityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: ActivityRow;
  state: RemovalState | null;
  onDone: () => void | Promise<void>;
}

export function CancelActivityDialog({ open, onOpenChange, row, state, onDone }: CancelActivityDialogProps) {
  const { id, name } = row;
  const token = state?.token ?? '';
  const sourceManaged = state?.sourceManaged === true;
  const counts = state?.purgeCounts;
  const purgeNote =
    counts && (counts.registrations || counts.checkins || counts.ledger)
      ? `该活动的 ${counts.registrations} 条报名、${counts.checkins} 条签到、${counts.ledger} 条时长明细会一并删除，且无法恢复。`
      : '';

  const actions = useMemo<RemovalDialogAction[]>(
    () =>
      sourceManaged
        ? [{ mode: 'end', label: '结束项目', primary: true }]
        : [
            { mode: 'end', label: '仅结束，保留记录', hideWhenUncertain: true },
            { mode: 'delete', label: '取消活动并删除记录', primary: true },
          ],
    [sourceManaged],
  );

  const makePayload = useCallback(
    (mode: string, reason: string) => ({ token, requestId: crypto.randomUUID(), reason, mode: mode as RemovalMode }),
    [token],
  );
  const send = useCallback((payload: { token: string; requestId: string; reason: string; mode: RemovalMode }) => applyRemoval(id, payload), [id]);
  const successMessage = useCallback((mode: string) => (mode === 'delete' ? '活动已取消' : '活动已提前结束'), []);

  return (
    <ActivityRemovalDialog
      open={open && state !== null}
      onOpenChange={onOpenChange}
      title={sourceManaged ? '结束项目？' : '取消活动？'}
      dismissible={false}
      lockOnClientError
      actions={actions}
      reason={{ label: '原因（选填）', maxLength: 500 }}
      makePayload={makePayload}
      send={send}
      successMessage={successMessage}
      onDone={onDone}
      body={
        <>
          <p className="t-secondary text-ink-secondary">
            {sourceManaged
              ? `结束“${name}”整个排班项目？当前项目的全部场次将关闭，后续源表刷新不会重新开放。报名、签到和时长记录保留。`
              : `“${name}”将被取消并从活动目录移除。`}
          </p>
          {purgeNote ? <p className="t-caption t-muted">{purgeNote}</p> : null}
        </>
      }
    />
  );
}

/* --------------------------------------------------------------------------
   删除活动草稿 — activity-workspace-page.js:487-500
   -------------------------------------------------------------------------- */

export interface DeleteDraftDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  id: string;
  name: string;
  expectedVersion: number;
  onDone: () => void | Promise<void>;
}

export function DeleteDraftDialog({ open, onOpenChange, id, name, expectedVersion, onDone }: DeleteDraftDialogProps) {
  const actions = useMemo<RemovalDialogAction[]>(() => [{ mode: 'delete', label: '删除活动', primary: true }], []);
  const makePayload = useCallback(() => ({ requestId: crypto.randomUUID(), expectedVersion }), [expectedVersion]);
  const send = useCallback((payload: { requestId: string; expectedVersion: number }) => removeDraft(id, payload), [id]);
  const successMessage = useCallback(() => '活动草稿已删除', []);

  return (
    <ActivityRemovalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="删除活动草稿？"
      dismissible={false}
      actions={actions}
      makePayload={makePayload}
      send={send}
      successMessage={successMessage}
      uncertainTitle="删除结果待核对"
      uncertainMessage="请点击核对删除结果。"
      onDone={onDone}
      body={<p className="t-secondary text-ink-secondary">{`“${name}”将从活动目录移除，已保存的内容会保留备份。`}</p>}
    />
  );
}

/* --------------------------------------------------------------------------
   恢复活动 — activity-workspace-page.js:257-275
   -------------------------------------------------------------------------- */

export interface RestoreActivityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  id: string;
  token: string;
  recycling: boolean;
  onDone: () => void | Promise<void>;
}

export function RestoreActivityDialog({ open, onOpenChange, id, token, recycling, onDone }: RestoreActivityDialogProps) {
  const actions = useMemo<RemovalDialogAction[]>(() => [{ mode: 'restore', label: '确认恢复', primary: true }], []);
  const makePayload = useCallback(() => ({ token, requestId: crypto.randomUUID() }), [token]);
  const send = useCallback((payload: { token: string; requestId: string }) => applyRestoration(id, payload), [id]);
  const successMessage = useCallback(() => (recycling ? '活动已恢复到历史活动' : '活动已恢复到提前结束前的阶段'), [recycling]);

  return (
    <ActivityRemovalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={recycling ? '恢复已删除的活动？' : '恢复提前结束的活动？'}
      actions={actions}
      makePayload={makePayload}
      send={send}
      successMessage={successMessage}
      uncertainTitle="恢复结果待核对"
      uncertainMessage="请点击核对恢复结果，勿重复创建恢复请求。"
      onDone={onDone}
      body={
        <p className="t-secondary text-ink-secondary">
          {recycling
            ? '活动将回到历史活动，原报名、签到和时长记录一并保留。'
            : '将恢复到提前结束前的阶段，保留已有报名、签到、审核及入账记录。报名截止时间等原有规则继续生效。'}
        </p>
      }
    />
  );
}

/* --------------------------------------------------------------------------
   重新打开时长初审 — activity-workspace-page.js:471-484
   Not a §5.3 pending flow: native only blocks closing while saving, and the
   reason is mandatory. Kept here so every irreversible-looking confirm in the
   activity domain lives in one module.
   -------------------------------------------------------------------------- */

export interface ReopenReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  id: string;
  onDone: () => void | Promise<void>;
}

export function ReopenReviewDialog({ open, onOpenChange, id, onDone }: ReopenReviewDialogProps) {
  const { notify } = useFlash();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setReason('');
    setError(null);
    setSaving(false);
    savingRef.current = false;
  }, [open]);

  const beforeClose = useCallback(() => !savingRef.current, []);

  const submit = useCallback(async () => {
    if (savingRef.current) return;
    const text = reason.trim();
    if (!text) {
      setError('请填写退回原因');
      return;
    }
    if (text.length > 500) {
      setError('退回原因不能超过 500 字');
      return;
    }
    setError(null);
    savingRef.current = true;
    setSaving(true);
    try {
      await reopenRunningReview(id, text);
      savingRef.current = false;
      setSaving(false);
      notify({ tone: 'success', title: '已重新打开初审，请核对发生变化的人员后重新预览提交' });
      await onDone();
      onOpenChange(false);
    } catch (failure) {
      savingRef.current = false;
      setSaving(false);
      notify({ tone: 'error', title: failure instanceof Error ? failure.message : '退回初审未完成，请刷新核对' });
    }
  }, [reason, id, notify, onDone, onOpenChange]);

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="重新打开时长初审"
      beforeClose={beforeClose}
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <span className="flex-1" />
          <Button variant="primary" loading={saving} disabled={saving} onClick={() => void submit()}>
            确认退回
          </Button>
        </>
      }
    >
      <div className="stack-3">
        <Notice tone="info">已保存的审核明细保留；请重新核对来源发生变化的人员，完成后再次提交终审。已归档的活动不能退回。</Notice>
        <Field
          name="reopen-reason"
          label="退回原因"
          required
          multiline
          maxLength={500}
          value={reason}
          disabled={saving}
          error={error}
          onInput={(event) => setReason(event.target.value)}
        />
      </div>
    </Modal>
  );
}