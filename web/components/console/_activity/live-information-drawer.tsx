'use client';

/**
 * 活动实时信息修改抽屉 —— 原生 activity-live-information.js 的 React 完整移植。
 *
 * 适用范围：报名中（workspace-regional）与进行中（workspaceSubmission）阶段，
 * 持有 canEditInformation（或报名阶段的 canPublish）权限的负责人／主席团可编辑完整活动信息
 * （含岗位、时间、人数、时长、负责人、报名通知等），端点为 GET/PATCH {base}/workspace-content。
 *
 * 相比原生 openModal(width:1400)：按设计系统改用 Drawer（<=720px 自动转为底部 Sheet），
 * 并装配 useDrawerDraft 保护未保存编辑；完整保留 pendingEdit / lastEdit 幂等核对流程。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { WorkspaceDraft } from '@njuredcross/shared/activity-workspace';
import { ApiError } from '@/lib/api';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ActivityDraftForm, type DraftFormHandle } from './draft-form';
import { readWorkspaceContent, saveWorkspaceContent, type WorkspaceContent } from './draft-api';
import type { CatalogEvent } from './workspace-model';

type Notify = (flash: ConsoleFlash) => void;

interface PendingLiveEdit {
  expectedVersion: number;
  token: string;
  content: WorkspaceDraft;
}

interface LastLiveEdit {
  token?: string;
  status?: string;
}

function asPendingEdit(value: unknown): PendingLiveEdit | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<PendingLiveEdit>;
  if (typeof candidate.token !== 'string' || !candidate.content || typeof candidate.content !== 'object') return null;
  return {
    expectedVersion: Number(candidate.expectedVersion ?? 0),
    token: candidate.token,
    content: candidate.content as WorkspaceDraft,
  };
}

function asLastEdit(value: unknown): LastLiveEdit | null {
  if (!value || typeof value !== 'object') return null;
  return value as LastLiveEdit;
}

function statusOf(error: unknown): number {
  if (error instanceof ApiError) return error.status;
  const code = (error as { status?: number; statusCode?: number } | null)?.status ??
    (error as { statusCode?: number } | null)?.statusCode;
  return typeof code === 'number' ? code : 0;
}

interface LiveBodyProps {
  eventId: string;
  holder: { current: OverlayController | null };
  notify: Notify;
  refreshTodos: () => Promise<void>;
  onSaved: () => void | Promise<void>;
}

function LiveInformationBody({ eventId, holder, notify, refreshTodos, onSaved }: LiveBodyProps): ReactElement | null {
  const load = useCallback(() => readWorkspaceContent(eventId), [eventId]);
  const { data, error, loading, loaded, reload } = useAsyncRegion<WorkspaceContent>({ load });

  const [controller, setController] = useState<OverlayController | null>(null);
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState<PendingLiveEdit | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);

  const formRef = useRef<DraftFormHandle | null>(null);
  const sourceRef = useRef<WorkspaceContent | null>(null);
  const pendingRef = useRef<PendingLiveEdit | null>(null);
  const busyRef = useRef(false);
  const initializedRef = useRef(false);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  useEffect(() => {
    if (!data) return;
    sourceRef.current = data;
    if (!initializedRef.current) {
      initializedRef.current = true;
      const serverPending = asPendingEdit(data.pendingEdit);
      if (serverPending) {
        pendingRef.current = serverPending;
        setPending(serverPending);
        setWarning('存在上次待核对的活动信息修改，请先核对保存结果。');
      }
    }
  }, [data]);

  const guard = useDrawerDraft(controller, {
    readFields: () => [],
    readExtraState: () => formRef.current?.hasUnsaved() ?? false,
    isBusy: () => busyRef.current || (formRef.current?.isSaving() ?? false),
  });

  const finishSaved = useCallback(async () => {
    guard?.markSaved();
    busyRef.current = false;
    setReconciling(false);
    await controller?.close();
    notify({ tone: 'success', title: '活动信息已保存' });
    void refreshTodos();
    try {
      await onSaved();
    } catch (caught) {
      notify({
        tone: 'warning',
        title: '活动信息已保存，页面刷新失败',
        message: caught instanceof Error ? caught.message : '请重新加载页面查看最新内容',
      });
    }
  }, [controller, guard, notify, onSaved, refreshTodos]);

  const reconcile = useCallback(async () => {
    const request = pendingRef.current;
    if (busyRef.current || !request) return;
    busyRef.current = true;
    setReconciling(true);
    try {
      const current = await readWorkspaceContent(eventId);
      sourceRef.current = current;
      const last = asLastEdit(current.lastEdit);
      const currentPending = asPendingEdit(current.pendingEdit);
      if (last?.token === request.token && last.status === 'complete') {
        pendingRef.current = null;
        setPending(null);
      } else if (currentPending?.token === request.token) {
        await saveWorkspaceContent(eventId, currentPending);
        pendingRef.current = null;
        setPending(null);
      } else if (current.token === request.token && current.version === request.expectedVersion) {
        await saveWorkspaceContent(eventId, request);
        pendingRef.current = null;
        setPending(null);
      } else {
        throw new Error('原保存请求与当前活动不一致，填写内容已保留，请管理员核对');
      }
      setWarning(null);
      await finishSaved();
    } catch (caught) {
      busyRef.current = false;
      setReconciling(false);
      notify({
        tone: 'error',
        title: '保存结果仍待核对',
        message: caught instanceof Error ? caught.message : undefined,
      });
    }
  }, [eventId, finishSaved, notify]);

  const endpoints = useMemo(
    () => ({
      save: async ({ content }: { id: string; expectedVersion: number; content: WorkspaceDraft }) => {
        if (pendingRef.current) throw new Error('请先核对上次保存结果');
        const source = sourceRef.current;
        if (!source) throw new Error('活动信息尚未加载完成');
        const request: PendingLiveEdit = {
          expectedVersion: source.version,
          token: source.token,
          content,
        };
        pendingRef.current = request;
        try {
          await saveWorkspaceContent(eventId, request);
          pendingRef.current = null;
          setPending(null);
          setWarning(null);
          await finishSaved();
          return {
            id: source.id,
            version: source.version + 1,
            content,
            access: { canEdit: source.canEdit },
          };
        } catch (caught) {
          const status = statusOf(caught);
          if (!status || status >= 500) {
            setPending(request);
            setWarning('保存结果待核对，填写内容已保留，请点击下方「核对保存结果」。');
            const wrapped = new Error(caught instanceof Error ? caught.message : '保存结果待核对');
            throw wrapped;
          }
          pendingRef.current = null;
          setPending(null);
          throw caught;
        }
      },
      preview: async () => {
        const source = sourceRef.current;
        if (!source) throw new Error('活动信息尚未加载完成');
        return { content: source.content, errors: [], digest: source.token };
      },
      confirmPreview: async () => undefined,
      submit: async () => undefined,
    }),
    [eventId, finishSaved],
  );

  const seed = useMemo(() => {
    if (!data) return null;
    const serverPending = asPendingEdit(data.pendingEdit);
    return {
      id: data.id,
      version: data.version,
      ownerId: data.ownerId,
      stage: '草稿',
      content: serverPending?.content ?? data.content,
    };
  }, [data]);

  const editable = Boolean(data && data.canEdit !== false && !pending);

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button variant="ghost" disabled={reconciling} onClick={() => void controller.close()}>
          取消
        </Button>
        <span className="flex-1" />
        {pending ? (
          <Button variant="secondary" loading={reconciling} onClick={() => void reconcile()}>
            核对保存结果
          </Button>
        ) : null}
        <Button variant="primary" disabled={!editable || locked || reconciling} onClick={() => formRef.current?.save()}>
          保存修改
        </Button>
      </>,
    );
  }, [controller, editable, locked, pending, reconcile, reconciling]);

  if (loading && !loaded) return <SkeletonRows count={6} />;
  if (error) return <ErrorState title="活动信息加载失败" error={error} onRetry={() => void reload()} />;
  if (!seed) return null;

  return (
    <div className="stack-3">
      {warning ? <Notice tone="warning">{warning}</Notice> : null}
      <ActivityDraftForm
        ref={formRef}
        initial={seed}
        notify={notify}
        endpoints={endpoints}
        editable={editable}
        allowSubmit={false}
        showSubmissionActions={false}
        saveLabel="保存修改"
        saveVariant="primary"
        externalActions
        onLockedChange={setLocked}
        onSaved={() => guard?.markSaved()}
      />
    </div>
  );
}

/**
 * 打开实时活动信息编辑抽屉（报名中／进行中完整字段修改）。
 * 窄屏（<=720px）由 base.css 自动转为底部 Sheet。
 */
export function useLiveInformationDrawer(): {
  open: (event: CatalogEvent, onSaved: () => void | Promise<void>) => void;
} {
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();

  const open = useCallback(
    (event: CatalogEvent, onSaved: () => void | Promise<void>) => {
      const holder: { current: OverlayController | null } = { current: null };
      const controller = openDrawer({
        title: '活动信息修改',
        width: 1100,
        body: (
          <LiveInformationBody
            eventId={event._id}
            holder={holder}
            notify={notify}
            refreshTodos={refreshTodos}
            onSaved={onSaved}
          />
        ),
      });
      holder.current = controller;
    },
    [notify, refreshTodos],
  );

  return { open };
}
