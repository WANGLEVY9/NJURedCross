'use client';

/**
 * Record drawer (查看与下载 / 预览与终审) and the legacy preview→create drawer.
 * reimbursement-summary.js:280-371. The activity-review workflow creates the
 * draft directly and reviews it in the record drawer; the legacy flow previews
 * first, then swaps the same drawer body to the generated record.
 */
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerConfirmation, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { reimbursementAmount, reimbursementsApi, type SummaryCreateBody, type SummaryRecord } from '../api';
import { FormTable, MaterialDirectory, RecordBody, UnmergedLinks } from './form-table';

export function RecordDrawer({
  record,
  mayGenerate,
  onOpenChange,
  onReviewed,
}: {
  record: SummaryRecord | null;
  mayGenerate: boolean;
  onOpenChange: (open: boolean) => void;
  onReviewed: () => void;
}) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<SummaryRecord | null>(record);
  const [checked, setChecked] = useState(false);
  const [scope, setScope] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<'approve' | 'return' | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef({ note, checked, scope });
  useEffect(() => {
    draftRef.current = { note, checked, scope };
  });

  useEffect(() => {
    if (!record) return;
    setSubject(record);
    setChecked(false);
    setScope(false);
    setNote('');
    setNoteError(null);
    setFeedback(null);
    setDeciding(null);
    busyRef.current = false;
  }, [record]);

  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  const actionable = subject?.protocolVersion === 2 && subject?.status === 'draft' && mayGenerate;

  const confirmReview = useDrawerConfirmation(record !== null && actionable);

  const decide = async (passing: boolean) => {
    if (busyRef.current || !subject) return;
    setFeedback(null);
    if (passing && (!checked || !scope)) {
      setFeedback('请先核对完整材料并确认本次申请范围。');
      return;
    }
    if (!passing && !note.trim()) {
      setNoteError('请填写退回初审的原因');
      noteRef.current?.focus();
      return;
    }
    busyRef.current = true;
    setDeciding(passing ? 'approve' : 'return');
    try {
      const confirmed = await confirmReview({
        title: passing ? '确认本次活动终审通过？' : '将本批申请退回各自初审人？',
        description: `${subject.selections.length} 笔申请 · ${reimbursementAmount(subject.totalCents)}。${passing ? '通过后进入待打款。' : '相关申请将重新进入初审。'}`,
        confirmLabel: passing ? '确认终审通过' : '确认退回',
      });
      if (!confirmed) return;
      await reimbursementsApi.reviewSummary(subject.id, {
        action: passing ? 'approve' : 'return',
        stateVersion: subject.stateVersion,
        materialsChecked: checked,
        scopeConfirmed: scope,
        note: note.trim(),
      });
      guard?.markSaved();
      onReviewed();
    } catch (error) {
      setFeedback((error as ApiError)?.message || '终审操作未完成，请重试。');
    } finally {
      busyRef.current = false;
      setDeciding(null);
    }
  };

  return (
    <Drawer
      open={record !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title={subject ? `${subject.activity.name} · ${subject.code}` : '活动汇总'}
      eyebrow="财务报销"
      className="rb-summary"
      width={1050}
      footer={
        actionable ? (
          <>
            <Button variant="secondary" onClick={() => decide(false)} loading={deciding === 'return'} disabled={deciding !== null}>
              退回初审
            </Button>
            <Button variant="primary" onClick={() => decide(true)} loading={deciding === 'approve'} disabled={deciding !== null}>
              终审通过，进入待打款
            </Button>
          </>
        ) : null
      }
    >
      {subject ? (
        <div className="stack-5">
          <RecordBody record={subject} />
          {actionable ? (
            <section className="stack-4">
              <Checkbox label="已核对完整报销表及全部合并材料" checked={checked} onCheckedChange={(value) => setChecked(value === true)} disabled={deciding !== null} />
              <Checkbox
                label="已确认本次活动申请范围和重复材料，不遗漏或重复申报"
                checked={scope}
                onCheckedChange={(value) => setScope(value === true)}
                disabled={deciding !== null}
              />
              <Field
                ref={noteRef}
                label="终审意见"
                name="activityFinalNote"
                multiline
                maxLength={1000}
                hint="退回初审时必填。"
                value={note}
                error={noteError}
                disabled={deciding !== null}
                onInput={(event) => {
                  setNote(event.target.value);
                  if (event.target.value.trim()) setNoteError(null);
                }}
              />
              <div aria-live="polite">
                {feedback ? (
                  <Notice tone={feedback === '请先核对完整材料并确认本次申请范围。' ? 'warning' : 'error'}>{feedback}</Notice>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </Drawer>
  );
}

export interface PreviewState {
  summary: SummaryRecord;
  body: SummaryCreateBody;
}

export function PreviewDrawer({
  preview,
  onOpenChange,
  onCreated,
}: {
  preview: PreviewState | null;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<PreviewState | null>(preview);
  const [created, setCreated] = useState<SummaryRecord | null>(null);
  const [duplicateChecked, setDuplicateChecked] = useState(false);
  const [warning, setWarning] = useState<{ message: string; title?: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const duplicateRef = useRef<HTMLButtonElement | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef(duplicateChecked);
  useEffect(() => {
    draftRef.current = duplicateChecked;
  });

  useEffect(() => {
    if (!preview) return;
    setSubject(preview);
    setCreated(null);
    setDuplicateChecked(false);
    setWarning(null);
    setCreating(false);
    busyRef.current = false;
  }, [preview]);

  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  const confirmCreation = useDrawerConfirmation(preview !== null);

  const create = async () => {
    if (busyRef.current || !subject) return;
    const summary = subject.summary;
    if (summary.duplicateMaterials.length && !duplicateChecked) {
      setWarning({ message: '请先核对重复材料并勾选确认。' });
      duplicateRef.current?.focus();
      return;
    }
    setWarning(null);
    busyRef.current = true;
    setCreating(true);
    try {
      const confirmed = await confirmCreation({
        title: '确认生成活动汇总？',
        description: `${summary.activity.name} · ${summary.selections.length} 笔 · ${reimbursementAmount(summary.totalCents)}。生成后标记为已纳入汇总，不表示付款完成。`,
        confirmLabel: '确认生成',
      });
      if (!confirmed) return;
      const generated = await reimbursementsApi.createSummary({ ...subject.body, duplicateMaterialsConfirmed: duplicateChecked });
      guard?.markSaved();
      setCreated(generated.summary);
      onCreated();
    } catch (error) {
      setWarning({ message: (error as ApiError)?.message || '生成未完成，请重试。', title: '生成未完成，申请未重复纳入' });
    } finally {
      busyRef.current = false;
      setCreating(false);
    }
  };

  const summary = subject?.summary;

  return (
    <Drawer
      open={preview !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title="活动报销表预览"
      eyebrow="财务报销"
      className="rb-summary"
      width={860}
      footer={
        created ? (
          <Button variant="secondary" onClick={() => void controller?.close()}>
            完成
          </Button>
        ) : (
          <Button variant="primary" onClick={create} loading={creating} disabled={creating}>
            生成报销表与材料包
          </Button>
        )
      }
    >
      {subject && summary ? (
        created ? (
          <RecordBody record={created} />
        ) : (
          <div className="stack-4">
            <FormTable summary={summary} />
            {summary.duplicateMaterials.length ? (
              <div className="stack-3">
                <Notice tone="warning">{`有 ${summary.duplicateMaterials.length} 份字节相同的材料出现在多笔申请中，请核对是否重复申报或合理分摊。`}</Notice>
                <Checkbox
                  ref={duplicateRef}
                  label="已人工核对相同材料，没有重复申报金额"
                  checked={duplicateChecked}
                  onCheckedChange={(value) => setDuplicateChecked(value === true)}
                  disabled={creating}
                />
              </div>
            ) : null}
            <p className="t-secondary">{`后附 ${summary.selections.length} 笔申请材料，共 ${summary.attachmentPages} 页。审批签字与公章栏留空。`}</p>
            <MaterialDirectory record={summary} />
            <UnmergedLinks record={summary} />
            <div aria-live="polite">
              {warning ? (
                <Notice tone={warning.title ? 'error' : 'warning'} title={warning.title}>
                  {warning.message}
                </Notice>
              ) : null}
            </div>
          </div>
        )
      ) : null}
    </Drawer>
  );
}