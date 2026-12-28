'use client';

/**
 * The three request-scoped drawers of the finance workspace:
 * 条目来源 (reimbursement-finance.js:48-61), 退回初审 (:63-87) and
 * 终审修改申请信息 (reimbursement-request-edit.js).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '@/components/console/use-media';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { reimbursementAmount, reimbursementsApi } from '../api';
import { financeApi } from './finance-api';
import { BundleMaterials, RequestInfo } from './materials';
import { RequestEditor, initialEditorValue, type EditorHandle, type EditorValue } from './request-editor';
import type { FinanceBatch, FinanceRequest } from './model';

const NARROW_QUERY = '(max-width: 720px)';
const EMPTY_VALUE: EditorValue = {
  activityId: '',
  activityName: '',
  campus: '南京',
  amount: '',
  purpose: '',
  expenseDate: '',
  voucherNote: '',
  items: [],
};

export function RequestSourceDrawer({
  requestId,
  canEdit,
  onOpenChange,
  onReturn,
  onEdit,
}: {
  requestId: string | null;
  canEdit: boolean;
  onOpenChange: (open: boolean) => void;
  onReturn: (request: FinanceRequest) => void;
  onEdit: (request: FinanceRequest) => void;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const load = useCallback(() => financeApi.requestDetails(requestId ?? ''), [requestId]);
  const region = useAsyncRegion({ load, lazy: true });
  const reload = region.reload;

  useEffect(() => {
    if (requestId) void reload();
  }, [requestId, reload]);

  const request = region.data?.request;
  const ready = request && request.id === requestId ? request : null;
  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={requestId !== null}
      onOpenChange={onOpenChange}
      title={ready ? `条目来源 · ${ready.code}` : '条目来源'}
      eyebrow="终审财务工作台"
      className="rb-finance"
      width={1050}
      footer={
        canEdit && ready?.status === 'final_pending' ? (
          <>
            <Button variant="secondary" onClick={() => onReturn(ready)}>
              退回初审
            </Button>
            <span className="flex-1" />
            <Button variant="primary" onClick={() => onEdit(ready)}>
              修改申请信息
            </Button>
          </>
        ) : null
      }
    >
      <div className="stack-4 rb-finance__source">
        {region.loading && !ready ? <SkeletonRows count={4} /> : null}
        {ready ? (
          <>
            <RequestInfo request={ready} />
            <BundleMaterials request={ready} />
          </>
        ) : null}
        {region.error ? <ErrorState title="条目来源暂时无法加载" error={region.error} onRetry={() => void reload()} /> : null}
      </div>
    </Surface>
  );
}

export function ReturnRequestDrawer({
  request,
  batches,
  onOpenChange,
  onSaved,
}: {
  request: FinanceRequest | null;
  batches: FinanceBatch[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<FinanceRequest | null>(request);
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!request) return;
    setSubject(request);
    setNote('');
    setFieldError(null);
    setFormError(null);
    busyRef.current = false;
  }, [request]);

  const guard = useDrawerDraft(controller, { isBusy: () => busyRef.current });
  const draft = subject
    ? batches.find((batch) => batch.status === 'draft' && (batch.selections ?? []).some((selection) => selection.requestId === subject.id))
    : undefined;

  const submit = async () => {
    if (busyRef.current || !subject) return;
    const value = note.trim();
    if (!value) {
      setFieldError('请填写退回原因');
      noteRef.current?.focus();
      return;
    }
    setFieldError(null);
    setFormError(null);
    busyRef.current = true;
    try {
      await reimbursementsApi.review(subject.id, {
        action: 'final-return',
        revision: subject.revision,
        stateVersion: subject.stateVersion,
        note: value,
      });
      guard?.markSaved();
      onSaved();
    } catch (error) {
      setFormError((error as ApiError).message || '退回未完成。');
    } finally {
      busyRef.current = false;
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={request !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title={request ? `退回初审 · ${request.code}` : subject ? `退回初审 · ${subject.code}` : '退回初审'}
      eyebrow="终审财务工作台"
      className="rb-finance"
      width={720}
      footer={
        <Button variant="primary" onClick={submit}>
          确认退回初审
        </Button>
      }
    >
      <div className="stack-4">
        {subject ? (
          <Notice tone="warning">
            {`将整笔申请退回初审：${subject.name} · ${reimbursementAmount(subject.amountCents)} · ${subject.expenseItems?.length || 1} 项支出。`}
          </Notice>
        ) : null}
        {draft ? <Notice tone="neutral">{`该申请已进入草稿 ${draft.code}，退回后这批材料需重新生成。`}</Notice> : null}
        <Field
          ref={noteRef}
          label="退回原因"
          name="financeFinalReturnNote"
          multiline
          rows={3}
          required
          maxLength={1000}
          hint="必填。退回后由初审人联系申请人补充材料，本环节不生成终审材料。"
          value={note}
          error={fieldError}
          onInput={(event) => {
            setNote(event.target.value);
            if (event.target.value.trim()) setFieldError(null);
          }}
        />
        <div aria-live="polite">{formError ? <Notice tone="error" title="退回未完成">{formError}</Notice> : null}</div>
      </div>
    </Surface>
  );
}

export function EditRequestDrawer({
  request,
  onOpenChange,
  onSaved,
}: {
  request: FinanceRequest | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<FinanceRequest | null>(request);
  const [value, setValue] = useState<EditorValue>(EMPTY_VALUE);
  const [formError, setFormError] = useState<string | null>(null);
  const editorRef = useRef<EditorHandle | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!request) return;
    setSubject(request);
    setValue(initialEditorValue(request));
    setFormError(null);
    busyRef.current = false;
  }, [request]);

  const guard = useDrawerDraft(controller, { isBusy: () => busyRef.current });

  const submit = async () => {
    if (busyRef.current || !subject) return;
    const changes = editorRef.current?.read();
    if (!changes) return;
    setFormError(null);
    busyRef.current = true;
    try {
      await financeApi.editRequest(subject.id, { revision: subject.revision, stateVersion: subject.stateVersion, changes });
      guard?.markSaved();
      onSaved();
    } catch (error) {
      setFormError((error as ApiError).message || '申请修改未保存。');
    } finally {
      busyRef.current = false;
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={request !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title="终审修改申请信息"
      eyebrow="终审财务工作台"
      className="rb-finance"
      width={780}
      footer={
        <Button variant="primary" onClick={submit}>
          保存申请修改
        </Button>
      }
    >
      <div className="stack-4">
        {subject ? <RequestEditor ref={editorRef} request={subject} value={value} onChange={setValue} /> : null}
        <div aria-live="polite">{formError ? <Notice tone="error" title="保存未完成">{formError}</Notice> : null}</div>
      </div>
    </Surface>
  );
}