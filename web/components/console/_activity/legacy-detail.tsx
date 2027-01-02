'use client';

/**
 * 分支 7：历史活动工作区（切片 D1-core 独占）—— 原生 console/pages/legacy-activity-workspace.js
 * （488 行）逐字 parity 移植。触发条件：既非 workspace-regional 报名、也非登记总表/草稿的
 * 历史活动（ordinary / blood / generated_blood / scheduledSession 等）。
 *
 * 主路径：readActivityDetail 取数 → 工具条（13 步控件 + parallel 重排）→ 名单四形分派
 * （献血看板 / compact 名单 / 普通名单 / LegacyRosterManagement）→ 服务/时长面板
 * （bloodBoard 注入 + HoursSubmissionPanel）→ 守卫聚合（publication + service + busy）。
 *
 * 保留的原生怪癖（不做「改进」）：
 *  - rosterView 缺省 list，看板是显式切换/深链才进入（原生 :37-39 产品反馈注释）。
 *  - 目录懒加载：只有 list/非 parallel 才等目录；看板立即渲染，目录刷新永不重绘看板。
 *  - onBatch 对 scheduledSession 强制 reopen=true（原生 :189）。
 *  - processBoard：confirm 每 4 条一批 + 严格响应校验（长度/逐条 id/boolean ok）+
 *    uncertain 立即中止；finally 先刷新再落 busy。
 *  - repeatNotifications：每场次每 10 人预览，核验不过开只读抽屉；整轮一个 requestId。
 *  - changeSourceRegistration 失败分支**先**刷新再报错（原生 :333）。
 *  - recurringDuty 把「活动信息修改」从更多菜单里拎到任务条（原生 :405-409）。
 *  - 待核验口径 = 有照片 && 无签到行ID（无「无时长记录」子句，原生 :425-427 注释）。
 *  - servicePanel key=`${id}:${kind}:${parallel?view:'list'}`：视图/任务切换即重挂载，
 *    等价原生 render() 每次 dispose 子工作区。
 *
 * 主代理裁决落点：D-1 mutate  honoring 第四参 acknowledge；D-2 写后 reload{fresh}+
 * onDirectorySync；D-3 审批复用 approvalAccessOf/mutateApproval；D-4 hoursView URL 参数
 * （replaceState 口径，缺省不写）；D-5 parallel 时建 workspace 菜单而非 actionsNode；
 * D-8 onNavigate 收任务字符串。详见 /tmp/handoff-d1.md。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactElement, type ReactNode } from 'react';
import { Camera, Check, Download, Eye, Pencil, Users } from 'lucide-react';
import { activityStage, canEditMeta, stageLabel } from '@njuredcross/shared/activity-stage';
import { activityProjects, type ProjectEvent } from '@njuredcross/shared/activity-projects';
import { isActivityChangeSupported } from '@njuredcross/shared/activity-change';
import { buildPositionMap, labelPosition, type PositionRow } from '@njuredcross/shared/position-labels';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { ObjectMenu } from '@/components/ui/object-menu';
import { Panel } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import {
  Drawer,
  Modal,
  Sheet,
  confirmAction,
  openModal,
  useDrawerDraft,
  type MenuItem,
  type OverlayController,
} from '@/components/ui/overlay';
import { request } from '@/lib/api';
import { cn } from '@/lib/cn';
import { DefinitionList } from './activity-bits';
import { useAdminInformationDrawer } from './admin-information-drawer';
import { BloodRegistrationBoard, type BloodSelectionMode } from './blood-registration-board';
import { BloodWeekPicker } from './blood-week-picker';
import { useActivityChangeDrawer } from './change-request-drawer';
import { useContactDrawer } from './contact-drawer';
import { mutateApproval } from './draft-api';
import { HoursSubmissionPanel } from './hours-submission-panel';
import {
  confirmRegistration,
  patchSessionInformation,
  postRegistrationReason,
  readActivityDirectory,
  readScheduleTotal,
  resumeBloodSession,
  setSourceRegistration,
  stopBloodSession,
  type ActivityDirectoryPayload,
  type SessionInformationValues,
} from './legacy-api';
import { LegacyRosterManagement } from './legacy-roster-management';
import {
  LegacyRosterPanel,
  createLegacyRosterState,
  type LegacyRosterContext,
  type LegacyRosterState,
} from './legacy-roster';
import { usePositionsDrawer } from './positions-drawer';
import { PublicationPanel } from './publication-panel';
import { RegistrationDownloadButton } from './registration-download';
import { useStopPointDrawer, type StopPointTarget } from './stop-point-drawer';
import {
  NOTIFY_BATCH_LIMIT,
  WORKFLOW_ROOT,
  approvalAccessOf,
  batchRegistrations as batchRegistrationsRequest,
  closeRegistration,
  previewNotifyResults,
  readActivityDetail,
  sendNotifyResults,
  textOf,
  type ActivityDetailPayload,
  type NotifyPreviewItem,
  type RegistrationRow,
} from './roster-api';
import { useScheduleSourceDrawer } from './schedule-source-drawer';
import { useScheduleTotalDrawer } from './schedule-total-drawer';
import { ActivityServiceRecords } from './service-records';
import type { ServiceHandle } from './service-contract';
import { canReviewHours } from './service-state';
import { SpecialTaskBar, SpecialTodo, SpecialWorkspaceHeader } from './special-workspace';
import { activityConfig, patchWorkspaceQuery, useActivityWorkspace, useWorkspaceSearchParams } from './use-activity-workspace';
import { currentActor, currentSuperAdmin } from './workspace-actor';
import type { LegacyDetailProps, PublicationHandle, PublicationMutate } from './workspace-legacy-model';
import type { CatalogEvent } from './workspace-model';

const PARALLEL_TASKS = ['sessions', 'registration', 'checkins', 'hours'];
const TASK_LABELS: [string, string][] = [
  ['registration', '报名处理'],
  ['checkins', '签到与初审'],
  ['hours', '终审与导出'],
];

/** 原生 projectRows（:29）：找到包含当前场次的排班项目，取其全部场次。 */
function projectRows(events: CatalogEvent[], event: CatalogEvent): CatalogEvent[] {
  const projects = activityProjects(events as unknown as ProjectEvent[]);
  const project = projects.find((item) =>
    item.sessions?.some((row) => row._id === event._id || row['活动ID'] === event['活动ID']),
  );
  return (project?.sessions || [event]) as unknown as CatalogEvent[];
}

/** 原生 formatApprovalTime（:106-110）：无效日期原样回显，上海时区格式化。 */
function formatApprovalTime(value: unknown): string {
  if (!value) return '—';
  const date = new Date(value as string | number);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai' }).format(date);
}

/**
 * 原生 selectExportWeeks（pages/schedule-export-weeks.js）：读 schedule-total 的 weeks，
 * 勾选后下载。冻结 ScheduleTotalPayload 未声明 weeks，但服务端
 * （lib/events/special-schedule-api.js:19）确实返回，这里按边界 cast 读取。
 */
async function selectExportWeeks(event: CatalogEvent): Promise<string[] | null> {
  const data = await readScheduleTotal(event._id);
  const weeks = (data as { weeks?: string[] }).weeks || [];
  if (!weeks.length) throw new Error('暂无可导出的排班周次');
  const current = (activityConfig(event).special as { week?: string } | undefined)?.week;
  const initial = current && weeks.includes(current) ? [current] : [weeks[weeks.length - 1]];
  return new Promise<string[] | null>((resolve) => {
    const controller = openModal({
      title: '选择导出周次',
      body: (
        <ExportWeeksBody
          weeks={weeks}
          initial={initial}
          onPick={(picked) => {
            resolve(picked);
            void controller.close();
          }}
          onCancel={() => void controller.close()}
        />
      ),
      onClose: () => resolve(null),
    });
  });
}

function ExportWeeksBody({
  weeks,
  initial,
  onPick,
  onCancel,
}: {
  weeks: string[];
  initial: string[];
  onPick: (picked: string[]) => void;
  onCancel: () => void;
}): ReactElement {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(initial));
  const toggle = (week: string, checked: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(week);
      else next.delete(week);
      return next;
    });
  };
  return (
    <div className="stack-3">
      {weeks.map((week) => (
        <Checkbox
          key={week}
          label={`${week} 起的一周`}
          checked={selected.has(week)}
          onCheckedChange={(checked) => toggle(week, checked === true)}
        />
      ))}
      <div className="row-2">
        <Button variant="ghost" onClick={onCancel}>
          取消
        </Button>
        <span className="flex-1" />
        <Button variant="primary" disabled={!selected.size} onClick={() => onPick([...selected].sort())}>
          下载所选周次
        </Button>
      </div>
    </div>
  );
}

interface ToolbarControl {
  key: string;
  label: string;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  onClick: (control: HTMLElement | null, saving: boolean, unsaved: boolean) => void;
}

/** 通用「处理说明」抽屉的目标形状：停点 / 审批退回 / reasonAction / 批量请假共用。 */
interface ReasonTarget {
  title: string;
  description?: string;
  confirmLabel: string;
  fieldLabel: string;
  rows?: number;
  vacancy: boolean;
  errorTitle: string;
  run: (reason: string, reopen: boolean) => Promise<unknown>;
  success: () => void | Promise<void>;
}

interface EditInformationValues {
  name: string;
  date: string;
  slot: string;
  location: string;
  capacity: string;
  serviceHours: string;
  trainingHours: string;
  travelHours: string;
  work: string;
}

export function ActivityLegacyDetail(props: LegacyDetailProps): ReactElement | null {
  const { row, sequence, onDirectorySync, actionsNode, weekOptions = [], onWeekChange } = props;
  const baseEvent = useMemo<CatalogEvent>(() => row.event ?? ({ _id: row.id } as CatalogEvent), [row.event, row.id]);
  const { notify } = useFlash();
  const { setLeaveGuard } = useActivityWorkspace();
  const searchParams = useWorkspaceSearchParams();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;

  /* ---------------- 取数（registration-detail.tsx:142 同款） ---------------- */
  const load = useCallback(({ fresh }: { fresh: boolean }) => readActivityDetail(row.id, { fresh }), [row.id]);
  const { data, error, loading, loaded, refreshError, reload } = useAsyncRegion<ActivityDetailPayload>({ load });
  const loadKey = `${row.id}:${sequence}`;
  const lastLoadKey = useRef(loadKey);
  useEffect(() => {
    if (lastLoadKey.current === loadKey) return;
    lastLoadKey.current = loadKey;
    void reload();
  }, [loadKey, reload]);

  /* ---------------- 壳层状态 ---------------- */
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  const serviceRef = useRef<ServiceHandle | null>(null);
  const publicationRef = useRef<PublicationHandle | null>(null);

  // 原生 rosterStates Map 按 current()._id 键控；壳层本身按 row.id 重挂载，
  // 一份 state 即等价。选择集在列表/看板间共享（原生同一个 state 对象）。
  const [rosterState, setRosterState] = useState<LegacyRosterState>(createLegacyRosterState);
  const [boardMode, setBoardMode] = useState<BloodSelectionMode>('approval');
  const [batchEditing, setBatchEditing] = useState(false);
  const [boardScrollLeft, setBoardScrollLeft] = useState(0);

  const [directory, setDirectory] = useState<ActivityDirectoryPayload | null>(null);
  const directoryRef = useRef<ActivityDirectoryPayload | null>(null);
  const directoryPendingRef = useRef<Promise<ActivityDirectoryPayload> | null>(null);
  const [directoryError, setDirectoryError] = useState(false);
  const [directoryReady, setDirectoryReady] = useState(false);

  const [scheduleDate, setScheduleDate] = useState(() => searchParams.get('scheduleDate') || '');
  const [scheduleSearch, setScheduleSearch] = useState(() => searchParams.get('scheduleSearch') || '');

  /* ---------------- 派生选择器（原生 :49-63） ---------------- */
  const events = useMemo(() => data?.events ?? [], [data]);
  const registrations = useMemo(() => data?.registrations ?? [], [data]);
  const ledger = useMemo(() => data?.ledger ?? [], [data]);
  const current = useMemo(
    () => events.find((item) => item._id === baseEvent._id || item['活动ID'] === baseEvent['活动ID']) || baseEvent,
    [events, baseEvent],
  );
  const sessions = useMemo(() => (data ? projectRows(events, current) : [baseEvent]), [data, events, current, baseEvent]);
  const stage = activityStage(current, { ledger });
  const config = useMemo(() => activityConfig(current), [current]);
  const parallel = config.source?.kind === 'generated_blood' || scheduledSession(current);
  const actor = currentActor();
  const superAdmin = currentSuperAdmin();
  const approvalAccess = approvalAccessOf(current);
  const coOwners = Array.isArray(config.coOwners) ? (config.coOwners as unknown[]) : [];
  const canManage =
    (current as { managementAccess?: { manage?: boolean } }).managementAccess?.manage === true ||
    superAdmin ||
    String(current['负责人账号ID'] || '') === String(actor) ||
    coOwners.map(String).includes(String(actor)) ||
    approvalAccess.canReview === true;

  /* ---------------- URL 状态（D-4：replaceState 口径，缺省不写） ---------------- */
  const bloodView: 'board' | 'list' = searchParams.get('rosterView') === 'board' ? 'board' : 'list';
  const hoursDefault: 'board' | 'list' = scheduledSession(baseEvent) ? 'board' : 'list';
  const hoursParam = searchParams.get('hoursView');
  const hoursView: 'board' | 'list' = hoursParam === 'board' || hoursParam === 'list' ? hoursParam : hoursDefault;
  const baseConfig = activityConfig(baseEvent);
  const defaultTask = baseConfig.bloodWeekArchive ? 'hours' : 'registration';
  const requestedTask = searchParams.get('scheduleTask') || '';
  const parallelTask = baseConfig.bloodWeekArchive
    ? 'hours'
    : PARALLEL_TASKS.includes(requestedTask)
      ? requestedTask
      : 'registration';
  const writeBloodView = (next: 'board' | 'list') => {
    patchWorkspaceQuery({ rosterView: next === 'board' ? 'board' : null });
  };
  const writeHoursView = (next: 'board' | 'list') => {
    patchWorkspaceQuery({ hoursView: next === hoursDefault ? null : next });
  };

  /* ---------------- D-2：写后先 reload 自身 detail，再 onDirectorySync ---------------- */
  const reloadAndSync = useCallback(async () => {
    await reload();
    onDirectorySync();
  }, [reload, onDirectorySync]);

  /**
   * 冻结 PublicationMutate（D-1）：原生分支 7 丢掉第四参 acknowledge 是 bug，
   * 这里按 activity-center.js:263 的正典顺序 request → acknowledge → 刷新。
   * path 由 D2 面板按原生调用点传入，本壳层不发明新端点。
   */
  const mutate: PublicationMutate = async (path, payload = {}, method = 'POST', acknowledge) => {
    const response = await request(WORKFLOW_ROOT + path, { method, body: payload });
    acknowledge?.();
    await reloadAndSync();
    return response;
  };

  /* ---------------- 目录：memo + single-flight（原生 :295-300） ---------------- */
  const loadDirectory = useCallback((eventId: string): Promise<ActivityDirectoryPayload> => {
    if (directoryRef.current) return Promise.resolve(directoryRef.current);
    if (directoryPendingRef.current) return directoryPendingRef.current;
    const pending = readActivityDirectory(eventId)
      .then((payload) => {
        directoryRef.current = payload;
        setDirectory(payload);
        setDirectoryError(Boolean(payload.profileWarning));
        return payload;
      })
      .finally(() => {
        directoryPendingRef.current = null;
      });
    directoryPendingRef.current = pending;
    return pending;
  }, []);

  // 原生 :203-204：parallel+board 立即渲染、不取目录；其余先取目录再建面板。
  // 目录刷新永不重绘看板（看板不消费 directory）。
  useEffect(() => {
    if (!data) return;
    if (parallel && bloodView === 'board') return;
    if (directoryReady) return;
    let cancelled = false;
    const run = async () => {
      try {
        await loadDirectory(current._id);
      } catch {
        if (!cancelled) setDirectoryError(true);
      }
      if (!cancelled) setDirectoryReady(true);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [data, parallel, bloodView, directoryReady, current._id, loadDirectory]);

  /* ---------------- 守卫聚合（原生 :482-487 + activity-workspace-page.js:121-124） ----------------
   * deps 含 data：B（detail.tsx:127）在挂载时无条件注册自己的守卫，子组件 effect 先跑、
   * 会被 B 覆盖；data 异步到达后本 effect 重跑，重新夺回注册。分支 7 不挂 DraftDetail，
   * B 的 dirty 恒 false，覆盖语义安全。详见 handoff。 */
  useEffect(() => {
    if (!data) return;
    setLeaveGuard({
      hasUnsaved: () => publicationRef.current?.hasUnsaved() || serviceRef.current?.hasUnsaved() || false,
      canLeave: async () => {
        if (busyRef.current || publicationRef.current?.isSaving() || serviceRef.current?.isSaving()) {
          notify({ tone: 'warning', title: '正在保存，请等待结果' });
          return false;
        }
        const unsaved = publicationRef.current?.hasUnsaved() || serviceRef.current?.hasUnsaved() || false;
        return (
          !unsaved ||
          confirmAction({ title: '放弃未保存的修改？', description: '已保存的草稿会保留。', confirmLabel: '放弃修改' })
        );
      },
    });
    return () => setLeaveGuard(null);
  }, [data, setLeaveGuard, notify]);

  /* ---------------- 抽屉状态 ---------------- */
  const [infoOpen, setInfoOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editValues, setEditValues] = useState<EditInformationValues | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const editFormRef = useRef<HTMLFormElement | null>(null);
  const [editController, setEditController] = useState<OverlayController | null>(null);
  const editGuard = useDrawerDraft(editController, { isBusy: () => editSaving });

  const [reasonTarget, setReasonTarget] = useState<ReasonTarget | null>(null);
  const [reasonValue, setReasonValue] = useState('');
  const [vacancyValue, setVacancyValue] = useState('open');
  const [reasonSaving, setReasonSaving] = useState(false);
  const [reasonController, setReasonController] = useState<OverlayController | null>(null);
  const reasonGuard = useDrawerDraft(reasonController, { isBusy: () => reasonSaving });

  const [renotifyItems, setRenotifyItems] = useState<NotifyPreviewItem[] | null>(null);

  const scheduleTotal = useScheduleTotalDrawer();
  const scheduleSource = useScheduleSourceDrawer();
  const positions = usePositionsDrawer();
  const adminInformation = useAdminInformationDrawer();
  const activityChange = useActivityChangeDrawer();
  const contact = useContactDrawer();
  const stopPoint = useStopPointDrawer();

  const openReasonDrawer = (target: ReasonTarget) => {
    setReasonValue('');
    setVacancyValue('open');
    setReasonTarget(target);
  };

  /* ---------------- 名单语义（原生 :211-218 逐字） ---------------- */
  const legacyRosterContext = (registration: RegistrationRow): LegacyRosterContext => {
    const session = sessions.find((item) => item['活动ID'] === registration['活动ID']);
    const sessionConfig = session ? activityConfig(session) : null;
    const ordinary = sessionConfig?.ordinary as { campus?: string } | undefined;
    const blood = sessionConfig?.blood as { campus?: string } | undefined;
    return {
      date: registration['报名日期'] || textOf(session?.['报名日期']) || '',
      position: registration['岗位'] || textOf(session?.['岗位']) || '',
      session: registration['活动ID'] || '',
      slot: registration['报名时段'] || textOf(session?.['报名时段']) || '',
      location: registration['地点'] || textOf(session?.['地点']) || '',
      campus: session ? ordinary?.campus || blood?.campus || textOf(session['校区']) || '' : '',
    };
  };

  const matchesLegacyRoster = (registration: RegistrationRow, state: LegacyRosterState): boolean => {
    const context = legacyRosterContext(registration);
    const query = state.search.trim().toLowerCase();
    return (
      (!query || `${registration['姓名'] || ''} ${registration['学号'] || ''}`.toLowerCase().includes(query)) &&
      (!state.date || state.date === context.date) &&
      (!state.position || state.position === context.position) &&
      (!state.session || state.session === context.session) &&
      (!state.campus || state.campus === context.campus) &&
      (!state.leave || state.leave === (registration['请假状态'] || 'none')) &&
      (!state.status ||
        (state.status === 'leave' ? registration['请假状态'] === '待审批' : state.status === registration['报名状态']))
    );
  };

  /* ---------------- 写操作 ---------------- */
  const reportFailure = useCallback((title: string, caught: unknown) => {
    notify({ tone: 'error', title, message: (caught as Error)?.message });
  }, [notify]);

  // 原生 batchRegistrations（:219-228）
  const batchConfirm = async () => {
    const selected = registrations.filter(
      (registration) =>
        rosterState.selected.has(registration._id) &&
        matchesLegacyRoster(registration, rosterState) &&
        registration['报名状态'] === '待筛选' &&
        registration['请假状态'] !== '待审批',
    );
    if (!selected.length) {
      notify({ tone: 'warning', title: '请先选择待确认的报名记录' });
      return;
    }
    setBusy(true);
    try {
      const response = await batchRegistrationsRequest({ ids: selected.map((registration) => registration._id), action: 'confirm' });
      const failed = (response.results || []).filter((item) => !item.ok);
      notify({
        tone: failed.length ? 'warning' : 'success',
        title: failed.length ? `${failed.length} 条报名未完成` : '报名结果已保存',
        message: failed.map((item) => item.message).join('；'),
      });
    } catch {
      notify({ tone: 'warning', title: '批量结果待核对', message: '请刷新名单确认，无需重复提交已成功记录。' });
    } finally {
      setBusy(false);
      await reloadAndSync();
    }
  };

  // 原生 batchLeave（:229-240）：选择集与名单共享同一个 rosterState。
  const batchLeave = (approved: boolean) => {
    const selected = registrations.filter(
      (registration) =>
        rosterState.selected.has(registration._id) &&
        matchesLegacyRoster(registration, rosterState) &&
        registration['请假状态'] === '待审批' &&
        ['待筛选', '已确认'].includes(registration['报名状态'] ?? ''),
    );
    if (!selected.length) {
      notify({ tone: 'warning', title: '请先选择待处理的请假申请' });
      return;
    }
    openReasonDrawer({
      title: `批量${approved ? '批准' : '驳回'}请假`,
      confirmLabel: `确认${approved ? '批准' : '驳回'}`,
      fieldLabel: '处理说明',
      vacancy: false,
      errorTitle: '请假处理结果待核对，请刷新名单',
      run: (reason) =>
        batchRegistrationsRequest({
          ids: selected.map((registration) => registration._id),
          action: approved ? 'leave-approve' : 'leave-reject',
          reason,
        }),
      success: async () => {
        notify({ tone: 'success', title: '请假决定已保存' });
        await reloadAndSync();
      },
    });
  };

  // 原生 approveRegistration（:241-244）：单条批准不置壳层 busy。
  const approveRegistration = async (registration: RegistrationRow) => {
    try {
      await confirmRegistration(registration._id);
      notify({ tone: 'success', title: '报名已确认' });
      await reloadAndSync();
    } catch (caught) {
      reportFailure('报名批准未完成', caught);
    }
  };

  // 原生 reasonAction（:245-255）：vacancy 仅 generatedBlood 的 /reject。
  const reasonAction = (label: string, path: string) => {
    const vacancy = config.source?.kind === 'generated_blood' && path.endsWith('/reject');
    openReasonDrawer({
      title: label,
      confirmLabel: '确认处理',
      fieldLabel: '处理说明',
      vacancy,
      errorTitle: '处理未完成',
      run: (reason, reopen) => postRegistrationReason(path, { reason, ...(vacancy ? { reopen } : {}) }),
      success: async () => {
        notify({ tone: 'success', title: '处理已完成' });
        await reloadAndSync();
      },
    });
  };

  const submitReason = useCallback(async () => {
    if (!reasonTarget || reasonSaving || !reasonValue) return;
    setReasonSaving(true);
    try {
      await reasonTarget.run(reasonValue, vacancyValue === 'open');
      reasonGuard?.markSaved();
      setReasonSaving(false);
      setReasonTarget(null);
      await reasonTarget.success();
    } catch (caught) {
      reportFailure(reasonTarget.errorTitle, caught);
    } finally {
      setReasonSaving(false);
    }
  }, [reasonTarget, reasonSaving, reasonValue, vacancyValue, reasonGuard, reportFailure, setReasonTarget, setReasonSaving]);

  // 原生 processBoard（:256-278）：confirm 4 条一批 + 严格校验 + uncertain 中止。
  const processBoard = useCallback(async (
    rows: RegistrationRow[],
    decision: 'confirm' | 'reject',
    reopen?: boolean,
    reason?: string,
    progress?: (saved: number, total: number) => void,
  ) => {
    if (busy) return;
    setBusy(true);
    let saved = 0;
    try {
      if (decision === 'confirm') {
        let failed = 0;
        for (let start = 0; start < rows.length; start += 4) {
          const ids = rows.slice(start, start + 4).map((item) => item._id);
          const { results } = await batchRegistrationsRequest({ ids, action: 'confirm' });
          if (
            !Array.isArray(results) ||
            results.length !== ids.length ||
            results.some((item, index) => item?.id !== ids[index] || typeof item.ok !== 'boolean')
          ) {
            throw new Error('批量响应不完整');
          }
          saved += results.filter((item) => item.ok).length;
          failed += results.filter((item) => !item.ok).length;
          progress?.(saved, rows.length);
          if (results.some((item) => (item as { uncertain?: boolean }).uncertain)) throw new Error('有报名结果待核对');
        }
        if (failed) notify({ tone: 'warning', title: `已确认 ${saved} / ${rows.length} 人`, message: '请刷新名单查看未完成的报名，再继续处理。' });
        else notify({ tone: 'success', title: `已处理 ${saved} 人`, message: '邮件发送状态可在列表中核对。' });
        return;
      }
      // 冻结决策集只有 confirm|reject：reject 走 {reason,reopen}，confirm 走 {}（confirmRegistration）。
      for (const item of rows) {
        if (decision === 'reject') {
          await postRegistrationReason(`/registrations/${encodeURIComponent(item._id)}/reject`, { reason: reason ?? '', reopen });
        } else {
          await confirmRegistration(item._id);
        }
        saved++;
      }
      notify({ tone: 'success', title: `已处理 ${saved} 人`, message: '邮件沿用现有通知流程，请在列表中核对发送状态。' });
    } catch (caught) {
      reportFailure(`已处理 ${saved} / ${rows.length} 人，请刷新核对后仅重试未处理记录`, caught);
    } finally {
      try {
        await reloadAndSync();
      } catch {
        notify({ tone: 'warning', title: '名单暂未刷新', message: '请手动刷新后核对报名结果。' });
      } finally {
        setBusy(false);
      }
    }
  }, [busy, setBusy, notify, reportFailure, reloadAndSync]);

  // 原生 repeatNotifications（:279-294）：每场次每 10 人预览；整轮一个 requestId。
  const repeatNotifications = useCallback(async (rows: RegistrationRow[]) => {
    if (busy || !rows.length) return;
    setBusy(true);
    try {
      const batches: { eventId: string; ids: string[] }[] = [];
      const items: NotifyPreviewItem[] = [];
      for (const event of sessions) {
        const group = rows.filter((item) => item['活动ID'] === event['活动ID']);
        for (let i = 0; i < group.length; i += NOTIFY_BATCH_LIMIT) {
          const ids = group.slice(i, i + NOTIFY_BATCH_LIMIT).map((item) => item._id);
          const preview = await previewNotifyResults(event._id, ids);
          items.push(...preview.items);
          batches.push({ eventId: event._id, ids });
        }
      }
      if (items.length !== rows.length || items.some((item) => item.reason)) {
        setRenotifyItems(items);
        return;
      }
      if (
        !(await confirmAction({
          title: `再次通知 ${items.length} 人？`,
          description: items.map((item) => `${item.name} · ${item.email}\n${item.information}`).join('\n\n'),
          confirmLabel: '确认发送',
        }))
      ) {
        return;
      }
      const requestId = crypto.randomUUID();
      let failed = 0;
      for (const batch of batches) {
        const result = await sendNotifyResults(batch.eventId, { requestId, ids: batch.ids });
        failed += (result.results || []).filter((item) => item.status !== 'sent').length;
      }
      notify({
        tone: failed ? 'warning' : 'success',
        title: failed ? `${failed} 条通知未确认发送成功，请查看结果` : '本次通知已发送',
      });
    } catch (caught) {
      reportFailure('通知结果需核对，请勿连续重复发送', caught);
    } finally {
      setBusy(false);
      await reloadAndSync();
    }
  }, [busy, setBusy, sessions, notify, reportFailure, reloadAndSync]);

  // 原生 changeSourceRegistration（:315-335）：失败先刷新再报错；control 置 disabled/aria-busy。
  // control 为 null 表示调用来自「更多操作」菜单——菜单选中即卸载，没有按钮可置位，
  // 此时 setBusy 是唯一的忙碌真相。
  const changeSourceRegistration = useCallback(async (
    target: CatalogEvent,
    enabled: boolean,
    scope: 'event' | 'project' | 'selection',
    control: HTMLElement | null,
    selectionRows: CatalogEvent[] = [],
    saving = false,
    unsaved = false,
  ) => {
    if (busy || saving) return;
    if (unsaved) {
      notify({ tone: 'warning', title: '请先保存当前时长修改' });
      return;
    }
    const selection = scope === 'selection';
    const project = scope === 'project';
    const label = enabled ? '恢复新报名' : '停止新报名';
    const affected = selection
      ? selectionRows
      : project
        ? sessions.filter((item) => ['报名中', '进行中'].includes(textOf(item['状态'])))
        : [target];
    const countRegistrations = (status: (registration: RegistrationRow) => boolean) =>
      affected.reduce(
        (n, item) => n + registrations.filter((registration) => registration['活动ID'] === item['活动ID'] && status(registration)).length,
        0,
      );
    const confirmed = countRegistrations((registration) => ['已确认', '已签到'].includes(registration['报名状态'] ?? ''));
    const pending = countRegistrations((registration) => registration['报名状态'] === '待筛选');
    const leave = countRegistrations((registration) => registration['请假状态'] === '待审批');
    const scopeName = selection
      ? `当前筛选的 ${affected.length} 场`
      : project
        ? '本周所有场次'
        : `${textOf(target['报名日期'])} · ${textOf(target['地点'])} · ${textOf(target['报名时段'])}`;
    const description = enabled
      ? `${scopeName}将重新接受新报名；停点和已过期班次仍不会开放。已有报名、签到、时长和邮件记录均保留。`
      : `${scopeName}将不再接受新报名，公开展示会停止；底表报名结果、签到、时长和邮件不会撤销。${project ? '后续新增场次继承该选择。' : '其他场次不受影响，之后可以再次恢复。'}`;
    if (
      !(await confirmAction({
        title: `${selection ? '批量' : project ? '整周' : '本场'}${label}？`,
        description,
        confirmLabel: label,
        details: [
          `当前范围内：已报名 ${confirmed} 人 · 待确认 ${pending} 人 · 请假待审批 ${leave} 人`,
          enabled ? '仅恢复新报名入口。' : '仅停止新报名入口，不取消已报名人员。',
        ],
      }))
    ) {
      return;
    }
    setBusy(true);
    if (control) {
      (control as HTMLButtonElement).disabled = true;
      control.setAttribute('aria-busy', 'true');
    }
    try {
      const targetConfig = activityConfig(target);
      const decision = (project ? targetConfig.sourceProjectRegistration : targetConfig.sourceRegistration) as
        | { revision?: unknown }
        | undefined;
      const body = selection
        ? { enabled, scope: 'selection' as const, revision: 0, ids: affected.map((item) => item._id) }
        : { enabled, scope, revision: Number(decision?.revision) || 0 };
      await setSourceRegistration(target._id, body);
      await reloadAndSync();
      notify({
        tone: 'success',
        title: `${selection ? '所选场次' : project ? '整周' : '本场'}${enabled ? '已恢复新报名' : '已停止新报名'}`,
      });
    } catch (caught) {
      await reloadAndSync().catch(() => {});
      reportFailure('报名开关未完成，已同步为最新状态，请重试', caught);
    } finally {
      setBusy(false);
      if (control) {
        (control as HTMLButtonElement).disabled = false;
        control.removeAttribute('aria-busy');
      }
    }
  }, [busy, notify, sessions, registrations, setBusy, reloadAndSync, reportFailure]);

  // 原生 changeSelectionRegistration（:338-343）
  const changeSelectionRegistration = useCallback(async (
    rows: CatalogEvent[],
    enabled: boolean,
    control: HTMLElement,
    saving = false,
    unsaved = false,
  ) => {
    if (busy || saving) return;
    if (unsaved) {
      notify({ tone: 'warning', title: '请先保存当前时长修改' });
      return;
    }
    if (!rows.length) {
      notify({ tone: 'warning', title: '当前筛选结果没有可调整的场次' });
      return;
    }
    await changeSourceRegistration(current, enabled, 'selection', control, rows, saving, unsaved);
  }, [busy, notify, changeSourceRegistration, current]);

  // 原生 selectParallelTask（:55-59）：守卫 busy/isSaving/hasUnsaved；URL 缺省不写（D-4）。
  const selectParallelTask = useCallback(async (task: string, saving = false, unsaved = false) => {
    if (!PARALLEL_TASKS.includes(task) || busy || saving) return;
    if (
      unsaved &&
      !(await confirmAction({ title: '放弃未保存的时长修改？', confirmLabel: '放弃修改' }))
    ) {
      return;
    }
    patchWorkspaceQuery({ scheduleTask: task === defaultTask ? null : task });
  }, [busy, defaultTask]);

  // 停点按班次（日期×点位×时段）选择范围；服务端只通知所选班次的已报名者。
  const openStopPoint = (mode: 'stop' | 'resume') => {
    const targets: StopPointTarget[] = sessions.map((session) => {
      const sessionConfig = activityConfig(session);
      const blood = sessionConfig.blood as { start?: string; end?: string } | undefined;
      const mine = registrations.filter(
        (row) => row['活动ID'] === session['活动ID'] && ['待筛选', '已确认', '已签到'].includes(textOf(row['报名状态'])),
      );
      return {
        id: session._id,
        date: textOf(session['报名日期']),
        location: textOf(session['地点']),
        slot: textOf(session['报名时段']),
        window: blood?.start && blood?.end ? `${blood.start.slice(11, 16)}–${blood.end.slice(11, 16)}` : '',
        status: textOf(session['状态']),
        platformStopped: Boolean(sessionConfig.stopPoint),
        sourceStopped: textOf(session['状态']) === '停点' && !sessionConfig.stopPoint,
        registrants: mine.length,
        notifyCount: mine.filter((row) => textOf(row['请假状态']) !== '待审批').length,
      };
    });
    const currentTarget = targets.find((item) => item.id === current._id);
    stopPoint.open({
      mode,
      targets,
      preselected:
        mode === 'stop'
          ? currentTarget && !['已结束', '已归档', '已删除'].includes(currentTarget.status)
            ? [currentTarget.id]
            : []
          : targets.filter((item) => item.platformStopped || item.sourceStopped).map((item) => item.id),
      submit: async (reason, ids) => {
        const response =
          mode === 'stop' ? await stopBloodSession(current._id, reason, ids) : await resumeBloodSession(current._id, ids);
        const result = (response as {
          result?: { notified?: { sent: number; failed: number; total: number }; count?: number; restoredSourceRows?: number },
        })?.result;
        return { notified: result?.notified ?? null, count: result?.count, restoredSourceRows: result?.restoredSourceRows };
      },
      onDone: reloadAndSync,
    });
  };

  // 原生 approvalActions（:153-164）；D-3：审批门复用 approvalAccessOf，退回走 mutateApproval。
  const approveActivity = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      await mutateApproval(current._id, 'approve', { token: (current as { positionToken?: unknown }).positionToken });
      await reloadAndSync();
      notify({ tone: 'success', title: '活动已通过审批' });
    } catch (caught) {
      reportFailure('审批未完成', caught);
    } finally {
      setBusy(false);
    }
  }, [busy, current, setBusy, reloadAndSync, notify, reportFailure]);

  const returnApproval = () => {
    openReasonDrawer({
      title: '退回修改',
      description: '退回原因显示在活动详情中，负责人修改后可重新提交。',
      confirmLabel: '确认退回',
      fieldLabel: '退回原因',
      rows: 4,
      vacancy: false,
      errorTitle: '申请未退回',
      run: (reason) =>
        mutateApproval(current._id, 'return-approval', { reason, token: (current as { positionToken?: unknown }).positionToken }),
      success: async () => {
        notify({ tone: 'success', title: '活动已退回修改' });
        await reloadAndSync();
      },
    });
  };

  // 原生 报名截止（:393-396）
  const closeProjectRegistration = async () => {
    if (!(await confirmAction({ title: '截止整个项目报名？', description: '已有报名和签到记录会保留。', confirmLabel: '报名截止' }))) {
      return;
    }
    try {
      await closeRegistration(current._id, 'project');
      await reloadAndSync();
      notify({ tone: 'success', title: '报名已截止' });
    } catch (caught) {
      reportFailure('报名截止未完成', caught);
    }
  };

  // 原生 editInformation（:112-151）：两道前置警告逐字保留。
  const openEditInformation = () => {
    if (config.positionPlan || config.parentActivityId || config.ordinary || config.blood) {
      notify({ tone: 'warning', title: '此活动由项目或排班表维护', message: '请在岗位配置或来源表中调整；也可复制为新活动后编辑。' });
      return;
    }
    if (!canEditMeta(current, { ledger }) || registrations.length) {
      notify({ tone: 'warning', title: '当前阶段不能直接修改活动信息' });
      return;
    }
    setEditValues({
      name: textOf(current['活动名称']),
      date: textOf(current['报名日期']),
      slot: textOf(current['报名时段']),
      location: textOf(current['地点']),
      capacity: textOf(current['容量']),
      serviceHours: textOf(current['服务时长']),
      trainingHours: textOf(current['培训时长']),
      travelHours: textOf(current['交通时长']),
      work: textOf(current['工作内容']),
    });
    setEditOpen(true);
  };

  const editInput = (key: keyof EditInformationValues) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = event.target.value;
    setEditValues((previous) => (previous ? { ...previous, [key]: value } : previous));
  };

  const saveEditInformation = useCallback(async () => {
    if (!editValues || editSaving) return;
    setEditSaving(true);
    try {
      // 原生 PATCH body 比冻结 SessionInformationValues 多 7 个键（center/category/bookingMode/
      // templateId/coOwners/reviewerIds/window）；超集变量可赋给闭合接口，逐字保留。
      const body: SessionInformationValues & Record<string, unknown> = {
        ...editValues,
        position: textOf(current['岗位']),
        region: textOf(config.region) || (current['活动地区'] === '苏州地区' ? '苏州活动' : '南京活动'),
        center: current['组织类别'] && current['组织类别'] !== '未分类' ? current['组织类别'] : config.center,
        category: current['活动类别'],
        bookingMode: config.bookingMode,
        templateId: config.templateId || 'general',
        coOwners: config.coOwners || [],
        reviewerIds: config.reviewerIds || [],
        ...(config.window ? { window: config.window } : {}),
      };
      await patchSessionInformation(current._id, body);
      editGuard?.markSaved();
      setEditSaving(false);
      setEditOpen(false);
      notify({ tone: 'success', title: '活动信息已保存，需重新提交审批' });
      await reloadAndSync();
    } catch (caught) {
      reportFailure('活动信息未保存', caught);
    } finally {
      setEditSaving(false);
    }
  }, [editValues, editSaving, current, config, editGuard, reloadAndSync, notify, reportFailure, setEditOpen, setEditSaving]);

  /* ---------------- 工具条（原生 render() :380-414 的 13 步） ---------------- */
  const refreshScheduleSource = useCallback(async (saving = false, unsaved = false) => {
    if (saving || busy) throw new Error('请等待当前操作完成');
    if (
      unsaved &&
      !(await confirmAction({ title: '放弃未保存的时长修改？', confirmLabel: '放弃修改' }))
    ) {
      return;
    }
    await reloadAndSync();
  }, [busy, reloadAndSync]);
  const controls: ToolbarControl[] = [{ key: 'info', label: '活动信息查看', onClick: () => setInfoOpen(true) }];
  if (scheduledSession(current)) {
    controls.push({ key: 'total', label: '项目总表', onClick: () => scheduleTotal.open(current) });
  }
  if (superAdmin) {
    controls.push({
      key: 'edit-admin',
      label: '活动信息修改',
      onClick: () => {
        if (
          canEditMeta(current, { ledger }) &&
          !registrations.length &&
          !config.positionPlan &&
          !config.parentActivityId &&
          !config.ordinary &&
          !config.blood
        ) {
          openEditInformation();
        } else {
          adminInformation.open(current, reloadAndSync);
        }
      },
    });
  }
  if (
    !superAdmin &&
    canManage &&
    ['draft', 'approval', 'ready'].includes(stage) &&
    !config.positionPlan &&
    !config.parentActivityId &&
    !config.ordinary &&
    !config.blood
  ) {
    controls.push({
      key: 'edit',
      label: '活动信息修改',
      disabled: !canEditMeta(current, { ledger }) || Boolean(registrations.length),
      onClick: openEditInformation,
    });
  }
  if (
    !superAdmin &&
    canManage &&
    !scheduledSession(current) &&
    isActivityChangeSupported(current) &&
    (current['状态'] === '已结束' || (!ledger.length && !registrations.some((item) => item['报名状态'] === '已签到')))
  ) {
    controls.push({
      key: 'change',
      label: '活动信息修改',
      onClick: () => activityChange.open(current, reloadAndSync, registrations),
    });
  }
  if (stage === 'approval' && approvalAccess.canReview === true) {
    controls.push({ key: 'approve', label: '审批通过', variant: 'primary', onClick: () => void approveActivity() });
    controls.push({ key: 'return', label: '审批退回', onClick: returnApproval });
  }
  if (config.source?.kind === 'generated_blood') {
    controls.push({
      key: 'source',
      label: '排班来源与模板',
      onClick: (_control, saving, unsaved) => scheduleSource.open(() => refreshScheduleSource(saving, unsaved)),
    });
  }
  if (
    canManage &&
    config.blood &&
    !config.bloodWeekArchive &&
    !config.workspaceRemoval &&
    ['报名中', '进行中', '停点'].includes(textOf(current['状态']))
  ) {
    controls.push({ key: 'stop', label: '停点', onClick: () => openStopPoint('stop') });
  }
  if (
    canManage &&
    config.source?.kind === 'generated_blood' &&
    sessions.some((item) => Boolean(activityConfig(item).stopPoint) || textOf(item['状态']) === '停点')
  ) {
    controls.push({ key: 'resume-stop', label: '恢复停点', onClick: () => openStopPoint('resume') });
  }
  if (!parallel && stage === 'registering' && (config.ordinary || config.blood) && canManage) {
    controls.push({ key: 'close', label: '报名截止', variant: 'primary', onClick: () => void closeProjectRegistration() });
  }
  if (
    config.source?.kind === 'generated_blood' &&
    (superAdmin || approvalAccess.canManageRegistration === true) &&
    sessions.some((item) => ['报名中', '进行中'].includes(textOf(item['状态'])))
  ) {
    controls.push({
      key: 'week-open',
      label: '整周恢复新报名',
      disabled: busy,
      onClick: (control, saving, unsaved) => void changeSourceRegistration(current, true, 'project', control, [], saving, unsaved),
    });
    controls.push({
      key: 'week-close',
      label: '整周停止新报名',
      disabled: busy,
      onClick: (control, saving, unsaved) => void changeSourceRegistration(current, false, 'project', control, [], saving, unsaved),
    });
  }
  if (config.bookingMode === 'grouped' && ['draft', 'approval', 'ready'].includes(stage) && canManage && !config.positionPlan) {
    controls.push({ key: 'positions', label: '配置报名岗位', onClick: () => positions.open(current, reloadAndSync) });
  }

  // parallel 重排（原生 :403-413）：low 全部进「更多操作」菜单；recurringDuty 拎出编辑；
  // 排班 + 授权时追加下载按钮；菜单首项固定「通知信息编辑」。
  let pulledEdit: ToolbarControl | null = null;
  let pulledInfo: ToolbarControl | null = null;
  let showDownload = false;
  let menuItems: MenuItem[] | null = null;
  if (parallel) {
    const low = [...controls];
    // 统一排班专项工作台：「活动信息查看」与长期登记项目一致，始终挂在任务条上。
    const info = low.find((control) => control.key === 'info');
    if (info) {
      low.splice(low.indexOf(info), 1);
      pulledInfo = info;
    }
    if (config.recurringDuty === true) {
      const edit = low.find((control) => control.label === '活动信息修改');
      if (edit) {
        low.splice(low.indexOf(edit), 1);
        pulledEdit = edit;
      }
    }
    showDownload = scheduledSession(current) && (superAdmin || approvalAccess.canManageRegistration === true);
    menuItems = [
      { label: '通知信息编辑', onSelect: () => contact.open(current, reloadAndSync) },
      ...low.map((control) => ({
        label: control.label,
        disabled: control.disabled,
        // 菜单项选中即关闭，没有对应的按钮元素；忙碌态由 setBusy 统一驱动。
        onSelect: () => control.onClick(null, serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true),
      })),
    ];
  }

  /* ---------------- 场次表（原生 sessionTable :70-78） ---------------- */
  const renderSessionTable = (rows: CatalogEvent[]) => {
    const plan = (config.positionDraft || config.positionPlan) as { positions?: unknown[] } | undefined;
    const map = buildPositionMap((plan?.positions || []) as Parameters<typeof buildPositionMap>[0]);
    const scheduled = scheduledSession(current);
    return (
      <div className="activity-registration-table activity-legacy-sessions">
        <table>
          <thead>
            <tr>
              {['日期 / 时段', ...(scheduled ? [] : ['岗位']), '地点', '人数', '状态'].map((text) => (
                <th key={text}>{text}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              const position = map.get(textOf(item['岗位ID'])) || map.get(String(item['岗位'] || ''));
              return (
                <tr key={item._id}>
                  <td>{`${textOf(item['报名日期']) || '待定'} ${textOf(item['报名时段'])}`.trim()}</td>
                  {scheduled ? null : (
                    <td>{position ? labelPosition(map, position as unknown as PositionRow) : textOf(item['岗位']) || '统一报名'}</td>
                  )}
                  <td>{textOf(item['地点']) || '待定'}</td>
                  <td>{String(item['容量'] || '—')}</td>
                  <td>{textOf(item['状态']) || '草稿'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  /* ---------------- 名单分派（原生 registration() :176-206） ---------------- */
  const renderRegistration = (): ReactNode => {
    const rows = registrations.filter((registration) => sessions.some((session) => session['活动ID'] === registration['活动ID']));
    if ((!parallel || bloodView === 'list') && !directoryReady) {
      return (
        <div className="stack-4">
          <p className="t-caption">正在加载报名名单…</p>
        </div>
      );
    }
    const participants = directory?.participants || [];
    if (parallel) {
      const switcher = (
        <Button
          onClick={() => {
            if (busyRef.current) return;
            writeBloodView(bloodView === 'board' ? 'list' : 'board');
          }}
        >
          {bloodView === 'board' ? '切换为列表' : '切换为排班看板'}
        </Button>
      );
      if (bloodView === 'board') {
        return (
          <Panel title="报名与请假" actions={switcher}>
            <BloodRegistrationBoard
              events={sessions}
              registrations={rows}
              selected={rosterState.selected}
              onSelectedChange={(next) => setRosterState({ ...rosterState, selected: next })}
              selectionMode={boardMode}
              onSelectionModeChange={setBoardMode}
              batchEditing={batchEditing}
              onBatchEditingChange={setBatchEditing}
              scrollLeft={boardScrollLeft}
              onScrollLeft={setBoardScrollLeft}
              busy={busy}
              canManage={canManage}
              hasLedgerEvidence={(registration) => ledger.some((item) => item['报名行ID'] === registration._id)}
              onApprove={approveRegistration}
              onReject={(registration) => reasonAction('拒绝录取并通知', `/registrations/${registration._id}/reject`)}
              onLeave={(registration, approved) =>
                reasonAction(approved ? '批准请假' : '驳回请假', `/registrations/${registration._id}/${approved ? 'leave-approve' : 'leave-reject'}`)
              }
              onRenotify={repeatNotifications}
              onToggleSession={
                config.source?.kind === 'generated_blood'
                  ? (event, enabled, control) => void changeSourceRegistration(event, enabled, 'event', control)
                  : null
              }
              onBatchLeave={batchLeave}
              onBatch={(selected, decision, reopen, reason, progress) =>
                processBoard(selected, decision, scheduledSession(current) ? true : reopen, reason, progress)
              }
            />
          </Panel>
        );
      }
      return (
        <LegacyRosterPanel
          event={current}
          events={sessions}
          registrations={rows}
          directory={participants}
          directoryError={directoryError}
          state={rosterState}
          onStateChange={setRosterState}
          busy={busy}
          onBatch={() => void batchConfirm()}
          onBatchLeave={batchLeave}
          onApprove={approveRegistration}
          onProcess={processBoard}
          onRenotify={repeatNotifications}
          onRefresh={reloadAndSync}
          onReason={reasonAction}
          context={legacyRosterContext}
          matches={matchesLegacyRoster}
          compact
          showLegend={sessions.length <= 8}
          headerActions={switcher}
          selectWeeks={selectExportWeeks}
          hideDownload={showDownload}
        />
      );
    }
    if (config.ordinary || config.blood) {
      return (
        <LegacyRosterPanel
          event={current}
          events={sessions}
          registrations={rows}
          directory={participants}
          directoryError={directoryError}
          state={rosterState}
          onStateChange={setRosterState}
          busy={busy}
          onBatch={() => void batchConfirm()}
          onBatchLeave={batchLeave}
          onApprove={approveRegistration}
          onProcess={processBoard}
          onRenotify={repeatNotifications}
          onRefresh={reloadAndSync}
          onReason={reasonAction}
          context={legacyRosterContext}
          matches={matchesLegacyRoster}
          compact={parallel}
          showLegend={sessions.length <= 8}
          selectWeeks={selectExportWeeks}
        />
      );
    }
    return (
      <LegacyRosterManagement
        event={current}
        registrations={rows}
        refresh={reloadAndSync}
        directory={participants}
        directoryError={directoryError}
        events={sessions}
        selectWeeks={selectExportWeeks}
      />
    );
  };

  /* ---------------- 服务/时长面板（原生 servicePanel :303-313） ---------------- */
  const renderService = (kind: 'checkins' | 'hours'): ReactNode => {
    const rows = sessions;
    const regs = registrations.filter((registration) => rows.some((session) => session['活动ID'] === registration['活动ID']));
    const led = ledger.filter((item) => rows.some((session) => session['活动ID'] === item['活动ID']));
    const view = kind === 'hours' ? hoursView : bloodView;
    const key = `${current._id}:${kind}:${parallel ? view : 'list'}`;
    const switcher = parallel ? (
      <Button
        onClick={async () => {
          if (serviceRef.current?.isSaving()) return;
          if (
            serviceRef.current?.hasUnsaved() &&
            !(await confirmAction({ title: '放弃未保存的修改？', confirmLabel: '放弃修改' }))
          ) {
            return;
          }
          if (kind === 'hours') writeHoursView(view === 'board' ? 'list' : 'board');
          else writeBloodView(view === 'board' ? 'list' : 'board');
        }}
      >
        {view === 'board' ? '切换为列表' : '切换为排班看板'}
      </Button>
    ) : null;
    const weekPicker = <BloodWeekPicker options={weekOptions} current={row.id} onChange={onWeekChange ?? (() => {})} />;
    return (
      <div className="stack-4">
        {stage !== 'ended' ? (
          <HoursSubmissionPanel
            event={current}
            registrations={regs}
            ledger={led}
            canReview={canReviewHours(current, actor, superAdmin)}
            hasUnsaved={() => serviceRef.current?.hasUnsaved() || serviceRef.current?.isSaving() || false}
            onSaved={reloadAndSync}
          />
        ) : null}
        <ActivityServiceRecords
          key={key}
          ref={serviceRef}
          event={current}
          events={rows}
          registrations={regs}
          ledger={led}
          kind={kind}
          actor={actor}
          superAdmin={superAdmin}
          bloodBoard={parallel ? { view, events: rows, switcher, weekPicker } : undefined}
          onNavigate={(task) => {
            if (parallel) void selectParallelTask(task, serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true);
            else onDirectorySync();
          }}
          onSaved={reloadAndSync}
        />
      </div>
    );
  };

  /* ---------------- 场次报名管理（原生 sourceRegistrationPanel :345-375，深链专属） ---------------- */
  const renderSourcePanel = (): ReactNode => {
    const rows = sessions.filter((item) => activityConfig(item).source?.kind === 'generated_blood');
    const visible = rows.filter(
      (item) =>
        (!scheduleDate || item['报名日期'] === scheduleDate) &&
        (!scheduleSearch.trim() || `${textOf(item['地点'])} ${textOf(item['报名时段'])}`.includes(scheduleSearch.trim())),
    );
    const selectable = visible.filter(
      (item) =>
        ['报名中', '进行中'].includes(textOf(item['状态'])) &&
        (superAdmin || approvalAccessOf(item).canManageRegistration === true),
    );
    return (
      <section className="stack-3" aria-label="献血车场次报名管理">
        <div className="source-registration-filters">
          <Field
            label="场次日期"
            name="scheduleDate"
            type="date"
            value={scheduleDate}
            onInput={(event) => {
              setScheduleDate(event.target.value);
              patchWorkspaceQuery({ scheduleDate: event.target.value || null });
            }}
          />
          <Field
            label="搜索点位或时段"
            name="scheduleSearch"
            type="search"
            placeholder="例如：新街口、下午"
            value={scheduleSearch}
            onInput={(event) => {
              setScheduleSearch(event.target.value);
              patchWorkspaceQuery({ scheduleSearch: event.target.value || null });
            }}
          />
        </div>
        <p className="t-caption" aria-live="polite">
          {`本周 ${rows.length} 场 · 当前显示 ${visible.length} 场 · 可批量调整 ${selectable.length} 场`}
        </p>
        <div className="activity-draft-toolbar row-wrap" aria-label="按筛选结果批量调整报名">
          {([[true, '批量恢复新报名'], [false, '批量停止新报名']] as [boolean, string][]).map(([enabled, label]) => (
            <Button
              key={label}
              variant="secondary"
              disabled={busy || !selectable.length}
              onClick={(event) => void changeSelectionRegistration(selectable, enabled, event.currentTarget, serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="source-registration-list">
          {visible.map((item) => {
            const itemConfig = activityConfig(item);
            const available = ['报名中', '进行中'].includes(textOf(item['状态']));
            const enabled = (itemConfig.sourceRegistration as { enabled?: boolean } | undefined)?.enabled !== false;
            const status = available ? (enabled ? '新报名开放' : '新报名已暂停') : item['状态'] === '停点' ? '底表已停点' : '场次已结束';
            const permitted = superAdmin || approvalAccessOf(item).canManageRegistration === true;
            return (
              <article
                key={item._id}
                className="source-registration-card"
                data-session={item._id}
                aria-label={`${textOf(item['报名日期'])} ${textOf(item['地点'])} ${textOf(item['报名时段'])}`}
              >
                <div className="source-registration-card__content">
                  <h4>{textOf(item['地点'])}</h4>
                  <p className="t-caption">{`${textOf(item['报名日期'])} · ${textOf(item['报名时段'])}`}</p>
                  <p className="t-caption">{`底表名额 ${textOf(item['容量'])} · ${status}`}</p>
                </div>
                <div className="source-registration-card__action">
                  <Button
                    variant={enabled ? 'secondary' : 'primary'}
                    disabled={busy || !available || !permitted}
                    onClick={(event) => void changeSourceRegistration(item, !enabled, 'event', event.currentTarget, [], serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true)}
                  >
                    {enabled ? '停止新报名' : '恢复新报名'}
                  </Button>
                  {!available ? (
                    <span className="t-caption">
                      {item['状态'] === '停点' ? '请先在底表恢复排班' : item['状态'] === '已归档' ? '本周项目已结束' : '场次已结束'}
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
          {!visible.length ? <Notice tone="info">没有匹配的场次，请调整日期或搜索条件。</Notice> : null}
        </div>
      </section>
    );
  };

  /* ---------------- 待办（原生 :418-440） ---------------- */
  const pendingAccess = (registration: RegistrationRow) => {
    const event = sessions.find((item) => item['活动ID'] === registration['活动ID']);
    if (!event) return false;
    const eventCoOwners = Array.isArray(activityConfig(event).coOwners) ? (activityConfig(event).coOwners as unknown[]) : [];
    return (
      superAdmin ||
      approvalAccessOf(event).canManageRegistration === true ||
      String(event['负责人账号ID'] || '') === String(actor) ||
      eventCoOwners.map(String).includes(String(actor))
    );
  };
  const pendingOwner =
    superAdmin ||
    approvalAccess.canManageRegistration === true ||
    String(current['负责人账号ID'] || '') === String(actor) ||
    coOwners.map(String).includes(String(actor));
  const pending: string[] = [];
  const pendingShortcuts: { task: 'registration' | 'checkins' | 'hours'; count: number }[] = [];
  if (pendingOwner && stage !== 'ended') {
    const leave = registrations.filter(
      (r) => pendingAccess(r) && r['请假状态'] === '待审批' && ['待筛选', '已确认'].includes(r['报名状态'] ?? ''),
    ).length;
    const signup = registrations.filter(
      (r) =>
        pendingAccess(r) &&
        r['报名状态'] === '待筛选' &&
        r['请假状态'] !== '待审批' &&
        sessions.some(
          (e) =>
            e['活动ID'] === r['活动ID'] &&
            !activityConfig(e).bloodWeekArchive &&
            ['报名中', '进行中', '已结束'].includes(textOf(e['状态'])),
        ),
    ).length;
    if (signup) pendingShortcuts.push({ task: 'registration', count: signup });
    if (signup) pending.push(`报名待审批 ${signup} 人`);
    if (leave) pending.push(`请假待审批 ${leave} 人`);
    // 与每日汇总同一口径：有照片、没有签到行才算待核验（原生 :425-427 注释）。
    const evidence = registrations.filter(
      (r) =>
        pendingAccess(r) &&
        ['已确认', '已签到'].includes(r['报名状态'] ?? '') &&
        r['请假状态'] !== '已批准' &&
        r['签到照片ID'] &&
        !r['签到行ID'],
    ).length;
    if (evidence) {
      pending.push(`签到待核验 ${evidence} 人`);
      pendingShortcuts.push({ task: 'checkins', count: evidence });
    }
  }
  if (stage !== 'ended' && canReviewHours(current, actor, superAdmin)) {
    const hours = ledger.filter(
      (l) =>
        l['状态'] === '待批准' &&
        (superAdmin || (String(l['核对人'] || '') !== String(actor) && String(l['账号ID'] || '') !== String(actor))),
    ).length;
    if (hours) pending.push(`时长待审核 ${hours} 条`);
  }
  const pendingRows = pendingOwner
    ? registrations.filter((r) => pendingAccess(r) && r['请假状态'] === '待审批' && ['待筛选', '已确认'].includes(r['报名状态'] ?? ''))
    : [];
  const archived = Boolean(config.bloodWeekArchive) || sessions.every((item) => item['状态'] === '已归档');

  /* ---------------- 活动信息查看（原生 openInformation :80-104） ---------------- */
  const names = data?.displayNames || {};
  const nameOf = (ref: unknown) => names[String(ref || '')] || String(ref || '') || '未设置';
  const infoFacts: [string, string][] = [
    ['地区', textOf(current['活动地区']) || (config.region === '苏州活动' ? '苏州地区' : '南京地区')],
    ['类别', textOf(current['组织类别']) || textOf(config.center) || textOf(current['活动类别']) || '待补充'],
    ['负责人', nameOf(current['负责人账号ID'])],
    ['协作负责人', coOwners.map(nameOf).join('、') || '未设置'],
    ['审批人', current['审批人'] ? nameOf(current['审批人']) : '尚未通过审批'],
    ['审批版本', current['审批人'] ? `版本 ${textOf(current['批准版本']) || '—'}` : '—'],
    ['审批时间', formatApprovalTime(current['审批时间'])],
  ];
  const infoDescription = textOf(config.workspaceDescription) || textOf(config.content) || textOf(current['工作内容']) || '未填写';

  if (error) return <ErrorState title="历史活动加载失败" error={error} onRetry={() => void reload()} />;
  if (!data) return loading && !loaded ? <SkeletonRows count={6} /> : null;

  return (
    <div className={cn('activity-legacy-workspace', parallel && 'activity-schedule-workspace')}>
      {!parallel ? (
        <div className="activity-draft-toolbar">
          {controls.map((control) => (
            <Button
              key={control.key}
              variant={control.variant}
              disabled={control.disabled}
              onClick={(event) => control.onClick(event.currentTarget, serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true)}
            >
              {control.label}
            </Button>
          ))}
          {actionsNode}
        </div>
      ) : null}
      <div className="stack-4 activity-legacy-content">
        {parallel ? (
          <SpecialWorkspaceHeader
            kind={scheduledSession(current) ? '常态排班项目' : '献血车排班'}
            meta={[textOf(current['活动地区']), textOf(current['地点'])].filter(Boolean).join(' · ') || undefined}
            status={archived ? '本周已归档' : textOf(current['状态']) || stageLabel(stage)}
            statusTone={
              archived
                ? 'neutral'
                : textOf(current['状态']) === '报名中'
                  ? 'info'
                  : textOf(current['状态']) === '进行中'
                    ? 'success'
                    : textOf(current['状态']) === '时长审核'
                      ? 'warning'
                      : 'neutral'
            }
          />
        ) : null}

        {parallel ? (
          <SpecialTaskBar
            ariaLabel="排班并行工作"
            className="activity-schedule-taskbar"
            leading={
              parallelTask === 'hours' ? null : (
                <BloodWeekPicker options={weekOptions} current={row.id} onChange={onWeekChange ?? (() => {})} />
              )
            }
            tabs={TASK_LABELS.map(([task, label]) => ({
              key: task,
              label,
              icon: task === 'registration' ? Users : task === 'checkins' ? Camera : Check,
              count: pendingShortcuts.find((item) => item.task === task)?.count ?? 0,
            }))}
            active={parallelTask}
            onSelect={(task) => void selectParallelTask(task, serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true)}
            actions={
              <>
                {pulledInfo ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Eye}
                    onClick={(event) => pulledInfo.onClick(event.currentTarget, serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true)}
                  >
                    {pulledInfo.label}
                  </Button>
                ) : null}
                {pulledEdit ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Pencil}
                    disabled={pulledEdit.disabled}
                    onClick={(event) => pulledEdit.onClick(event.currentTarget, serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true)}
                  >
                    {pulledEdit.label}
                  </Button>
                ) : null}
                {showDownload ? <RegistrationDownloadButton event={current} variant="ghost" size="sm" icon={Download} selectWeeks={selectExportWeeks} /> : null}
                {menuItems ? (
                  <ObjectMenu
                    items={menuItems}
                    trigger={
                      <Button variant="secondary" size="sm">
                        更多操作
                      </Button>
                    }
                    label="更多操作"
                  />
                ) : null}
              </>
            }
          />
        ) : null}

        {pending.length ? (
          <SpecialTodo
            items={pending}
            shortcuts={
              parallel
                ? pendingShortcuts.map(({ task, count }) => ({
                    key: task,
                    label: `${TASK_LABELS.find(([key]) => key === task)?.[1] ?? task}（${count}）`,
                    onClick: () => void selectParallelTask(task, serviceRef.current?.isSaving() === true, serviceRef.current?.hasUnsaved() === true),
                  }))
                : []
            }
          >
            {parallel && pendingRows.length ? (
              <div className="activity-registration-table special-todo__table" data-mobile-cards="true">
                <table>
                  <thead>
                    <tr>
                      {['姓名', '学号', '待办事项', '原因', '操作'].map((text) => (
                        <th key={text}>{text}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pendingRows.map((r) => (
                      <tr key={r._id}>
                        <td data-label="姓名">{textOf(r['姓名'])}</td>
                        <td data-label="学号">{textOf(r['学号'])}</td>
                        <td data-label="待办事项">请假待审批</td>
                        <td data-label="原因">{textOf(r['请假原因']) || '—'}</td>
                        <td data-label="操作">
                          <div className="special-row-actions">
                            <Button size="sm" onClick={() => reasonAction('驳回请假', `/registrations/${r._id}/leave-reject`)}>驳回请假</Button>
                            <Button size="sm" variant="primary" onClick={() => reasonAction('批准请假', `/registrations/${r._id}/leave-approve`)}>批准请假</Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </SpecialTodo>
        ) : null}

        {parallel ? (
          <>
            {archived ? <Notice tone="info">本周时长已导出归档，可查看历史记录及下载最终表。</Notice> : null}
            {parallelTask === 'sessions'
              ? renderSourcePanel()
              : parallelTask === 'registration'
                ? renderRegistration()
                : renderService(parallelTask as 'checkins' | 'hours')}
          </>
        ) : stage === 'registering' ? (
          renderRegistration()
        ) : stage === 'running' ? (
          renderService('checkins')
        ) : stage === 'hours' || stage === 'ended' ? (
          renderService('hours')
        ) : (
          <>
            <Panel
              title="活动概览"
              description={
                stage === 'ready' ? '审批已通过，核对通知并发布。' : stage === 'approval' ? '等待指定审核人处理。' : '活动尚未进入报名阶段。'
              }
            >
              <div className="stack-4">
                <DefinitionList
                  items={[
                    ['当前状态', stage === 'ready' ? '已审批 · 待发布' : stageLabel(stage)],
                    ['活动区域', textOf(current['活动地区']) || '待补充'],
                    ['活动类别', textOf(current['组织类别']) || textOf(config.center) || '待补充'],
                    ['报名方式', config.bookingMode === 'grouped' ? '多岗位' : config.bookingMode === 'unified' ? '单岗位' : '统一报名'],
                    [
                      '报名截止',
                      textOf(((config.positionDraft || config.positionPlan) as { deadline?: unknown } | undefined)?.deadline) ||
                        textOf(config.registrationDeadline) ||
                        textOf(config.deadline) ||
                        '未设置',
                    ],
                    ['负责人', textOf(current['负责人账号ID']) || '未设置'],
                  ]}
                />
                {renderSessionTable(sessions)}
              </div>
            </Panel>
            {stage === 'draft' || stage === 'ready' ? (
              <PublicationPanel
                ref={publicationRef}
                event={current}
                config={config}
                editable={canManage && !registrations.length}
                mutate={mutate}
                onConfigure={canManage && !config.positionPlan ? () => positions.open(current, reloadAndSync) : null}
                readOnlyControls={!canManage}
              />
            ) : stage === 'approval' ? (
              <Panel title="审批预览">
                <Notice tone="neutral">{textOf(current['通知草稿']) || '尚未生成报名通知。'}</Notice>
              </Panel>
            ) : null}
          </>
        )}
        {refreshError ? <ErrorState title="历史活动刷新失败" error={refreshError} onRetry={() => void reload()} /> : null}
      </div>

      {/* 活动信息查看：只读预览 → Modal（§5.4），原生 openDrawer width 900。 */}
      <Modal
        open={infoOpen}
        title="活动信息查看"
        width={900}
        onOpenChange={setInfoOpen}
        footer={<Button onClick={() => setInfoOpen(false)}>关闭</Button>}
      >
        <div className="activity-info-view">
          <div className="activity-info-summary">
            <div className="activity-info-summary__head">
              <strong>{textOf(current['活动名称']) || '未命名活动'}</strong>
              <span className="activity-info-status">{textOf(current['状态']) || '—'}</span>
            </div>
            <dl className="activity-info-facts">
              {infoFacts.map(([term, value]) => (
                <div className="activity-info-fact" key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="activity-info-description">
              <span className="activity-info-label">活动说明</span>
              <p>{infoDescription}</p>
            </div>
          </div>
          <section className="activity-info-section">
            <h3 className="activity-info-section__title">场次安排</h3>
            <div className="activity-info-table">{renderSessionTable(sessions)}</div>
          </section>
          <section className="activity-info-section">
            <h3 className="activity-info-section__title">报名通知</h3>
            <div className="activity-info-notice">
              <pre className="activity-notice">{textOf(current['通知草稿']) || '尚未生成报名通知。'}</pre>
            </div>
          </section>
        </div>
      </Modal>

      {/* 活动信息修改：可编辑表单 → Drawer + useDrawerDraft；reportValidity 保留原生浏览器校验。 */}
      <Surface
        open={editOpen}
        title="活动信息修改"
        width={820}
        onOpenChange={(open) => {
          if (!open) setEditOpen(false);
        }}
        onController={setEditController}
        footer={
          <>
            <Button variant="ghost" disabled={editSaving} onClick={() => void editController?.close()}>
              取消
            </Button>
            <span className="flex-1" />
            <Button
              variant="primary"
              loading={editSaving}
              onClick={() => {
                if (editFormRef.current?.reportValidity()) void saveEditInformation();
              }}
            >
              保存并重新审批
            </Button>
          </>
        }
      >
        <form
          ref={editFormRef}
          className="activity-draft-grid"
          onSubmit={(event) => {
            event.preventDefault();
            if (editFormRef.current?.reportValidity()) void saveEditInformation();
          }}
        >
          {editValues ? (
            <>
              <Field label="活动名称" name="name" required value={editValues.name} onInput={editInput('name')} />
              <Field label="活动日期" name="date" type="date" required disabled={Boolean(config.window)} value={editValues.date} onInput={editInput('date')} />
              <Field label="活动时段" name="slot" required disabled={Boolean(config.window)} value={editValues.slot} onInput={editInput('slot')} />
              <Field label="活动地点" name="location" required value={editValues.location} onInput={editInput('location')} />
              <Field label="报名人数" name="capacity" type="number" min={1} step={1} required value={editValues.capacity} onInput={editInput('capacity')} />
              <Field label="服务时长（小时）" name="serviceHours" type="number" min={0.01} step="any" required value={editValues.serviceHours} onInput={editInput('serviceHours')} />
              <Field label="培训时长（小时）" name="trainingHours" type="number" min={0} step="any" value={editValues.trainingHours} onInput={editInput('trainingHours')} />
              <Field label="交通时长（小时）" name="travelHours" type="number" min={0} step="any" value={editValues.travelHours} onInput={editInput('travelHours')} />
              <Field label="工作内容" name="work" multiline rows={4} maxLength={500} required value={editValues.work} onInput={editInput('work')} />
            </>
          ) : null}
        </form>
      </Surface>

      {/* 停点 / 审批退回 / 单条处理 / 批量请假：共用的处理说明抽屉（原生四个 openDrawer）。 */}
      <Surface
        open={reasonTarget !== null}
        title={reasonTarget?.title ?? ''}
        description={reasonTarget?.description}
        width={560}
        onOpenChange={(open) => {
          if (!open) setReasonTarget(null);
        }}
        onController={setReasonController}
        footer={
          <>
            <Button variant="ghost" disabled={reasonSaving} onClick={() => void reasonController?.close()}>
              取消
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={reasonSaving} onClick={() => void submitReason()}>
              {reasonTarget?.confirmLabel}
            </Button>
          </>
        }
      >
        <div className="stack-4">
          <Field
            label={reasonTarget?.fieldLabel ?? '处理说明'}
            name="reason"
            required
            multiline
            rows={reasonTarget?.rows}
            maxLength={500}
            value={reasonValue}
            onInput={(event) => setReasonValue(event.target.value)}
          />
          {reasonTarget?.vacancy ? (
            <Field
              label="该名额后续安排"
              name="vacancy"
              options={[
                { value: 'open', label: '重新开放，其他同学可报名' },
                { value: 'closed', label: '不再开放，仅关闭这个名额' },
              ]}
              value={vacancyValue}
              onInput={(event) => setVacancyValue(event.target.value)}
            />
          ) : null}
        </div>
      </Surface>

      {/* 通知核验未通过：只读清单（原生 openDrawer，无 footer）。 */}
      <Modal
        open={renotifyItems !== null}
        title="通知核验未通过"
        onOpenChange={(open) => {
          if (!open) setRenotifyItems(null);
        }}
      >
        <div>
          {renotifyItems?.map((item, index) => (
            <p key={`${item.id}-${index}`}>{`${item.name}：${item.reason || '邮箱可用'}`}</p>
          ))}
        </div>
      </Modal>
    </div>
  );
}