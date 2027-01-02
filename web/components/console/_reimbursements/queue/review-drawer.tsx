'use client';

import { useEffect, useRef, useState } from 'react';
import { buttonVariants, Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { ConsoleLink } from '@/components/console/console-link';
import { Drawer, useDrawerConfirmation, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { reimbursementAmount, reimbursementsApi, type ReimbursementWorkflow } from '../api';
import type { InvoiceChecks } from './checks';
import { reimbursementReviewFailureTitle } from '@njuredcross/shared/reimbursement-finance-contract';
import { evidenceAmountCents } from '@njuredcross/shared/reimbursement-cross-checks';
import { finalReturnNote, mayHandle, type QueueRequest } from './model';
import { BundleDetails } from './bundle-details';
import { RequestInfo } from './request-info';
import { InitialEditor, type EditorValues, type InitialEditorHandle } from './initial-editor';
import { SectionHead } from './bits';

export interface ReviewDrawerProps {
  item: QueueRequest | null;
  workflow: ReimbursementWorkflow | undefined;
  checks: InvoiceChecks | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

/** reimbursements.js:89-155 — the review drawer, width 1050, materials left / review right. */
export function ReviewDrawer({ item, workflow, checks, onOpenChange, onSaved }: ReviewDrawerProps) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<QueueRequest | null>(item);
  const [draft, setDraft] = useState<QueueRequest | null>(item);
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [checkedInvalid, setCheckedInvalid] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [returnAlert, setReturnAlert] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [formError, setFormError] = useState<{ title: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const noteRef = useRef<FieldHandle | null>(null);
  const checkRef = useRef<HTMLButtonElement | null>(null);
  const editorRef = useRef<InitialEditorHandle | null>(null);
  const editorValues = useRef<EditorValues | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef({ note: '', checked: false, editor: null as EditorValues | null });

  useEffect(() => {
    if (!item) return;
    setSubject(item);
    setDraft(structuredClone(item));
    setNote('');
    setChecked(false);
    setCheckedInvalid(false);
    setNoteError(null);
    setReturnAlert(false);
    setWarning(null);
    setFormError(null);
    setBusy(false);
    busyRef.current = false;
    editorValues.current = null;
  }, [item]);

  useEffect(() => {
    draftRef.current = { note, checked, editor: editorValues.current };
  });

  const guard = useDrawerDraft(controller, {
    readFields: () => draftRef.current,
    isBusy: () => busyRef.current,
  });

  const version = workflow?.version ?? 2;
  const activityReview = workflow?.activityReview === true;
  const finalStage = subject?.status === 'final_pending';
  const actionable = subject ? mayHandle(subject, workflow) : false;
  const confirm = useDrawerConfirmation(actionable && item !== null);
  const editing = actionable && !finalStage && version === 3;
  const approveLabel = version === 1 ? '审核通过' : finalStage ? '复审通过' : '初审通过并送复审';
  const backLabel = version === 1 ? '退回补充' : finalStage ? '退回初审' : '退回申请人补充';
  const approveIsLink = activityReview && finalStage;

  const applyEditor = (values: EditorValues) => {
    editorValues.current = values;
    setDraft((previous) => {
      if (!previous) return previous;
      const cents = evidenceAmountCents(values.amount);
      return {
        ...previous,
        activityId: values.activityId,
        activityName: values.activityName,
        activityNameSnapshot: values.activityName,
        amountCents: cents === null ? previous.amountCents : cents,
        purpose: values.purpose,
        expenseDate: values.expenseDate,
        voucherNote: values.voucherNote,
        initialAssignment: { ...previous.initialAssignment, campus: values.campus },
        expenseItems: values.expenseItems.map((row) => ({
          ...previous.expenseItems.find((entry) => entry.id === row.id),
          ...row,
          amountCents: evidenceAmountCents(row.amount) ?? 0,
        })),
      };
    });
  };

  const decide = async (passing: boolean) => {
    if (busyRef.current || !subject) return;
    setNoteError(null);
    setWarning(null);
    setFormError(null);
    setReturnAlert(false);
    if (!passing && !note.trim()) {
      setNoteError('请说明需要补充的材料或信息');
      setReturnAlert(true);
      noteRef.current?.focus();
      return;
    }
    let changes: EditorValues | null = null;
    if (passing) {
      if (editing) {
        changes = editorRef.current?.read() ?? null;
        if (!changes) return;
      }
      if (!checked) {
        setCheckedInvalid(true);
        setWarning('请逐份核对原材料与申请金额，并勾选确认。');
        checkRef.current?.focus();
        return;
      }
    }
    busyRef.current = true;
    setBusy(true);
    const action = version === 1 ? (passing ? 'approve' : 'return') : `${finalStage ? 'final' : 'initial'}-${passing ? 'approve' : 'return'}`;
    try {
      const confirmed = await confirm({
        title: `${passing ? approveLabel : backLabel}？`,
        description: `${subject.name} · ${reimbursementAmount(passing ? (draft?.amountCents ?? subject.amountCents) : subject.amountCents)} · 第 ${subject.revision} 版材料。`,
        confirmLabel: passing ? '确认通过' : '确认退回',
      });
      if (!confirmed) return;
      await reimbursementsApi.review(subject.id, {
        action,
        revision: subject.revision,
        note: note.trim(),
        ...(version >= 2 ? { stateVersion: subject.stateVersion } : {}),
        materialsChecked: checked,
        ...(changes ? { changes } : {}),
      });
      guard?.markSaved();
      onSaved();
    } catch (error) {
      setFormError({
        title: reimbursementReviewFailureTitle(error as ApiError),
        message: (error as ApiError)?.message || '请刷新申请列表后核对审核状态。',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const caption = finalStage
    ? activityReview
      ? '整批通过请在活动终审中完成；材料不合格可在此退回初审。'
      : '通过后进入待打款；退回交由初审处理。'
    : activityReview
      ? '核对合并材料后可直接通过或退回，条目材料已自动整理。'
      : '先核对并生成本版材料，再送复审。生成材料不会自动送审。';

  return (
    <Drawer
      open={item !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title={(item ?? subject) ? `报销材料 · ${(item ?? subject)?.code}` : '报销材料'}
      width={1050}
      className="rb-queue rb-queue__drawer"
      footer={
        actionable && subject ? (
          <>
            <div className="rb-queue__return-action">
              <Button variant="secondary" disabled={busy} onClick={() => void decide(false)}>
                {backLabel}
              </Button>
              {returnAlert ? (
                <div role="alert">
                  <Notice tone="error">请先填写审核意见后退回</Notice>
                </div>
              ) : null}
            </div>
            <span className="flex-1" />
            {approveIsLink ? (
              <ConsoleLink
                href={`/console/reimbursements/summary?activity=${encodeURIComponent(subject.activityId || '')}`}
                className={buttonVariants({ variant: 'primary' })}
              >
                前往活动终审
              </ConsoleLink>
            ) : (
              <Button variant="primary" disabled={busy} onClick={() => void decide(true)}>
                {approveLabel}
              </Button>
            )}
          </>
        ) : null
      }
    >
      {subject && draft ? (
        <div className="rb-queue__layout">
          <BundleDetails request={draft} checks={checks} originalsFirst mergedFirst={activityReview} />
          <aside className="stack-5 rb-queue__sidebar">
            <SectionHead title="申请与审核" />
            {editing ? (
              <InitialEditor ref={editorRef} item={subject} disabled={busy} onChange={applyEditor} />
            ) : (
              <RequestInfo request={subject} />
            )}
            {actionable ? (
              <div className="stack-4 rb-queue__decision">
                <SectionHead title={finalStage ? '复审核对' : '初审核对'} />
                {subject.status === 'initial_returned' ? <Notice tone="warning">{`复审意见：${finalReturnNote(subject)}`}</Notice> : null}
                <Checkbox
                  ref={checkRef}
                  label="已逐份核对原材料与申请金额"
                  name="materialsChecked"
                  checked={checked}
                  disabled={busy}
                  aria-invalid={checkedInvalid || undefined}
                  onCheckedChange={(next) => {
                    setChecked(next === true);
                    setCheckedInvalid(false);
                  }}
                />
                <Field
                  ref={noteRef}
                  label="审核意见"
                  name="reviewNote"
                  multiline
                  rows={3}
                  maxLength={1000}
                  hint="退回时必填，请说明需补充的内容。"
                  value={note}
                  error={noteError}
                  disabled={busy}
                  onInput={(event) => {
                    setNote(event.target.value);
                    setNoteError(null);
                    if (event.target.value.trim()) setReturnAlert(false);
                  }}
                />
                <div aria-live="polite">
                  {warning ? <Notice tone="warning">{warning}</Notice> : null}
                  {formError ? (
                    <Notice tone="error" title={formError.title}>
                      {formError.message}
                    </Notice>
                  ) : null}
                </div>
                <p className="t-caption t-muted">{caption}</p>
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}
    </Drawer>
  );
}