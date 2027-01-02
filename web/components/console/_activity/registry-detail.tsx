'use client';

/**
 * 登记总表工作区（分支 1）—— 原生 `pages/special-registry-workspace.js`（84 行）的 parity 移植。
 *
 * 冻结裁定（CONSOLE_ACTIVITY_SPEC §6.6、/tmp/native-legacy-map.md §1）：
 *  - 详情载荷只用 `readActivityDetail`（roster-api.ts:386，§6.6 #10）。原生调用方
 *    activity-workspace-page.js:321 的 `event` 取自 `data.events.find(_id===row.id) || row.event`，
 *    这里复刻同一解析；详情失败时整个壳层不渲染（原生 Promise.all 失败 → warning notice）。
 *  - 分支 1 完全不读写 URL 参数（原生 :12-83 从不碰 location/patchQuery/history）：
 *    activeTask 起始 'records'，tab 切换只改本地 state。
 *  - 时长 tab **直接**挂 `ActivityHoursEmbed` 并传 `initialFilter="all"`（D-7：
 *    service-records.tsx:1674-1682 在 kind='hours' 时不转发 initialFilter；该文件冻结，不改）。
 *    原生 :38 死分支并入单一 `task === 'hours' || component` 条件（§6.1）。
 *  - 不传 bloodBoard（§6.6 #5，原生 :37-39）；actionsNode 是不透明插槽，原样渲染，
 *    不自造行菜单（§6.6 #4）。
 *  - 守卫聚合逐字照原生 :83：`isSaving = busy || sub?.isSaving?.()`（React 侧 Boolean() 强转，
 *    原生可能返回 undefined）、`hasUnsaved = sub?.hasUnsaved?.() || false`。busy 只由
 *    reasonDialog 置位；壳层没有 focusWorkspace。
 *  - 写操作后先 `{fresh:true}` 重读自己的详情载荷，再 `onDirectorySync()`（D-2 / §6.6 #8），
 *    不新增第二个同义回调。原生 `state.hours ||= {filter:'all'}` 的按引用改写被 §6.6 #7 禁止；
 *    冻结的 ServiceRecordsProps/HoursEmbedProps 不暴露 state/onStateChange，子工作区自持状态。
 *
 * 刻意保留的原生 quirk（/tmp/native-legacy-map.md §6）：
 *  - effectiveTask 只改高亮（checkins→hours for component），activeTask 保留原始 id（:28-29）；
 *  - 单行判定走批量端点 registry-decisions，revision 守卫与审计轨迹一致（:62-63）；
 *  - 空表 colspan=(batch?1:0)+(component?9:10)（:71）逐字保留，不“修正”列数；原生把空
 *    tbody 作为 <table> 的兄弟塞进 wrapper div，React 对 div>tbody 报 validateDOMNesting，
 *    故移入 table 内（表达式、文案、class 不变，见交接说明）；
 *  - 批量开关清空选择并**重新拉取** /registry（:73）；searchField 在每次 renderRecords 重建，
 *    所以批量切换 / 回到 records tab 时搜索词归零；batch/historyOnly/selected 在重取间保留；
 *  - reason maxlength=400（:43，REGISTRY_REASON_MAX），不是别处的 500；
 *  - registry 的 hours 默认 filter 'all'（:35-37），已通过时长刷新后不消失。
 *
 * 按房屋契约修复的已知原生缺陷：/registry 与详情的读取/刷新失败不再静默（spec :702），
 * 一律走 useAsyncRegion（保留数据 + 错误态 + 重试）。浮层选型按房屋规则：reasonDialog 是
 * 可编辑表单 → Drawer（窄屏 Sheet）；活动信息与登记凭证是临时只读预览 → Modal。
 */
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Camera, Check, ChevronLeft, Download, Eye, Inbox, List, Lock, Pencil, Search, X } from 'lucide-react';
import { registryOpenStatus } from '@njuredcross/shared/special-activity';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DownloadButton } from '@/components/console/download-button';
import { Checkbox } from '@/components/ui/controls';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Modal, Sheet, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { ApiError } from '@/lib/api';
import { DefinitionList } from './activity-bits';
import { useAdminInformationDrawer } from './admin-information-drawer';
import { useActivityChangeDrawer } from './change-request-drawer';
import { ActivityHoursEmbed } from './hours-embed';
import {
  REGISTRY_REASON_MAX,
  decideRegistry,
  downloadRegistryExport,
  endRegistry,
  readRegistry,
  readRegistryCertificate,
  type RegistryPayload,
  type RegistryRow,
} from './registry-api';
import { readActivityDetail, textOf, useRosterDownload, type ActivityDetailPayload } from './roster-api';
import { ActivityServiceRecords } from './service-records';
import type { WorkspaceBusyHandle } from './service-contract';
import type { ServiceEvent } from './service-state';
import { SpecialTaskBar, SpecialTodo, SpecialWorkspaceHeader, type SpecialTab } from './special-workspace';
import { activityConfig, useActivityWorkspace } from './use-activity-workspace';
import { currentActor } from './workspace-actor';
import type { RegistryDetailProps } from './workspace-legacy-model';

type StageTask = 'records' | 'checkins' | 'hours';
/** 登记记录的状态筛选：与报名名单的「报名状态」分段同一交互，取代原「只看历史记录」勾选。 */
type RegistryFilter = '' | 'pending' | 'verified' | 'returned' | 'history';

function registryState(item: RegistryRow): Exclude<RegistryFilter, ''> {
  const state = item.registry?.state;
  if (!item.registry) return 'history';
  if (state === 'verified') return 'verified';
  if (state === 'returned') return 'returned';
  return 'pending';
}

const REGISTRY_STATE_LABEL: Record<Exclude<RegistryFilter, ''>, string> = {
  pending: '待核验',
  verified: '已核验',
  returned: '已退回',
  history: '历史记录',
};
const REGISTRY_STATE_TONE: Record<Exclude<RegistryFilter, ''>, BadgeTone> = {
  pending: 'warning',
  verified: 'success',
  returned: 'error',
  history: 'neutral',
};

/** reasonDialog（:42-46）的一次打开：title/hint/preset 逐字来自调用点。 */
interface ReasonRequest {
  title: string;
  hint: string;
  preset: string;
  action: (reason: string) => Promise<unknown>;
}

/* ------------------------------------------------------------------ *
 *  搜索 —— ui/search-field.js：180ms 防抖 + 输入法合成 + 回车立即提交。
 *  复用 service-records.tsx RecordSearch 的房屋实现与既有 .service-search-field。
 * ------------------------------------------------------------------ */

function RegistrySearch({ value, onChange }: { value: string; onChange: (next: string) => void }): ReactElement {
  const [draft, setDraft] = useState(value);
  const timer = useRef<number | null>(null);
  const composing = useRef(false);
  const emit = useRef(onChange);
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    emit.current = onChange;
  }, [onChange]);

  // 批量切换 / 回到 records tab 时父级把 value 归零（原生 renderRecords 重建 searchField）。
  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const schedule = (next: string) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => emit.current(next), 180);
  };

  const commit = (next: string) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    emit.current(next);
  };

  return (
    <div className="service-search-field relative flex min-w-0 items-center">
      <Search aria-hidden className="pointer-events-none absolute left-3 size-4 text-faint" />
      <input
        ref={(node) => {
          input.current = node;
        }}
        type="search"
        value={draft}
        placeholder="姓名、学号、日期或岗位"
        aria-label="搜索登记记录"
        autoComplete="off"
        className="h-10 w-full rounded-control border border-line bg-surface-raised pl-9 pr-8 font-ui text-secondary text-ink placeholder:text-faint hover:border-line-hover focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring"
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          if (!composing.current) schedule(next);
        }}
        onCompositionStart={() => {
          composing.current = true;
          if (timer.current !== null) window.clearTimeout(timer.current);
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          schedule(event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !composing.current) commit(event.currentTarget.value);
        }}
      />
      {draft ? (
        <Button
          variant="ghost"
          size="sm"
          className="absolute right-1 size-7 px-0"
          aria-label="清除搜索"
          onClick={() => {
            setDraft('');
            commit('');
            input.current?.focus();
          }}
        >
          <X aria-hidden className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  登记凭证 —— 受权二进制端点，必须走 requestBlob，不能裸 URL（registry-api.ts:130）。
 *  原生 :69 是裸 <img src>；失败态按房屋契约补齐（原生只有破图）。
 * ------------------------------------------------------------------ */

function RegistryCertificate({ rowId }: { rowId: string }): ReactElement {
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const { blob } = await readRegistryCertificate(rowId);
    return URL.createObjectURL(blob);
  }, [rowId]);
  const { data, error, loading, loaded, reload } = useAsyncRegion<string>({ load });

  useEffect(() => {
    if (!data) return;
    return () => URL.revokeObjectURL(data);
  }, [data]);

  if (loading && !loaded) return <SkeletonRows count={1} />;
  if (error || failed || !data) {
    return (
      <div className="stack-2">
        <Notice tone="warning">凭证暂时无法加载，请重试。</Notice>
        <Button
          onClick={() => {
            setFailed(false);
            void reload();
          }}
        >
          重新加载凭证
        </Button>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- objectURL 来自受权二进制端点，next/image 会改写 URL 并丢失鉴权语义
    <img className="service-evidence" src={data} alt="登记凭证" onError={() => setFailed(true)} />
  );
}

export function ActivityRegistryDetail({ row, sequence, onDirectorySync, actionsNode }: RegistryDetailProps): ReactElement {
  const eventId = row.id;
  const { notify } = useFlash();
  const { setLeaveGuard, superAdmin } = useActivityWorkspace();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  const download = useRosterDownload();
  const changeDrawer = useActivityChangeDrawer();
  const adminDrawer = useAdminInformationDrawer({ openChangeRequest: changeDrawer.open });
  const actor = currentActor();

  /* --- 详情载荷：唯一权威读取器 readActivityDetail（§6.6 #10） --------------- */
  const loadDetail = useCallback(({ fresh }: { fresh: boolean }) => readActivityDetail(eventId, { fresh }), [eventId]);
  const { data: detailData, error: detailError, refreshError: detailRefreshError, loaded: detailLoaded, reload: reloadDetail } =
    useAsyncRegion<ActivityDetailPayload>({ load: loadDetail });

  /* --- /registry：原生 :53 恒为 fresh:true ---------------------------------- */
  const loadRegistry = useCallback(() => readRegistry(eventId, { fresh: true }), [eventId]);
  const {
    data: registryData,
    error: registryError,
    refreshError: registryRefreshError,
    loading: registryLoading,
    loaded: registryLoaded,
    started: registryStarted,
    reload: reloadRegistry,
    ensureLoaded: ensureRegistryLoaded,
  } = useAsyncRegion<RegistryPayload>({ load: loadRegistry, lazy: true });

  /* --- 壳层视图状态（原生 :15 的外层闭包变量） ------------------------------- */
  const [task, setTask] = useState<StageTask>('records');
  const [batch, setBatch] = useState(false);
  const [statusFilter, setStatusFilter] = useState<RegistryFilter>('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [busy, setBusy] = useState(false);

  /* --- reasonDialog（:42-46） ------------------------------------------------ */
  const [reasonRequest, setReasonRequest] = useState<ReasonRequest | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonBusy, setReasonBusy] = useState(false);
  const [reasonController, setReasonController] = useState<OverlayController | null>(null);
  const reasonField = useRef<FieldHandle | null>(null);

  /* --- 只读预览：活动信息（:47）/ 登记凭证（:69） ---------------------------- */
  const [informationOpen, setInformationOpen] = useState(false);
  const [certificateRow, setCertificateRow] = useState<RegistryRow | null>(null);

  const busyRef = useRef(false);
  const reasonBusyRef = useRef(false);
  /** 当前挂载的子工作区句柄；records tab 时为 null（原生 sub=null）。 */
  const subRef = useRef<WorkspaceBusyHandle | null>(null);

  // 守卫的 isBusy 必须读 ref：Surface 的 close effect 先跑，父组件更新闭包的 effect 后跑，
  // 读 state 会拿到上一次提交的 busy=true 而永久拒绝关闭（NOTES §11.30 同款陷阱）。
  const reasonGuard = useDrawerDraft(reasonController, { isBusy: () => reasonBusyRef.current });

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  // 详情只在 selection/sequence 变化时重取；目录刷新不 bump sequence（D-2）。
  // 原生 load({fresh:true}) 重挂整个壳层，视图状态回到初始，这里逐字复刻。
  const loadKey = `${eventId}:${sequence}`;
  const lastLoadKey = useRef(loadKey);
  useEffect(() => {
    if (lastLoadKey.current === loadKey) return;
    lastLoadKey.current = loadKey;
    setTask('records');
    setBatch(false);
    setStatusFilter('');
    setSelected(new Set());
    setSearchTerm('');
    void reloadDetail();
    if (registryStarted) void reloadRegistry();
  }, [loadKey, reloadDetail, reloadRegistry, registryStarted]);

  // 原生调用方先等详情载荷再构造壳层、再拉 /registry；lazy + ensureLoaded 复刻同一顺序。
  useEffect(() => {
    if (detailLoaded) ensureRegistryLoaded();
  }, [detailLoaded, ensureRegistryLoaded]);

  /* --- 离开守卫：聚合口径逐字照原生 :83（参考 detail.tsx:127-135） ------------
   * setLeaveGuard 是单槽 last-write-wins（use-activity-workspace.ts:690）。父级 detail.tsx:127
   * 也装一个守卫（读 draft 专用 dirty，对 registry 恒 inert），且父 passive effect 晚于子执行，
   * 挂载时会覆盖本守卫。子工作区只在 task!=='records' 时挂载并可能持有未保存编辑，故把 effect
   * 键到 task：每次阶段切换（挂载的子工作区变化）重新认领槽位；父 effect deps 稳定不再重跑，
   * 本守卫此后常驻。records tab 无子工作区（subRef=null），父 inert 守卫与本守卫等价。 */
  useEffect(() => {
    setLeaveGuard({
      hasUnsaved: () => subRef.current?.hasUnsaved?.() || false,
      canLeave: async () => {
        const unsaved = subRef.current?.hasUnsaved?.() || false;
        return !unsaved || confirmAction({ title: '放弃未保存的修改？', confirmLabel: '放弃修改' });
      },
    });
    return () => setLeaveGuard(null);
  }, [setLeaveGuard, task]);

  /* --- D-2：写后先重读自己的详情（fresh），再刷目录；不新增同义回调 ----------- */
  const afterWrite = useCallback(async () => {
    await reloadDetail();
    await reloadRegistry();
    // 原生 onChanged=load({fresh:true}) 重挂壳层会清空选择集；tab/batch/historyOnly 保留
    // （React 增量架构不重挂分支，见交接说明）。
    setSelected(new Set());
    onDirectorySync();
  }, [reloadDetail, reloadRegistry, onDirectorySync]);

  /** reportError（core/toast.js:141）：AbortError 静默，离线换标题。 */
  const reportFailure = (error: unknown, fallbackTitle: string) => {
    const failure = error as ApiError | null;
    if (failure?.name === 'AbortError') return;
    notify({
      tone: 'error',
      title: failure?.isOffline ? '网络连接中断' : fallbackTitle,
      message: failure?.message || '请稍后重试，或联系平台管理员。',
    });
  };

  /* --- 详情未就绪 / 失败：原生调用方 :319-321 的同款门槛 ---------------------- */
  const event: ServiceEvent | undefined = detailData?.events.find((item) => item._id === eventId) ?? row.event;
  if (detailError) {
    return <ErrorState title="登记总表加载失败" error={detailError} onRetry={() => void reloadDetail()} />;
  }
  if (!detailData || !event) {
    return <Notice tone="neutral">正在加载登记总表…</Notice>;
  }

  const config = activityConfig(event);
  const component = config.special?.type === 'component-donation';
  const open = registryOpenStatus(event['状态']);

  /* --- tab 切换（:30-41 逐字守卫；:28-29 高亮 quirk） ------------------------ */
  const effectiveTask = (id: StageTask): StageTask => (id === 'checkins' && component ? 'hours' : id);
  const highlighted = effectiveTask(task);

  const switchTask = async (next: StageTask) => {
    if (
      busyRef.current ||
      subRef.current?.isSaving?.() ||
      (subRef.current?.hasUnsaved?.() && !(await confirmAction({ title: '放弃未保存的修改？', confirmLabel: '放弃修改' })))
    ) {
      return;
    }
    setTask(next);
    if (next === 'records') {
      // 原生 renderRecords 重建 searchField（搜索词归零）并重新拉取。
      setSearchTerm('');
      void reloadRegistry();
    }
  };

  /* --- reasonDialog ---------------------------------------------------------- */
  const openReason = (title: string, action: (reason: string) => Promise<unknown>, preset = '', hint = '') => {
    setReasonText(preset);
    setReasonRequest({ title, hint, preset, action });
  };

  const commitReason = async () => {
    if (reasonBusyRef.current || !reasonRequest) return;
    const control = reasonField.current?.control;
    if (!control?.reportValidity() || !reasonText.trim()) return;
    reasonBusyRef.current = true;
    busyRef.current = true;
    setReasonBusy(true);
    setBusy(true);
    try {
      await reasonRequest.action(reasonText.trim());
      // 成功分支先落 busy 再 close（原生 :44 saving=false → drawer.close() → onChanged()）。
      reasonBusyRef.current = false;
      setReasonBusy(false);
      reasonGuard?.markSaved();
      setReasonRequest(null);
      await afterWrite();
    } catch (error) {
      reportFailure(error, '操作结果需核对，请刷新查看');
    } finally {
      reasonBusyRef.current = false;
      busyRef.current = false;
      setReasonBusy(false);
      setBusy(false);
    }
  };

  /* --- records 视图（renderRecords :52-81） ---------------------------------- */
  const rows = registryData?.rows ?? [];
  const people = new Set(rows.map((item) => item.studentId)).size;
  const pending = rows.filter((item) => item.registry?.state === 'pending').length;
  const history = rows.filter((item) => !item.registry).length;
  const stateCounts = rows.reduce<Record<Exclude<RegistryFilter, ''>, number>>(
    (counts, item) => {
      counts[registryState(item)] += 1;
      return counts;
    },
    { pending: 0, verified: 0, returned: 0, history: 0 },
  );
  const term = searchTerm.trim();
  const matches = (item: RegistryRow) =>
    [item.name, item.studentId, item.date, item.position, item.registry?.location].join(' ').includes(term);
  const visible = rows.filter((item) => matches(item) && (!statusFilter || registryState(item) === statusFilter));
  // targets()（:61）：单行与批量共用同一判定，revision 守卫与审计轨迹一致（:62 注释）。
  const targetRows = rows.filter((item) => selected.has(item._id) && item.registry?.state === 'pending');
  const headers = [
    ...(batch ? ['选择'] : []),
    '服务日期',
    ...(!component ? ['服务时间', '岗位'] : []),
    '姓名',
    '学号',
    '部门',
    '邮箱',
    '校区',
    ...(component ? ['献血量'] : []),
    '状态',
    '操作',
  ];

  const toggleRow = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  const decideRow = (target: RegistryRow, decision: 'verify' | 'return') => {
    const preset =
      decision === 'verify'
        ? target.registry?.photoId
          ? component
            ? '献血证与登记信息一致，核验通过'
            : '服务登记与签到凭证一致，核验通过'
          : '历史仅日期记录，确认服务已完成'
        : '';
    openReason(
      `${decision === 'verify' ? '核验' : '退回'} ${target.name} 的登记（${target.date}）`,
      (reason) =>
        decideRegistry(eventId, {
          items: [{ id: target._id, revision: target.registry?.revision ?? 0 }],
          decision,
          reason,
        }),
      preset,
    );
  };

  const openBatchDecision = (decision: 'verify' | 'return') => {
    const items = targetRows.map((item) => ({ id: item._id, revision: item.registry?.revision ?? 0 }));
    openReason(
      decision === 'verify' ? (component ? '核验献血证并提交时长初审' : '确认所选服务登记') : '退回所选登记',
      (reason) => decideRegistry(eventId, { items, decision, reason }),
    );
  };

  const selectPending = () => {
    const next = new Set(selected);
    for (const item of rows) {
      if (item.registry?.state === 'pending' && matches(item)) next.add(item._id);
    }
    setSelected(next);
  };

  const toggleBatch = () => {
    // 原生 :73：翻转 batch、清空选择、重新跑整个 renderRecords（重取 + 搜索框重建）。
    setBatch(!batch);
    setSelected(new Set());
    setSearchTerm('');
    void reloadRegistry();
  };

  const exportRegistry = async (signal: AbortSignal) => {
    try {
      const { blob } = await downloadRegistryExport(eventId, signal);
      download(blob, `${textOf(event['活动名称'])}登记记录.xlsx`);
    } catch (error) {
      if (!signal.aborted) reportFailure(error, '导出失败');
    }
  };

  const tabs: SpecialTab<StageTask>[] = [
    { key: 'records', label: '登记记录', icon: Inbox, count: open ? pending : 0 },
    ...(component ? [] : [{ key: 'checkins' as const, label: '历史签到与初审', icon: Camera }]),
    { key: 'hours', label: '终审与导出', icon: Check },
  ];
  const filterItems = [
    { value: '', label: '全部', badge: String(rows.length) },
    { value: 'pending', label: '待核验', badge: String(stateCounts.pending) },
    { value: 'verified', label: '已核验', badge: String(stateCounts.verified) },
    ...(stateCounts.returned ? [{ value: 'returned', label: '已退回', badge: String(stateCounts.returned) }] : []),
    ...(history ? [{ value: 'history', label: '历史记录', badge: String(history) }] : []),
  ];

  return (
    <div className="activity-legacy-workspace special-registry-workspace special-workspace">
      <SpecialWorkspaceHeader
        kind="长期登记项目"
        meta={[event['活动地区'], event['地点']].filter(Boolean).join(' · ') || undefined}
        status={open ? '登记开放' : '已归档'}
        statusTone={open ? 'success' : 'neutral'}
        className="registry-workspace-head"
        stateClassName="registry-workspace-head__state"
      />

      <SpecialTaskBar
        ariaLabel="登记项目阶段"
        className="registry-stage-nav"
        tabs={tabs}
        active={highlighted}
        onSelect={(next) => void switchTask(next)}
        actions={
          <>
            <Button variant="ghost" size="sm" icon={Eye} onClick={() => setInformationOpen(true)}>
              查看活动信息
            </Button>
            {superAdmin ? (
              <Button variant="ghost" size="sm" icon={Pencil} onClick={() => adminDrawer.open(event, () => void afterWrite())}>
                修改活动信息
              </Button>
            ) : null}
            {open ? (
              <Button
                variant="ghost"
                size="sm"
                icon={Lock}
                onClick={() =>
                  openReason(
                    '归档本项目登记？',
                    (reason) => endRegistry(eventId, reason),
                    '',
                    '归档后停止接受新的登记，已有登记记录、时长与导出的 Excel 全部保留，可随时查看和下载。',
                  )
                }
              >
                归档项目
              </Button>
            ) : null}
            {actionsNode}
          </>
        }
      />

      {open && pending ? (
        <SpecialTodo
          items={[`登记待核验 ${pending} 条`]}
          shortcuts={[
            {
              key: 'pending',
              label: `核验登记（${pending}）`,
              onClick: () => {
                void switchTask('records').then(() => setStatusFilter('pending'));
              },
            },
          ]}
        />
      ) : null}

      <div className="activity-registration-content stack-3 registry-stage-content special-stage-content">
        {task === 'records' ? (
          <>
            {registryLoading && !registryLoaded ? <Notice tone="neutral">正在读取登记记录…</Notice> : null}
            {registryData ? (
              <>
                {open ? null : <Notice tone="neutral">本项目已归档：登记记录、时长与 Excel 导出长期保留，可随时下载。</Notice>}
                <div className="registry-workspace-summary special-metrics" aria-label="登记记录概览">
                  <div className="registry-workspace-summary__item special-metrics__item">
                    <span>登记人数</span>
                    <strong>{people}<small>人</small></strong>
                  </div>
                  <div className="registry-workspace-summary__item special-metrics__item">
                    <span>登记记录</span>
                    <strong>{rows.length}<small>条</small></strong>
                  </div>
                  <div className="registry-workspace-summary__item special-metrics__item" data-tone={pending ? 'warning' : undefined}>
                    <span>待核验</span>
                    <strong>{pending}<small>条</small></strong>
                  </div>
                  {history ? (
                    <div className="registry-workspace-summary__item special-metrics__item">
                      <span>历史记录</span>
                      <strong>{history}<small>条</small></strong>
                    </div>
                  ) : null}
                </div>
                <div className="registry-records-tools special-toolbar">
                  <div className="registry-records-tools__primary special-toolbar__row">
                    <RegistrySearch value={searchTerm} onChange={setSearchTerm} />
                    <span className="flex-1" />
                    <Button variant="secondary" size="sm" icon={List} aria-pressed={batch} onClick={toggleBatch}>
                      {batch ? '退出批量操作' : '批量操作'}
                    </Button>
                    <DownloadButton variant="secondary" size="sm" icon={Download} onDownload={exportRegistry}>
                      导出当前项目
                    </DownloadButton>
                  </div>
                  <div className="special-toolbar__filters">
                    <span className="special-toolbar__label t-caption">状态</span>
                    <div className="special-toolbar__scroll">
                      <Segmented
                        role="radiogroup"
                        ariaLabel="登记状态"
                        className="special-status-filter"
                        items={filterItems}
                        value={statusFilter}
                        onChange={(value) => setStatusFilter(value as RegistryFilter)}
                      />
                    </div>
                  </div>
                  {batch ? (
                    <div className="registry-records-tools__decisions special-decisionbar">
                      <span className="special-decisionbar__status t-caption" role="status" aria-live="polite">
                        {`已选 ${targetRows.length} 条待核验登记`}
                      </span>
                      <Button variant="ghost" size="sm" icon={Check} onClick={selectPending}>
                        全选当前待核验
                      </Button>
                      <span className="flex-1" />
                      <Button size="sm" icon={ChevronLeft} disabled={busy || !targetRows.length} onClick={() => openBatchDecision('return')}>
                        退回所选
                      </Button>
                      <Button variant="primary" size="sm" icon={Check} disabled={busy || !targetRows.length} onClick={() => openBatchDecision('verify')}>
                        核验通过所选
                      </Button>
                    </div>
                  ) : null}
                </div>
                <p className="special-hint t-caption">
                  {component
                    ? history
                      ? `其中 ${history} 条为此前基于签到的历史记录，时长已入账，标记为「历史记录」，无需再核验；凭证核验通过仅生成待终审的时长记录。`
                      : '凭证核验通过仅生成待终审的时长记录，不会自动入账。'
                    : '凭证核验通过后生成待终审时长；旧的仅日期记录仍可通过历史签到与初审处理。'}
                </p>
                <div className="activity-registration-table registry-table special-table" data-mobile-cards="true">
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          {headers.map((text) => (
                            <th key={text}>{text}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map((item) => {
                          const actions: ReactNode[] = [];
                          if (item.registry?.state === 'pending') {
                            actions.push(
                              <Button key="verify" size="sm" variant="primary" disabled={busy} onClick={() => decideRow(item, 'verify')}>
                                核验
                              </Button>,
                            );
                            actions.push(
                              <Button key="return" size="sm" disabled={busy} onClick={() => decideRow(item, 'return')}>
                                退回
                              </Button>,
                            );
                          }
                          if (item.registry?.photoId) {
                            actions.push(
                              <Button key="certificate" size="sm" variant="ghost" icon={Eye} onClick={() => setCertificateRow(item)}>
                                查看凭证
                              </Button>,
                            );
                          }
                          if (!actions.length) {
                            actions.push(
                              <span key="none" className="t-caption t-muted">
                                —
                              </span>,
                            );
                          }
                          return (
                            <tr key={item._id}>
                              {batch ? (
                                <td data-label="选择">
                                  <Checkbox
                                    label={<span className="sr-only">{`选择 ${item.name}`}</span>}
                                    checked={selected.has(item._id)}
                                    disabled={item.registry?.state !== 'pending'}
                                    onCheckedChange={(checked) => toggleRow(item._id, checked === true)}
                                  />
                                </td>
                              ) : null}
                              <td data-label="日期">{item.date}</td>
                              {component ? null : <td data-label="时间">{item.registry?.start ? `${item.registry.start}–${item.registry.end}` : item.time || '—'}</td>}
                              {component ? null : <td data-label="地点">{item.registry?.location || item.position || '—'}</td>}
                              <td data-label="姓名" data-summary="true">{item.name}</td>
                              <td data-label="学号">{item.studentId}</td>
                              <td data-label="院系">{item.department}</td>
                              <td data-label="邮箱" title={item.email}>{item.email}</td>
                              <td data-label="校区">{item.campus}</td>
                              {component ? <td data-label="捐献量">{item.registry?.quantity}</td> : null}
                              <td data-label="状态">
                                <Badge tone={REGISTRY_STATE_TONE[registryState(item)]}>{REGISTRY_STATE_LABEL[registryState(item)]}</Badge>
                              </td>
                              <td data-label="操作">
                                <div className="special-row-actions">{actions}</div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      {/* 原生 :71 把空 tbody 作为 <table> 的兄弟塞进 wrapper div（replaceChildren）。
                          React 对 div>tbody 会报 validateDOMNesting，故移入 table 内；
                          colspan 近似表达式与文案按 quirk #4 逐字保留，不“修正”列数。 */}
                      {visible.length ? null : (
                        <tbody>
                          <tr>
                            <td colSpan={(batch ? 1 : 0) + (component ? 9 : 10)} className="registry-empty">
                              {statusFilter === 'history' ? '暂无历史记录' : statusFilter ? `暂无${REGISTRY_STATE_LABEL[statusFilter]}的登记` : '暂无登记记录'}
                            </td>
                          </tr>
                        </tbody>
                      )}
                    </table>
                  </div>
                </div>
              </>
            ) : null}
            {registryError ? <ErrorState title="登记记录读取失败" error={registryError} onRetry={() => void reloadRegistry()} /> : null}
            {registryRefreshError ? <ErrorState title="登记记录刷新失败" error={registryRefreshError} onRetry={() => void reloadRegistry()} /> : null}
          </>
        ) : task === 'hours' || component ? (
          // D-7：直接挂 HoursEmbed 并传 initialFilter="all"；不传 bloodBoard（§6.6 #5）。
          <ActivityHoursEmbed
            ref={(handle) => {
              subRef.current = handle;
            }}
            event={event}
            actor={actor}
            superAdmin={superAdmin}
            initialFilter="all"
            onSaved={afterWrite}
          />
        ) : (
          <ActivityServiceRecords
            ref={(handle) => {
              subRef.current = handle;
            }}
            kind="checkins"
            event={event}
            events={detailData.events}
            registrations={detailData.registrations}
            ledger={detailData.ledger ?? []}
            actor={actor}
            superAdmin={superAdmin}
            onSaved={afterWrite}
          />
        )}
      </div>

      {detailRefreshError ? <ErrorState title="登记总表刷新失败" error={detailRefreshError} onRetry={() => void reloadDetail()} /> : null}

      {/* reasonDialog（:42-46）：可编辑表单 → Drawer（窄屏 Sheet）。 */}
      <Surface
        open={reasonRequest !== null}
        title={reasonRequest?.title ?? ''}
        width={480}
        onOpenChange={(open_) => {
          if (!open_) setReasonRequest(null);
        }}
        onController={setReasonController}
        footer={
          <>
            <Button variant="ghost" onClick={() => void reasonController?.close()}>
              取消
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={reasonBusy} disabled={reasonBusy} onClick={() => void commitReason()}>
              确认
            </Button>
          </>
        }
      >
        <div className="stack-3">
          {reasonRequest?.hint ? <Notice tone="neutral">{reasonRequest.hint}</Notice> : null}
          <Field
            ref={reasonField}
            label="处理说明"
            name="registryReason"
            multiline
            required
            maxLength={REGISTRY_REASON_MAX}
            disabled={reasonBusy}
            value={reasonText}
            onInput={(change) => setReasonText(change.target.value)}
          />
        </div>
      </Surface>

      {/* 活动信息（:47）：临时只读预览 → Modal（房屋浮层选型）。 */}
      <Modal open={informationOpen} title="活动信息" width={480} onOpenChange={setInformationOpen}>
        <DefinitionList
          items={[
            ['名称', textOf(event['活动名称'])],
            ['类别', '排班专项'],
            ['活动时间', '长期，直至管理员手动结束'],
            ['地点', textOf(event['地点'])],
            ['说明', textOf(event['通知草稿'])],
          ]}
        />
      </Modal>

      {/* 登记凭证（:69）：临时只读预览 → Modal。 */}
      <Modal
        open={certificateRow !== null}
        title={`${certificateRow?.name ?? ''} · 登记凭证`}
        width={560}
        onOpenChange={(open_) => {
          if (!open_) setCertificateRow(null);
        }}
      >
        {certificateRow ? <RegistryCertificate rowId={certificateRow._id} /> : null}
      </Modal>
    </div>
  );
}