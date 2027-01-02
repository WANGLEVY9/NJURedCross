'use client';

/**
 * 详情分派器 —— 原生 activity-workspace-page.js:236-455 的 `renderDetail()`。
 *
 * 判定顺序即优先级（SPEC §2.3）：配置错误 → 关系错误 → 只读 → 登记总表 → 草稿
 * → 审批 → 报名 → 进行中 → 终审 → 历史兜底。三条前置插入（恢复入口、回收站提示、
 * 移入回收站）在分支之前求值，其中回收站提示命中后**不挂编辑器**。
 *
 * 相对原生的两处结构差异：
 *  - 原生把恢复/回收按钮 append 到 `heading`（由切片 A 的 PaneHeading 渲染）。
 *    这里改为详情内容顶部的工具条，避免跨切片改 A 的 DOM。
 *  - 原生「更多操作」是 `<details>`，靠 toggle 事件懒读结束权限。这里用冻结的
 *    ObjectMenu，`onOpenChange` 承担同一个懒读时机；权限说明作为 role=status
 *    的 caption 显示在菜单旁（MenuItem 只承载标签，不承载任意节点）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import { eventResponsibleIds } from '@njuredcross/shared/activity-responsibility';
import { useFlash } from '@/components/console/flash';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { ObjectMenu } from '@/components/ui/object-menu';
import { confirmAction, type MenuItem } from '@/components/ui/overlay';
import { currentActor } from './workspace-actor';
import { ActivityReadOnlyDetail, ActivityConfigurationNotice, ActivityRelationshipNotice } from './information-detail';
import { ApprovalDetail } from './approval-detail';
import { DraftDetail } from './draft-detail';
import { RegistrationDetail } from './registration-detail';
import { RunningDetail } from './running-detail';
import { FinalHoursDetail } from './final-hours-detail';
import { ActivityLegacyDetail } from './legacy-detail';
import { ActivityRegistryDetail } from './registry-detail';
import { useAdminInformationDrawer } from './admin-information-drawer';
import { useLiveInformationDrawer } from './live-information-drawer';
import { useActivityChangeDrawer } from './change-request-drawer';
import { useContactDrawer } from './contact-drawer';
import { CancelActivityDialog, DeleteDraftDialog, ReopenReviewDialog, RestoreActivityDialog } from './removal-dialog';
import { useUncertainAction } from './uncertain-action';
import { approvalAccessOf } from './roster-api';
import {
  applyRemoval,
  copyDraft,
  copyDraftFromEvent,
  readRemovalState,
  readRestorationState,
  type DraftPayload,
  type RemovalState,
  type RestorationState,
} from './draft-api';
import { activityConfig, useActivityWorkspace } from './use-activity-workspace';
import type { ActivityDetailProps, ActivityRow, CatalogEvent } from './workspace-model';

const REGISTRY_TYPES = ['province-service', 'component-donation'];

type Branch =
  | 'configuration-error'
  | 'relationship-error'
  | 'read-only'
  | 'recycling'
  | 'registry'
  | 'draft'
  | 'approval'
  | 'registration'
  | 'running'
  | 'final-hours'
  | 'legacy';

/** §2.3 的八个互斥分支 + 三条前置插入，判定顺序逐字保留。 */
export function activityBranch(row: ActivityRow, recycling: boolean): Branch {
  const event = row.event;
  if (event?.configurationError) return 'configuration-error';
  if (event?.relationshipError) return 'relationship-error';
  if (event?.readOnly) return 'read-only';
  if (recycling) return 'recycling';
  const config = activityConfig(event);
  if (REGISTRY_TYPES.includes(config.special?.type ?? '')) return 'registry';
  if (row.draft) return 'draft';
  const scheduled = scheduledSession(event ?? {});
  if (['待审批', '草稿'].includes(row.stage) && config.workspaceSubmission) return 'approval';
  if (row.stage === '报名中' && config.approval?.mode === 'workspace-regional' && !scheduled) return 'registration';
  if (row.stage === '进行中' && config.workspaceSubmission && !scheduled) return 'running';
  if (['时长审核', '已结束'].includes(row.stage) && config.workspaceSubmission && !scheduled) return 'final-hours';
  return 'legacy';
}

export function ActivityDetail(props: ActivityDetailProps): ReactElement {
  const { row, sequence, onDirectorySync } = props;
  const { recycling, history, superAdmin, drafts, events, select, setFilter, refreshDirectory, reload, openCreated, canLeave, setLeaveGuard } =
    useActivityWorkspace();
  const { notify } = useFlash();

  const branch = activityBranch(row, recycling);
  const config = activityConfig(row.event);
  const generated = config.source?.kind === 'generated_blood';
  const actor = currentActor();
  /** 目录行的 DraftRecord 不带 version/ownerId/access；乐观并发要读 drafts 里的完整记录。 */
  const [currentDraft, setCurrentDraft] = useState<DraftPayload>();
  const [draftPending, setDraftPending] = useState(false);
  const savingRef = useRef(false);
  const trackPending = useCallback((pending: boolean, busy: boolean) => {
    setDraftPending(pending);
    savingRef.current = busy;
  }, []);
  const draftRecord = currentDraft ?? (row.draft ? drafts.find((draft) => draft.id === row.id) : undefined);

  const [restoration, setRestoration] = useState<RestorationState | null>(null);
  const [recycleState, setRecycleState] = useState<RemovalState | null>(null);
  const [removal, setRemoval] = useState<RemovalState | null>(null);
  const [removalStatus, setRemovalStatus] = useState('');
  const [removalLoading, setRemovalLoading] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  const removalLoadingRef = useRef(false);
  const dirtyRef = useRef(false);
  const copy = useUncertainAction<{ requestId: string; expectedVersion: number | string }>({
    confirmLabel: '复制为新活动',
    uncertainTitle: '复制结果待核对',
    uncertainMessage: '再次操作将核对原复制请求。',
    successTitle: '已复制为新草稿',
  });

  const changeDrawer = useActivityChangeDrawer();
  const adminDrawer = useAdminInformationDrawer({ openChangeRequest: changeDrawer.open });
  const liveDrawer = useLiveInformationDrawer();
  const contactDrawer = useContactDrawer();

  /* --- 离开守卫：草稿未保存编辑（原生 leave()） --------------------------- */
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  /* 只有 draft 分支上抛 dirty（:392 的 onDirtyChange）。守卫槽是单槽 last-write-wins，
     且父级 passive effect 晚于子级执行，所以非 draft 分支必须让位给子组件自己的守卫，
     否则 registry / legacy 的守卫会被这份恒 inert 的守卫覆盖。 */
  useEffect(() => {
    if (branch !== 'draft') return;
    setLeaveGuard({
      hasUnsaved: () => dirtyRef.current,
      canLeave: async () => {
        if (savingRef.current) {
          notify({ tone: 'warning', title: '正在处理草稿，请稍后再切换' });
          return false;
        }
        return !dirtyRef.current || confirmAction({ title: '放弃未保存的修改？', confirmLabel: '放弃修改' });
      },
    });
    return () => setLeaveGuard(null);
  }, [branch, notify, setLeaveGuard]);

  /* --- 前置插入 1：恢复入口（原生 :251-277） ------------------------------ */
  const restorationEligible =
    !row.event?.readOnly &&
    ((recycling && config.workspaceRemoval?.action === 'recycle') || (history && config.workspaceRemoval?.action === 'end'));

  useEffect(() => {
    if (!restorationEligible) return;
    let live = true;
    readRestorationState(row.id)
      .then((result) => {
        if (live && result.canRestore) setRestoration(result);
      })
      .catch(() => {
        // 原生同款：权限不可用时永不暴露恢复控件。
      });
    return () => {
      live = false;
    };
  }, [restorationEligible, row.id, sequence]);

  /* --- 前置插入 3：移入回收站（原生 :282-303） ---------------------------- */
  const recycleEligible = Boolean(row.event) && row.stage === '已结束' && !row.event?.readOnly;

  useEffect(() => {
    if (!recycleEligible) return;
    let live = true;
    readRemovalState(row.id)
      .then((result) => {
        if (live && result.canRecycle) setRecycleState(result);
      })
      .catch(() => {
        // 同上：权限不可用时不暴露控件。
      });
    return () => {
      live = false;
    };
  }, [recycleEligible, row.id, sequence]);

  /* --- 更多操作：取消活动的结束权限懒读（原生 :529-533） ------------------- */
  const cancelEligible = Boolean(row.event) && row.stage !== '已结束' && !generated;

  const loadRemoval = useCallback(async () => {
    if (removalLoadingRef.current) return;
    removalLoadingRef.current = true;
    setRemovalLoading(true);
    setRemovalStatus('正在核验结束权限…');
    try {
      const result = await readRemovalState(row.id);
      setRemoval(result);
      setRemovalStatus(result.canRemove ? '' : result.reason || '');
    } catch (error) {
      setRemoval(null);
      setRemovalStatus(error instanceof Error ? error.message : '操作权限加载失败，请关闭菜单后重试');
    } finally {
      removalLoadingRef.current = false;
      setRemovalLoading(false);
    }
  }, [row.id]);

  const onMenuOpenChange = useCallback(
    (open: boolean) => {
      if (open && cancelEligible) void loadRemoval();
    },
    [cancelEligible, loadRemoval],
  );

  /* --- 复制为新活动（原生 :460-467） ------------------------------------- */
  const expectedVersion = useMemo(() => {
    if (row.draft) return draftRecord?.version ?? 0;
    const source = events.find((event) => event._id === row.id) ?? row.event;
    return String(source?.['申请版本'] ?? '');
  }, [row.draft, row.id, row.event, draftRecord, events]);

  const runCopy = useCallback(async () => {
    if (copy.busy || draftPending || !(await canLeave())) return;
    let created = '';
    const succeeded = await copy.run(
      () => ({ requestId: crypto.randomUUID(), expectedVersion }),
      async (payload) => {
        const result = await (row.draft ? copyDraft(row.id, payload) : copyDraftFromEvent(row.id, payload));
        created = result.id;
      },
    );
    if (!succeeded) return;
    await openCreated('draft', created);
  }, [copy, draftPending, canLeave, expectedVersion, row.draft, row.id, openCreated]);

  /* --- 活动信息修改入口（对齐原生 activity-workspace-page.js:378-427） -------
     报名中/进行中且具备 workspaceSubmission 权限时优先开完整实时信息修改抽屉
     (activityLiveInformation)；超管或已结束活动走管理员信息/变更申请抽屉。 */
  const hasWorkspaceSubmission = Boolean(config.workspaceSubmission);
  const canAdminEdit = superAdmin || (row.stage === '已结束' && approvalAccessOf(row.event).canManageRegistration === true);
  const onAdminEdit = useCallback(
    (event: CatalogEvent, onSaved: () => void) => {
      if (canAdminEdit) adminDrawer.open(event, onSaved);
    },
    [canAdminEdit, adminDrawer],
  );
  const onRegistrationEdit = useCallback(
    (event: CatalogEvent, onSaved: () => void) => {
      const access = approvalAccessOf(event);
      const canLiveEdit = hasWorkspaceSubmission && (access.canEditInformation ?? access.canPublish) === true;
      if (canLiveEdit) {
        liveDrawer.open(event, onSaved);
        return;
      }
      if (canAdminEdit) adminDrawer.open(event, onSaved);
    },
    [adminDrawer, canAdminEdit, hasWorkspaceSubmission, liveDrawer],
  );
  const onRunningEdit = useCallback(
    (event: CatalogEvent, onSaved: () => void) => {
      const canLiveEdit = hasWorkspaceSubmission && approvalAccessOf(event).canEditInformation === true;
      if (canLiveEdit) {
        liveDrawer.open(event, onSaved);
        return;
      }
      if (canAdminEdit) adminDrawer.open(event, onSaved);
    },
    [adminDrawer, canAdminEdit, hasWorkspaceSubmission, liveDrawer],
  );

  const reopenEligible =
    Boolean(row.event) &&
    row.stage === '时长审核' &&
    Boolean(config.workspaceSubmission) &&
    (superAdmin || [row.event, ...(row.sessions ?? [])].some((event) => event && eventResponsibleIds(event).includes(actor)));

  const draftEditable = Boolean(
    row.draft &&
      (draftRecord?.access?.canEdit ?? draftRecord?.ownerId === actor) &&
      draftRecord?.stage === '草稿' &&
      !draftPending &&
      !draftRecord.submissionStatus,
  );

  const menuItems: MenuItem[] = [];
  if (!generated) menuItems.push({ label: '复制为新活动', disabled: copy.busy || draftPending, onSelect: () => void runCopy() });
  if (reopenEligible) menuItems.push({ label: '重新打开初审', onSelect: () => setReopenOpen(true) });
  if (row.draft) {
    menuItems.push({ label: '删除活动', variant: 'danger', disabled: !draftEditable, onSelect: () => setDeleteOpen(true) });
  }
  if (cancelEligible) {
    menuItems.push({
      label: '取消活动',
      variant: 'danger',
      disabled: removalLoading || !removal?.canRemove,
      onSelect: () => setCancelOpen(true),
    });
  }
  if (row.event && ['草稿', '待审批', '报名中'].includes(row.stage)) {
    menuItems.push({ label: '通知信息编辑', onSelect: () => contactDrawer.open(row.event as CatalogEvent, onDirectorySync) });
  }

  const actionsNode: ReactNode = (
    <div className="activity-v2-more row-2">
      <ObjectMenu
        items={menuItems}
        label="更多操作"
        onOpenChange={onMenuOpenChange}
        trigger={
          <Button variant="secondary" size="sm">
            更多操作
          </Button>
        }
      />
      {removalStatus ? (
        <p className="t-caption t-muted" role="status">
          {removalStatus}
        </p>
      ) : null}
      {draftRecord?.submissionStatus === 'pending' ? (
        <p className="t-caption t-muted">提交结果待核对，请先核对提交结果。未生成正式活动时，可由负责人或超管恢复为可编辑草稿。</p>
      ) : null}
    </div>
  );

  const toolbar =
    restoration || recycleState ? (
      <div className="activity-draft-toolbar">
        {restoration ? (
          <Button variant="secondary" size="sm" onClick={() => setRestoreOpen(true)}>
            恢复活动
          </Button>
        ) : null}
        {recycleState ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              if (!(await canLeave())) return;
              const confirmed = await confirmAction({
                title: '将活动移入回收站？',
                description: '活动会从历史列表移除。报名、签到和时长记录会保留，可在回收站恢复。',
                confirmLabel: '移入回收站',
              });
              if (!confirmed) return;
              try {
                await applyRemoval(row.id, {
                  token: recycleState.token,
                  mode: 'recycle',
                  requestId: crypto.randomUUID(),
                  reason: '',
                });
                notify({ tone: 'success', title: '活动已移入回收站' });
                await refreshDirectory();
              } catch (error) {
                notify({ tone: 'error', title: error instanceof Error ? error.message : '活动未移入回收站，请刷新后重试' });
              }
            }}
          >
            移入回收站
          </Button>
        ) : null}
      </div>
    ) : null;

  const dialogs = (
    <>
      {restoration ? (
        <RestoreActivityDialog
          open={restoreOpen}
          onOpenChange={setRestoreOpen}
          id={row.id}
          token={restoration.token}
          recycling={recycling}
          onDone={async () => {
            await refreshDirectory();
          }}
        />
      ) : null}
      {row.draft ? (
        <DeleteDraftDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          id={row.id}
          name={draftRecord?.content.name ?? row.name}
          expectedVersion={draftRecord?.version ?? 0}
          onDone={reload}
        />
      ) : null}
      <CancelActivityDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        row={row}
        state={removal}
        onDone={async () => {
          select('');
          await refreshDirectory();
        }}
      />
      <ReopenReviewDialog
        open={reopenOpen}
        onOpenChange={setReopenOpen}
        id={row.id}
        onDone={async () => {
          setFilter({ stage: '进行中' });
          await refreshDirectory();
        }}
      />
    </>
  );

  /* --- 分支渲染 ---------------------------------------------------------- */
  let body: ReactNode;
  switch (branch) {
    case 'configuration-error':
      body = <ActivityConfigurationNotice />;
      break;
    case 'relationship-error':
      body = <ActivityRelationshipNotice codes={(row.event as { relationshipIssueCodes?: unknown } | undefined)?.relationshipIssueCodes} />;
      break;
    case 'read-only':
      body = <ActivityReadOnlyDetail row={row} />;
      break;
    case 'recycling':
      body = <Notice tone="info">活动已移入回收站，报名、签到和时长记录仍保留。</Notice>;
      break;
    case 'registry':
      body = <ActivityRegistryDetail {...props} actionsNode={actionsNode} />;
      break;
    case 'draft':
      body = (
        <DraftDetail
          key={sequence}
          {...props}
          actionsNode={actionsNode}
          onDirtyChange={setDirty}
          onPendingChange={trackPending}
          onRecordChange={setCurrentDraft}
        />
      );
      break;
    case 'approval':
      body = <ApprovalDetail {...props} actionsNode={actionsNode} onAdminEdit={canAdminEdit ? onAdminEdit : undefined} />;
      break;
    case 'registration':
      body = (
        <RegistrationDetail
          {...props}
          actionsNode={actionsNode}
          canAdminEdit={canAdminEdit}
          onEditInformation={hasWorkspaceSubmission || canAdminEdit ? onRegistrationEdit : undefined}
        />
      );
      break;
    case 'running':
      body = (
        <RunningDetail
          {...props}
          actionsNode={actionsNode}
          canAdminEdit={canAdminEdit}
          onEditInformation={hasWorkspaceSubmission || canAdminEdit ? onRunningEdit : undefined}
        />
      );
      break;
    case 'final-hours':
      body = (
        <FinalHoursDetail
          {...props}
          actionsNode={actionsNode}
          onEditInformation={canAdminEdit ? onAdminEdit : undefined}
        />
      );
      break;
    default:
      body = <ActivityLegacyDetail {...props} actionsNode={actionsNode} />;
  }

  return (
    <div className="activity-detail">
      {toolbar}
      {body}
      {dialogs}
    </div>
  );
}