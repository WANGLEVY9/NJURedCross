'use client';

/**
 * 分支 3 —— 待审批 / 已退回 / 待发布（原生 activity-approval-workspace.js:11-48
 * 与 activity-publication-choice.js，切片 B 独占）。
 *
 * §5.4 修复：原生把**可编辑的草稿编辑器**放进 `openModal(width 1100)`（:31），
 * 违反「Modal 只用于不可逆确认或临时只读预览」。这里改成 Drawer，并按 NOTES §11.13
 * 在 effect 中装 `useDrawerDraft`；保存成功只 `markSaved()`。
 * 只读的「完整活动信息」保持原生的 Drawer(width 1100)。
 * 「退回活动」与「审批通过 · 发布活动」是不可逆确认，保留 Modal。
 *
 * §5.2：原生加载失败只留一条 notice；这里 `ErrorState` + 重试，重试不重置已填内容。
 *
 * OverlayHost 在 FlashProvider 之外：抽屉 body 不调用 useFlash()，
 * notify / refreshTodos 由页面树捕获后作为 prop 传入（§5.5）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { workspaceDraftErrors, type WorkspaceDraft } from '@njuredcross/shared/activity-workspace';
import { shanghaiInstant } from '@njuredcross/shared/activity-window';
import { ApiError, getSessionState } from '@/lib/api';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useConsoleChrome } from '@/components/console/chrome';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Drawer, Modal, openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ActivityInformationPreview } from './information-detail';
import { DefinitionList } from './activity-bits';
import { ActivityDraftForm, type DraftFormHandle } from './draft-form';
import {
  activityConfig,
  mutateApproval,
  readActivityDetail,
  readWorkspaceContent,
  saveWorkspaceContent,
  type ActivityDetailPayload,
  type WorkspaceContent,
} from './draft-api';
import type { ActivityDetailProps, CatalogEvent } from './workspace-model';

type Notify = (flash: ConsoleFlash) => void;

export interface ApprovalDetailProps extends ActivityDetailProps {
  actionsNode?: ReactNode;
  /** 超管的信息修改入口（切片 C 的管理员信息抽屉 / 切片 B 的变更申请）。 */
  onAdminEdit?: (event: CatalogEvent, onSaved: () => void) => void;
}

interface ApprovalAccess {
  canReview?: boolean;
  canPublish?: boolean;
  canManageRegistration?: boolean;
}

interface ApprovalState {
  detail: ActivityDetailPayload;
  content: WorkspaceContent;
  /** 定时发布判定用的时刻：在异步 load 里取，渲染期保持纯净（react-hooks/purity）。 */
  now: number;
}

function accessOf(event: CatalogEvent | undefined): ApprovalAccess {
  return (event?.approvalAccess ?? {}) as ApprovalAccess;
}

// workspace-content.canEdit covers active registration only. In the approval
// drawer the current stage and its own permission are authoritative.
function canEditApproval(event: CatalogEvent | undefined): boolean {
  const access = accessOf(event);
  switch (event?.['状态']) {
    case '草稿': return access.canManageRegistration === true;
    case '待审核': return access.canReview === true;
    case '可发布': return access.canPublish === true;
    default: return false;
  }
}

function isSuperAdmin(): boolean {
  return (getSessionState().user as { role?: string } | null)?.role === 'super_admin';
}

export function ApprovalDetail({ row, onDirectorySync, actionsNode, onAdminEdit }: ApprovalDetailProps): ReactElement {
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();
  const eventId = row.id;

  const load = useCallback(async (): Promise<ApprovalState> => {
    const [detail, content] = await Promise.all([readActivityDetail(eventId), readWorkspaceContent(eventId)]);
    return { detail, content, now: Date.now() };
  }, [eventId]);
  const { data, error, loaded, refreshError, reload } = useAsyncRegion<ApprovalState>({ load });

  const [previewOpen, setPreviewOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const event = useMemo(() => data?.detail.events.find((item) => item._id === eventId) ?? row.event, [data?.detail.events, eventId, row.event]);
  const content = data?.content;
  const config = useMemo(() => activityConfig(event), [event]);
  const access = accessOf(event);
  const status = String(event?.['状态'] ?? '');
  const publishAt = typeof config.publishAt === 'string' ? config.publishAt : '';
  const returned = status === '草稿';
  const scheduled = status === '报名中' && Date.parse(publishAt) > (data?.now ?? 0);
  const ready = status === '可发布' || scheduled;
  const originalMayEdit = canEditApproval(event);
  const adminEdit = isSuperAdmin() || (row.stage === '已结束' && access.canManageRegistration === true);
  const mayEdit = adminEdit || originalMayEdit;

  const afterChange = useCallback(async () => {
    await reload();
    onDirectorySync();
    void refreshTodos();
  }, [onDirectorySync, refreshTodos, reload]);

  const run = useCallback(
    async (task: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        await task();
      } catch (caught) {
        notify({ tone: 'error', title: '操作未完成，请刷新核对活动状态', message: caught instanceof Error ? caught.message : undefined });
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [notify],
  );

  const openEdit = useCallback(() => {
    if (!mayEdit || !content || !event) return;
    if (adminEdit && !originalMayEdit && onAdminEdit) {
      onAdminEdit(event, () => void afterChange());
      return;
    }
    const submittedClosingRef = { current: false };
    const holder: { current: OverlayController | null } = { current: null };
    const controller = openDrawer({
      title: returned ? '修改退回活动' : '修改待审批活动',
      width: 1100,
      body: (
        <ApprovalEditBody
          holder={holder}
          eventId={eventId}
          initial={content}
          returned={returned}
          notify={notify}
          submittedClosingRef={submittedClosingRef}
          onChanged={afterChange}
        />
      ),
      onClose: () => {
        if (!submittedClosingRef.current) void afterChange();
      },
    });
    holder.current = controller;
  }, [adminEdit, afterChange, content, event, eventId, mayEdit, notify, onAdminEdit, originalMayEdit, returned]);

  const approve = useCallback(() => {
    if (!content) return;
    void run(async () => {
      await mutateApproval(eventId, 'approve', { token: content.token });
      await afterChange();
      setPublishOpen(true);
    });
  }, [afterChange, content, eventId, run]);

  if (error) return <ErrorState error={error} title="活动信息加载失败" onRetry={() => void reload()} />;
  if (!loaded || !content || !event) {
    return (
      <div className="activity-registration-content">
        <SkeletonRows count={6} />
      </div>
    );
  }

  const approval = (config.approval ?? {}) as { reviewerNames?: string[] };
  const approvalReturn = config.approvalReturn as { reason?: string; reviewerName?: string } | undefined;
  const stateText = scheduled
    ? `已安排定时发布：${publishAt.slice(0, 16).replace('T', ' ')}（北京时间）`
    : returned
      ? '已退回，等待修改'
      : ready
        ? '审批已通过，等待发布'
        : '主任团已提交，等待对应终审人审核';
  const unavailable = busy || !mayEdit;

  return (
    <div className="activity-approval-workspace stack-4">
      <div className="activity-draft-toolbar">
        <Button variant="secondary" disabled={busy} onClick={() => setPreviewOpen(true)}>
          活动信息查看
        </Button>
        <Button variant="secondary" disabled={unavailable} onClick={openEdit}>
          活动信息修改
        </Button>
        {!returned && !ready && access.canReview === true ? (
          <>
            <Button variant="primary" disabled={busy} onClick={approve}>
              审批通过
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setReturnOpen(true)}>
              审批退回
            </Button>
          </>
        ) : null}
        {ready && access.canPublish === true ? (
          <>
            <Button variant="primary" disabled={busy} onClick={() => setPublishOpen(true)}>
              {scheduled ? '调整发布' : '发布'}
            </Button>
            {scheduled ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await mutateApproval(eventId, 'schedule', { publishAt: null });
                    await afterChange();
                  })
                }
              >
                取消定时发布
              </Button>
            ) : null}
          </>
        ) : null}
        {actionsNode}
      </div>

      <div className="activity-approval-content stack-4">
        <Panel title="审核进度">
          <div className="stack-3">
            <p className="t-caption" role="status">
              {stateText}
            </p>
            <DefinitionList
              items={[
                ['审批地区', content.content.region === 'suzhou' ? '苏州分部主席团' : '南京地区主席团'],
                ['审核人', (approval.reviewerNames ?? []).join('、') || approvalReturn?.reviewerName || '待分配'],
                ['申请版本', String(event['申请版本'] ?? '')],
                ready ? ['通过时间', String(event['审批时间'] ?? '')] : null,
              ]}
            />
            {approvalReturn?.reason ? <Notice tone="warning">{`退回原因：${approvalReturn.reason}`}</Notice> : null}
          </div>
        </Panel>
        <Panel title="活动信息预览">
          <ActivityInformationPreview content={content.content} responsibleName={content.responsibleName} projectOwnerName={content.projectOwnerName} collaboratorNames={content.collaboratorNames} reviewerNames={content.reviewerNames} />
        </Panel>
      </div>

      {refreshError ? <ErrorState error={refreshError} title="活动信息刷新失败" onRetry={() => void reload()} /> : null}

      <Drawer open={previewOpen} title="完整活动信息" width={1100} footer={null} onOpenChange={setPreviewOpen}>
        <ActivityInformationPreview content={content.content} responsibleName={content.responsibleName} projectOwnerName={content.projectOwnerName} collaboratorNames={content.collaboratorNames} reviewerNames={content.reviewerNames} />
      </Drawer>

      <ReturnApprovalDialog open={returnOpen} onOpenChange={setReturnOpen} eventId={eventId} token={content.token} notify={notify} onDone={() => void afterChange()} />
      <PublicationChoice
        open={publishOpen}
        onOpenChange={setPublishOpen}
        eventId={eventId}
        notify={notify}
        onPublished={() => void afterChange()}
      />
    </div>
  );
}

/* --------------------------------------------------------------------------
   修改抽屉 body —— 复用草稿编辑器，端点换成 workspace-content（原生 :24-27）
   -------------------------------------------------------------------------- */

function ApprovalEditBody({
  holder,
  eventId,
  initial,
  returned,
  notify,
  submittedClosingRef,
  onChanged,
}: {
  holder: { current: OverlayController | null };
  eventId: string;
  initial: WorkspaceContent;
  returned: boolean;
  notify: Notify;
  submittedClosingRef: { current: boolean };
  onChanged: () => Promise<void>;
}): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [locked, setLocked] = useState(false);
  const formRef = useRef<DraftFormHandle | null>(null);
  const sourceRef = useRef(initial);

  useEffect(() => setController(holder.current), [holder]);

  const guard = useDrawerDraft(controller, {
    readFields: () => [],
    readExtraState: () => formRef.current?.hasUnsaved() ?? false,
    isBusy: () => formRef.current?.isSaving() ?? false,
  });

  const endpoints = useMemo(
    () => ({
      save: async ({ expectedVersion, content }: { id: string; expectedVersion: number; content: WorkspaceDraft }) => {
        await saveWorkspaceContent(eventId, { expectedVersion, content, token: sourceRef.current.token });
        const [next, detail] = await Promise.all([readWorkspaceContent(eventId), readActivityDetail(eventId)]);
        const event = detail.events.find((item) => item._id === eventId);
        const canEdit = canEditApproval(event) && returned === (event?.['状态'] === '草稿') && Number(event?.['申请版本']) === next.version;
        sourceRef.current = next;
        return { id: next.id, version: next.version, content: next.content, access: { canEdit } };
      },
      preview: async () => {
        const next = await readWorkspaceContent(eventId);
        if (next.version !== sourceRef.current.version || next.token !== sourceRef.current.token) {
          throw Object.assign(new Error('活动已更新，请关闭后重新打开核对。'), { statusCode: 409 });
        }
        return { content: next.content, errors: workspaceDraftErrors(next.content), digest: next.token };
      },
      confirmPreview: (_id: string, body: { expectedVersion: number; digest: string }) => mutateApproval(eventId, 'workspace-preview', { token: body.digest }),
      submit: (_id: string, body: { expectedVersion: number; digest: string }) => mutateApproval(eventId, 'workspace-resubmit', { token: body.digest }),
    }),
    [eventId, returned],
  );

  const seed = useMemo(
    () => ({ id: initial.id, version: initial.version, content: initial.content, ownerId: initial.ownerId, stage: '草稿' }),
    [initial],
  );

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button variant="secondary" onClick={() => void controller.close()}>
          完成
        </Button>
        <Button variant={returned ? 'secondary' : 'primary'} disabled={locked} onClick={() => formRef.current?.save()}>
          保存修改
        </Button>
        {returned ? (
          <Button variant="primary" disabled={locked} onClick={() => formRef.current?.previewAndSubmit()}>
            预览并提交
          </Button>
        ) : null}
      </>,
    );
  }, [controller, locked, returned]);

  const onSubmitted = useCallback(async () => {
    submittedClosingRef.current = true;
    guard?.markSaved();
    await controller?.close();
    await onChanged();
    notify({ tone: 'success', title: '已重新提交审批' });
  }, [controller, guard, notify, onChanged, submittedClosingRef]);

  return (
    <ActivityDraftForm
      ref={formRef}
      initial={seed}
      notify={notify}
      endpoints={endpoints}
      editable
      allowSubmit={returned}
      showSubmissionActions={returned}
      saveLabel="保存修改"
      saveVariant={returned ? 'secondary' : 'primary'}
      externalActions
      onLockedChange={setLocked}
      onSaved={() => guard?.markSaved()}
      onSubmitted={onSubmitted}
    />
  );
}

/* --------------------------------------------------------------------------
   审批退回 —— 不可逆确认，保留 Modal（原生 :39-43）
   -------------------------------------------------------------------------- */

function ReturnApprovalDialog({
  open,
  onOpenChange,
  eventId,
  token,
  notify,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  token: string;
  notify: Notify;
  onDone: () => void;
}): ReactElement {
  const [reason, setReason] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setReason('');
    setAttempted(false);
    sendingRef.current = false;
    setSending(false);
  }, [open]);

  const trimmed = reason.trim();
  const invalid = attempted && !trimmed;

  const send = useCallback(async () => {
    if (sendingRef.current) return;
    setAttempted(true);
    if (!trimmed) return;
    sendingRef.current = true;
    setSending(true);
    try {
      await mutateApproval(eventId, 'return-approval', { reason: trimmed, token });
      sendingRef.current = false;
      setSending(false);
      onOpenChange(false);
      onDone();
    } catch (caught) {
      notify({ tone: 'error', title: '退回未完成，请刷新核对', message: caught instanceof Error ? caught.message : undefined });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, [eventId, notify, onDone, onOpenChange, token, trimmed]);

  return (
    <Modal
      open={open}
      title="退回活动"
      dismissible={!sending}
      beforeClose={() => !sendingRef.current}
      onOpenChange={onOpenChange}
      footer={
        <>
          <Button variant="secondary" disabled={sending} onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" disabled={sending} loading={sending} onClick={() => void send()}>
            确认退回
          </Button>
        </>
      }
    >
      <Field
        name="return-reason"
        label="退回原因"
        required
        multiline
        rows={4}
        maxLength={500}
        value={reason}
        error={invalid ? '请填写退回原因' : null}
        onInput={(event) => setReason(event.target.value)}
      />
    </Modal>
  );
}

/* --------------------------------------------------------------------------
   审批通过 · 发布活动 —— 原生 activity-publication-choice.js
   发布是不可逆确认（关闭不会撤销审批），保留 Modal。
   -------------------------------------------------------------------------- */

const PUBLISH_OPTIONS = [
  { value: '', label: '请选择发布方式' },
  { value: 'immediate', label: '立即发布' },
  { value: 'scheduled', label: '定时发布' },
];

function PublicationChoice({
  open,
  onOpenChange,
  eventId,
  notify,
  onPublished,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  notify: Notify;
  onPublished: () => void;
}): ReactElement {
  const [method, setMethod] = useState('');
  const [time, setTime] = useState('');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setMethod('');
    setTime('');
    setTimeError(null);
    setUncertain(false);
    busyRef.current = false;
    setBusy(false);
  }, [open]);

  const confirm = useCallback(async () => {
    if (busyRef.current || uncertain) return;
    if (method !== 'immediate' && method !== 'scheduled') {
      notify({ tone: 'warning', title: '请选择发布方式' });
      return;
    }
    let publishAt: string | undefined;
    if (method === 'scheduled') {
      const instant = shanghaiInstant(time);
      if (!instant) {
        setTimeError('请选择定时发布时间');
        return;
      }
      if (instant.timestamp <= Date.now()) {
        setTimeError('请选择未来的北京时间');
        return;
      }
      publishAt = instant.canonical;
    }
    setTimeError(null);
    busyRef.current = true;
    setBusy(true);
    try {
      if (method === 'immediate') await mutateApproval(eventId, 'publish', {});
      else await mutateApproval(eventId, 'schedule', { publishAt });
      busyRef.current = false;
      setBusy(false);
      onOpenChange(false);
      onPublished();
    } catch (caught) {
      const status = caught instanceof ApiError ? caught.status : 0;
      if (!status) {
        setUncertain(true);
      } else {
        notify({ tone: 'error', title: '发布未完成，请核对活动状态', message: caught instanceof Error ? caught.message : undefined });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [eventId, method, notify, onOpenChange, onPublished, time, uncertain]);

  const locked = busy || uncertain;

  return (
    <Modal
      open={open}
      title="审批通过 · 发布活动"
      dismissible={!busy}
      beforeClose={() => !busyRef.current}
      onOpenChange={onOpenChange}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            稍后发布
          </Button>
          <Button variant="primary" disabled={locked} loading={busy} onClick={() => void confirm()}>
            确认发布
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <Notice tone="neutral">审批已通过，发布后开放报名。</Notice>
        <Field name="publish-method" label="发布方式" options={PUBLISH_OPTIONS} value={method} disabled={locked} onInput={(event) => setMethod(event.target.value)} />
        {method === 'scheduled' ? (
          <Field
            name="publish-at"
            label="定时发布时间（北京时间）"
            type="datetime-local"
            step={60}
            value={time}
            disabled={locked}
            error={timeError}
            onInput={(event) => {
              setTime(event.target.value);
              setTimeError(null);
            }}
          />
        ) : null}
        {uncertain ? <Notice tone="warning">发布结果待核对，请刷新活动确认结果。</Notice> : null}
      </div>
    </Modal>
  );
}