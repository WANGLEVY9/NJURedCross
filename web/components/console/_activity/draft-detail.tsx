'use client';

/**
 * 分支 2 —— 活动草稿（原生 activity-workspace-page.js:322-347，切片 B 独占）。
 *
 * 原生把列表里的草稿对象直接喂给编辑器；冻结的 `ActivityRow.draft` 是 `DraftRecord`，
 * 不含 version/access/ownerId，所以这里用 W2 `GET {root}/{id}` 取权威草稿，
 * 并与 D2 `GET {root}/capabilities` 合并成一次区域加载（creationScopes 只来自 D2，
 * 原生 :564）。`useAsyncRegion` 自带序号守卫，陈旧响应不会落到面板上（§4.2）。
 *
 * §5.2：原生加载失败只留一条 notice；这里用 `ErrorState` + 重试，
 * 且重试只重取，不重置已填内容（表单在数据到达后才挂载）。
 *
 * §4.3：`submissionStatus==='pending'` 且 `access.canReconcile ?? canSubmit` 时
 * 只暴露「核对提交结果」（W7，body 必须恰好 `{}`），**不再给提交按钮**；
 * `access.canRestore` 时追加「恢复为可编辑草稿」（W8）。
 */
import { useCallback, useState, type ReactElement, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getSessionState } from '@/lib/api';
import { useFlash } from '@/components/console/flash';
import { useConsoleChrome } from '@/components/console/chrome';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import { confirmAction } from '@/components/ui/overlay';
import { ActivityDraftForm } from './draft-form';
import {
  confirmDraftPreview,
  previewDraft,
  readDraft,
  readDraftCapabilities,
  reconcileDraft,
  restoreDraft,
  saveDraft,
  submitDraft,
  type DraftCapabilities,
  type DraftPayload,
} from './draft-api';
import type { ActivityDetailProps } from './workspace-model';

export interface DraftDetailProps extends ActivityDetailProps {
  /** 原生 moreActions(row)，由 detail.tsx 注入。 */
  actionsNode?: ReactNode;
  /** 未保存编辑上报给 detail.tsx 的离开守卫（原生 leave()）。 */
  onDirtyChange?: (dirty: boolean) => void;
}

interface DraftState {
  draft: DraftPayload;
  capabilities: DraftCapabilities | null;
}

const ENDPOINTS = {
  save: ({ id, expectedVersion, content }: { id: string; expectedVersion: number; content: DraftPayload['content'] }) => saveDraft(id, { expectedVersion, content }),
  preview: (id: string, expectedVersion: number) => previewDraft(id, expectedVersion),
  confirmPreview: (id: string, body: { expectedVersion: number; digest: string }) => confirmDraftPreview(id, body),
  submit: (id: string, body: { expectedVersion: number; digest: string }) => submitDraft(id, body),
};

/** 原生 currentActor：会话账号 id，缺省退回用户名（activity-project-people.js:11）。 */
function currentActor(): string {
  const user = getSessionState().user as { accountId?: string; username?: string } | null;
  return user?.accountId || user?.username || '';
}

export function DraftDetail({ row, onDirectorySync, capabilities, actionsNode, onDirtyChange }: DraftDetailProps): ReactElement {
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();
  const router = useRouter();
  const pathname = usePathname();
  const draftId = row.draft?.id || row.id;
  const [reconcileBusy, setReconcileBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const load = useCallback(async (): Promise<DraftState> => {
    const draft = await readDraft(draftId);
    // 能力读取失败只降级为「不限制地区选项」，不能让整份草稿打不开（原生 :564 同源）。
    const draftCapabilities = await readDraftCapabilities().catch(() => null);
    return { draft, capabilities: draftCapabilities };
  }, [draftId]);

  const { data, error, loaded, refreshError, reload } = useAsyncRegion<DraftState>({ load });
  const draft = data?.draft;
  const canSubmit = capabilities?.canSubmit === true || data?.capabilities?.canSubmit === true;
  const actor = currentActor();
  const editable = Boolean(draft && (draft.access?.canEdit ?? draft.ownerId === actor) && draft.stage === '草稿' && !draft.submissionStatus);
  const pending = Boolean(draft?.submissionStatus === 'pending' && (draft.access?.canReconcile ?? canSubmit));

  const openActivity = useCallback(
    (activityId: string) => {
      router.replace(`${pathname}?event=${encodeURIComponent(activityId)}`, { scroll: false });
    },
    [pathname, router],
  );

  const afterWrite = useCallback(
    async (activityId?: string) => {
      await reload();
      onDirectorySync();
      void refreshTodos();
      if (activityId) openActivity(activityId);
    },
    [onDirectorySync, openActivity, refreshTodos, reload],
  );

  const reconcile = useCallback(async () => {
    if (reconcileBusy) return;
    setReconcileBusy(true);
    try {
      await reconcileDraft(draftId);
      await afterWrite();
    } catch (caught) {
      notify({ tone: 'error', title: '提交结果仍待核对', message: caught instanceof Error ? caught.message : undefined });
    } finally {
      setReconcileBusy(false);
    }
  }, [afterWrite, draftId, notify, reconcileBusy]);

  const restore = useCallback(async () => {
    if (restoreBusy || !draft) return;
    const ok = await confirmAction({
      title: '恢复为可编辑草稿？',
      description: '系统将再次核对提交结果。未生成正式活动时，保留填写内容和原提交记录，恢复编辑、删除及重新提交；已生成时打开对应活动。',
      confirmLabel: '确认恢复',
    });
    if (!ok) return;
    setRestoreBusy(true);
    try {
      const result = await restoreDraft(draftId, draft.version);
      await afterWrite(result.restored ? undefined : draft.activityId);
      notify({ tone: 'success', title: result.restored ? '已恢复为可编辑草稿' : '已找到原活动，提交状态已核对' });
    } catch (caught) {
      notify({ tone: 'error', title: '恢复未完成，原记录已保留', message: caught instanceof Error ? caught.message : undefined });
    } finally {
      setRestoreBusy(false);
    }
  }, [afterWrite, draft, draftId, notify, restoreBusy]);

  const onSubmitted = useCallback(async () => {
    setSubmitted(true);
    await afterWrite();
    notify({ tone: 'success', title: '已提交审批' });
  }, [afterWrite, notify]);

  if (error) {
    return <ErrorState error={error} title="活动信息加载失败" onRetry={() => void reload()} />;
  }
  if (!loaded || !draft) {
    return (
      <div className="activity-registration-content">
        <SkeletonRows count={6} />
      </div>
    );
  }

  const extras = (
    <>
      {actionsNode}
      {pending ? (
        <Button variant="secondary" disabled={reconcileBusy || restoreBusy} loading={reconcileBusy} onClick={() => void reconcile()}>
          核对提交结果
        </Button>
      ) : null}
      {pending && draft.access?.canRestore ? (
        <Button variant="secondary" disabled={reconcileBusy || restoreBusy} loading={restoreBusy} onClick={() => void restore()}>
          恢复为可编辑草稿
        </Button>
      ) : null}
    </>
  );

  return (
    <div className="activity-detail stack-4">
      <ActivityDraftForm
        initial={draft}
        notify={notify}
        endpoints={ENDPOINTS}
        creationScopes={data?.capabilities?.creationScopes ?? null}
        editable={editable}
        allowSubmit={canSubmit && !pending}
        actionsNode={extras}
        onSubmitted={onSubmitted}
        onDirtyChange={onDirtyChange}
      />
      {pending ? <Notice tone="warning">该草稿上次提交的结果尚待核对，编辑和删除暂时锁定。请点击“核对提交结果”；核对成功后将打开对应正式活动。</Notice> : null}
      {submitted && draft.activityId ? (
        <Notice tone="success" title="已提交审批">
          <Button variant="secondary" size="sm" onClick={() => openActivity(String(draft.activityId))}>
            打开对应活动
          </Button>
        </Notice>
      ) : null}
      {refreshError ? <ErrorState error={refreshError} title="草稿刷新失败" onRetry={() => void reload()} /> : null}
    </div>
  );
}