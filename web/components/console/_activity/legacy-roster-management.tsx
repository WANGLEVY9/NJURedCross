'use client';

/**
 * 报名管理（11 栏）—— 原生 `console/pages/activity-management.js:85-449`
 * （`rosterPanel`）的逐字 parity 移植。分支 7（历史活动工作区）专用，
 * 与 `legacy-roster.tsx`（8 栏历史名单）是**两张不同的表**，不要合并。
 *
 * 保留的原生判定与 quirk（按主代理裁定，不独立「改进」）：
 *  - `:96` 的 `filters.status` 兜底发生在 **rows 构造之后**：没有任何待筛选行时
 *    初始 tab 落到「全部」，而不是「待确认」。
 *  - `:112-115` 邮件文案：`rosterDraft` 行显示「暂定 · 未通知」且
 *    `data-status="draft"`；非 processed 行恒为「邮件未发送」；缺状态 → loading。
 *  - `:118-120` `++mailSequence` 竞态守卫在 **成功与失败两条路径**上都判定；
 *    失败时把每个 processed 行标成 `unknown`，绝不推断成失败（§5.2/§5.3）。
 *  - `:124` `retryButton.hidden = sent === states.length`（全送达才隐藏）。
 *  - `:164` 投递收尾：`failedCount || unknown.length` → warning 双段文案，
 *    否则 success；`finally` 里**总是** `await refresh()`。
 *  - `:279-281` batch-decide 的错误被**内层 try/catch 吞掉**，response 留 null，
 *    整批降级 unknown —— 中断的回执无法确定哪些草稿已保存。
 *  - `:299` `refreshed = await refresh() !== false`；刷新失败只加一条 warning，
 *    不丢弃已收到的回执。
 *  - `:217-226` 报名失败抽屉只有在 `succeeded === ids.length && unknown === 0`
 *    时才 release + close，否则置 `needsReconciliation`，重复提交被 warning 挡住。
 *  - `:412` 行内「发布此结果并通知」用 `review.drafts[id]` 的 decision/reason。
 *  - `:423` 操作栏顺序：[批准录取?, 更多资料, details(处理选项 → 发布此结果并通知?,
 *    撤销暂定/调整结果?)]。原生把「更多资料」从 `actions` 里 **move** 出来
 *    （`actions.firstChild`），所以它只出现一次；`actions` 空时整个 details 不渲染。
 *  - `:405` 分组排序：两边都是 number 才数值比较，否则 `localeCompare('zh-CN')`；
 *    序号跨组连续（`:404,:418`）。
 *  - `:406` 分组标题 markup 里写死 colspan:11，但 `:426` 的 `columns.apply()`
 *    （roster-columns.js:13）随后把它改成**可见栏目数**；这里直接用可见数。
 *  - `:246` `推荐录取 ${event['容量']} 人` 直接插值，容量缺失时原生就是
 *    "undefined"；这里照抄，不额外兜底。
 *
 * React 等价改写（见 /tmp/handoff-d2.md）：
 *  - `viewState` / `savedState` 不在冻结 props 里 → 恒 null，`tools.hidden` 恒真
 *    初值、选择集不从会话恢复。`getViewState` / `dispose` 不移植。
 *  - 原生每次 `onChanged` 重建整个面板；这里不重挂，所以「构造期决定」的初值
 *    （status 兜底）在数据签名变化且用户没手动切过 tab 时重算一次。
 *  - 原生 `selected` 是可变 Set，行内「批准录取」先 clear/add 再同步读；这里用
 *    `selectedRef` 同步镜像 + state 渲染，避免闭包读到旧选择集。
 *  - D-6：`records.style.minHeight` 的滚动钳制改成 `--roster-min-height`
 *    （`setCssVars`，CSP 安全），消费规则写在 /tmp/activity-css-d2.md。
 *  - `runWithLoading(control,…)` 的「只转被点的那个按钮」用 `busyControl` 标记 +
 *    Button 的 `loading` 表达，不用 async onClick 的自动 busy（那会让确认弹窗
 *    期间也转圈，原生不会）。
 */
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  canDecideRegistration,
  filterRoster,
  hasRegistrationResult,
  selectedPendingIds,
  selectedResultIds,
} from '@njuredcross/shared/activity-management';
import { registrationCapacity } from '@njuredcross/shared/activity-registration';
import { createPositionLabels } from '@njuredcross/shared/position-labels';
import { registrationCapabilities } from '@njuredcross/shared/registration-capabilities';
import { registrationParticipant, type ParticipantProfile } from '@njuredcross/shared/registration-profile';
import { rosterReview, rosterRow } from '@njuredcross/shared/roster-review';
import { useFlash } from '@/components/console/flash';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { Panel } from '@/components/ui/panel';
import { type ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { setCssVars } from '@/lib/use-css-vars';
import { DefinitionList } from './activity-bits';
import { BatchLeaveButton, LeaveReviewActions, canReviewLeave, leaveStatus } from './leave-review';
import {
  deliverRoster,
  drainRosterNotifications,
  readEventMailStatus,
  reopenRoster,
  resetRegistrationDecision,
  type RosterDeliveryAction,
} from './legacy-api';
import { RegistrationDownloadButton } from './registration-download';
import {
  decideRegistrations,
  decideLeave,
  rosterTokenOf,
  textOf,
  type BatchDecidePayload,
  type ParticipantRow,
  type RegistrationRow,
} from './roster-api';
import { ROSTER_COLUMN_HINT, ROSTER_COLUMN_PICKER_LABEL, ROSTER_COLUMN_RESET_LABEL, useRosterColumns } from './roster-columns';
import { summarizeRosterDraftResult, type BatchSummary } from './roster-batch-result';
import { SuccessMailDrawer } from './success-mail-drawer';
import type { LegacyRosterManagementProps } from './workspace-legacy-model';

/* ------------------------------------------------------------------ *
 *  常量（全部逐字来自原生）
 * ------------------------------------------------------------------ */

const ROSTER_COLUMNS = ['序号', '选择', '姓名', '学号', '部门', '岗位 / 日期', '校区', '急救证', '核心成员', '报名结果 / 邮件', '操作'];

const TABS: readonly (readonly [string, string])[] = [
  ['待筛选', '待确认'],
  ['success', '报名成功'],
  ['未入选', '报名失败'],
  ['', '全部'],
];

const ORDER_OPTIONS = [
  { value: 'asc', label: '最早报名优先' },
  { value: 'desc', label: '最新报名优先' },
  { value: 'name', label: '按姓名排列' },
  { value: 'student', label: '按学号排列' },
];

const CERTIFICATE_OPTIONS = [
  { value: '', label: '全部证书情况' },
  { value: 'yes', label: '有急救证书' },
  { value: 'no', label: '无急救证书' },
  { value: 'unknown', label: '未提供' },
];

const CORE_OPTIONS = [
  { value: '', label: '全部成员情况' },
  { value: 'yes', label: '是' },
  { value: 'no', label: '否' },
  { value: 'unknown', label: '未提供' },
];

const LEAVE_OPTIONS = [
  { value: '', label: '全部请假状态' },
  { value: 'none', label: '未申请请假' },
  { value: '待审批', label: '待审批' },
  { value: '已批准', label: '已批准' },
  { value: '已驳回', label: '已驳回' },
];

const REJECT_PRESETS = ['名额已满', '不符合报名要求', '时间不匹配', '其他原因'];

const MAIL_TEXT: Record<string, string> = {
  sent: '邮件已发送',
  failed: '邮件发送失败',
  not_sent: '邮件未发送',
  unknown: '邮件状态暂不可用',
  loading: '邮件状态加载中',
};

const FAILURE_HINT = '请稍后重试，或联系平台管理员。';
const NO_DIRECTORY: readonly ParticipantRow[] = [];

/** 原生 :21。 */
function statusLabel(value: unknown): string {
  return ({ yes: '是', no: '否', unknown: '未提供' } as Record<string, string>)[textOf(value)] || '未提供';
}

function failureFlash(error: unknown, title: string) {
  return {
    tone: 'error' as const,
    title: (error as ApiError)?.isOffline ? '网络连接中断' : title,
    message: (error as Error)?.message || FAILURE_HINT,
  };
}

function strings(values: readonly unknown[]): string[] {
  return [...new Set(values.map((value) => textOf(value)).filter(Boolean))];
}

/* ------------------------------------------------------------------ *
 *  行投影
 * ------------------------------------------------------------------ */

/**
 * `rosterRow` 叠加草稿后再挂 participant（原生 :93）。基于房屋 `RegistrationRow`
 * 以便直接喂给 `leaveStatus` / `LeaveReviewActions`；补 `是否报名成功` 让它同时
 * 满足 shared `RosterRow` 的约束（`filterRoster` / `selectedPendingIds`）。
 */
interface ManagedRow extends RegistrationRow {
  participant: ParticipantProfile;
  rosterDraft?: boolean;
  是否报名成功?: string;
}

interface FilterState {
  search: string;
  campus: string[];
  certificate: string;
  core: string;
  status: string;
  position: string;
  date: string;
  leave: string;
  order: string;
}

type FieldFilterName = 'certificate' | 'core' | 'position' | 'date' | 'leave';

interface MailState {
  status: string;
  sentAt?: string;
}

/** 原生 :112-115 的三态文案 + title。 */
function mailLabelOf(row: ManagedRow, states: ReadonlyMap<string, MailState>): { text: string; status: string; title: string } {
  if (row.rosterDraft) {
    return {
      text: hasRegistrationResult(row) ? (row.rosterDraft ? '暂定 · 未通知' : '已公布结果') : '',
      status: 'draft',
      title: '',
    };
  }
  const state = hasRegistrationResult(row) ? states.get(row._id) : { status: 'not_sent' };
  const status = state?.status || 'loading';
  return {
    text: MAIL_TEXT[status] ?? '',
    status,
    title:
      status === 'sent'
        ? `邮件已交给邮件服务发送${state?.sentAt ? ` · ${new Date(state.sentAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}` : ''}`
        : '',
  };
}

/** `batch-decide` 回执里的投递投影（冻结类型把 result 收成 Record）。 */
interface DecideResult {
  mail?: { remaining?: boolean; failedCount?: number; unknown?: string[] };
  mailPending?: boolean;
}

interface ApplyResult {
  decision: 'confirm' | 'reject' | 'reset';
  summary: BatchSummary;
  mailNeedsAttention: boolean;
  refreshed: boolean;
}

/* ------------------------------------------------------------------ *
 *  面板
 * ------------------------------------------------------------------ */

export function LegacyRosterManagement({
  event,
  registrations,
  refresh,
  directory = NO_DIRECTORY,
  directoryError = false,
  events,
  selectWeeks,
}: LegacyRosterManagementProps): ReactElement {
  const { notify } = useFlash();

  const capabilities = registrationCapabilities(event);
  const regional = useMemo(() => {
    // 原生 :87 —— 配置解析失败不授予任何新行为。
    try {
      return (JSON.parse(textOf(event['报名页配置']) || '{}') as { approval?: { mode?: string } }).approval?.mode === 'workspace-regional';
    } catch {
      return false;
    }
  }, [event]);

  const review = rosterReview(event);
  const finalized = review?.phase === 'final';
  const committing = review?.phase === 'publishing';
  const status = textOf(event['状态']);
  const editing = !finalized && !committing && status === '报名中';

  const rows = useMemo<ManagedRow[]>(
    () =>
      registrations.map(
        (registration) =>
          ({
            ...rosterRow(event, registration),
            participant: registrationParticipant(
              registration,
              (directory.find((profile) => profile.accountId === registration['账号ID']) ?? {}) as ParticipantProfile,
            ),
          }) as ManagedRow,
      ),
    [event, registrations, directory],
  );

  const positions = useMemo(
    () => createPositionLabels({ event, events: events ?? [event], registrations }),
    [event, events, registrations],
  );

  const columns = useRosterColumns({ columns: ROSTER_COLUMNS, key: `registration-${event._id}`, defaultHidden: ['部门'] });

  const eligible = (row: ManagedRow) => editing && canDecideRegistration(row);
  const adjustable = (row: ManagedRow) =>
    editing &&
    row['请假状态'] !== '待审批' &&
    !row['签到照片ID'] &&
    !row['签到行ID'] &&
    ['待筛选', '已确认', '未入选'].includes(textOf(row['报名状态']));

  /* ---- 筛选 ---- */

  const hasPending = rows.some((row) => row['报名状态'] === '待筛选');
  const initialStatus = finalized || !hasPending ? '' : '待筛选';
  const [filters, setFilters] = useState<FilterState>(() => ({
    search: '',
    campus: [],
    certificate: '',
    core: '',
    status: initialStatus,
    position: '',
    date: '',
    leave: '',
    order: 'asc',
  }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const statusTouched = useRef(false);
  const rosterSignature = rows.map((row) => `${row._id}:${textOf(row['报名状态'])}`).join('|');
  const previousSignature = useRef(rosterSignature);
  // 原生每次 onChanged 重建面板并重算 :96 的兜底；这里只在用户没手动切过 tab 时重算。
  useEffect(() => {
    if (previousSignature.current === rosterSignature) return;
    previousSignature.current = rosterSignature;
    if (statusTouched.current) return;
    setFilters((current) => (current.status === initialStatus ? current : { ...current, status: initialStatus }));
  }, [rosterSignature, initialStatus]);

  const visible = useMemo(() => {
    // filterRoster 只区分 desc；name/student 先按 asc 取回再本地重排（原生 :387）。
    const list = filterRoster(rows, { ...filters, order: filters.order === 'desc' ? 'desc' : 'asc' });
    if (filters.order === 'name' || filters.order === 'student') {
      const key = filters.order === 'name' ? '姓名' : '学号';
      list.sort((a, b) => textOf(a[key]).localeCompare(textOf(b[key]), 'zh-CN'));
    }
    return list;
  }, [rows, filters]);

  const selectable = visible.filter(adjustable);
  const campusOptions = ['', ...strings(rows.map((row) => row.participant.campus)).sort()];
  const positionOptions = [{ value: '', label: '全部岗位' }, ...strings(rows.map((row) => row['岗位'])).map((value) => ({ value, label: value }))];
  const dateOptions = [{ value: '', label: '全部日期' }, ...strings(rows.map((row) => row['报名日期'])).sort().map((value) => ({ value, label: value }))];

  const fieldFilters: readonly { name: FieldFilterName; label: string; options: { value: string; label: string }[] }[] = [
    { name: 'certificate', label: '急救证书', options: CERTIFICATE_OPTIONS },
    { name: 'core', label: '红会核心成员', options: CORE_OPTIONS },
    { name: 'position', label: '岗位', options: positionOptions },
    { name: 'date', label: '报名日期', options: dateOptions },
    { name: 'leave', label: '请假状态', options: LEAVE_OPTIONS },
  ];

  /* ---- 选择集（ref 同步镜像，供回调读到最新值） ---- */

  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const selectedRef = useRef(selected);
  const commitSelection = (next: ReadonlySet<string>) => {
    selectedRef.current = next;
    setSelected(next);
  };
  const clearSelection = () => commitSelection(new Set());

  const selectedCount = selectable.filter((row) => selected.has(row._id)).length;
  const pendingIds = selectedPendingIds(rows, selected);
  const resultCount = selectedResultIds(rows, selected).length;
  const selectAllChecked = selectable.length > 0 && selectedCount === selectable.length;
  const selectAllIndeterminate = selectedCount > 0 && selectedCount < selectable.length;

  const setFilter = (name: keyof FilterState, value: string) => {
    setFilters((current) => ({ ...current, [name]: value }));
    clearSelection();
  };
  const selectCampus = (campus: string) => {
    setFilters((current) => ({
      ...current,
      campus: campus
        ? current.campus.includes(campus)
          ? current.campus.filter((value) => value !== campus)
          : [...current.campus, campus]
        : [],
    }));
    clearSelection();
  };

  const activeFieldFilters = fieldFilters.filter((entry) => filters[entry.name]);
  const chipCount = filters.campus.length + activeFieldFilters.length;

  /* ---- 邮件状态 ---- */

  const [mailStates, setMailStates] = useState<ReadonlyMap<string, MailState>>(() => new Map());
  const [mailProgress, setMailProgress] = useState('');
  const [retryHidden, setRetryHidden] = useState(false);
  const [retryLabel, setRetryLabel] = useState('继续发送通知');
  const [mailEpoch, setMailEpoch] = useState(0);
  const mailSequence = useRef(0);
  const processedKey = rows.filter(hasRegistrationResult).map((row) => row._id).join('|');

  useEffect(() => {
    const ids = processedKey ? processedKey.split('|') : [];
    const sequence = ++mailSequence.current;
    const seed = () => {
      const next = new Map<string, MailState>();
      for (const id of ids) next.set(id, { status: 'unknown' });
      return next;
    };
    const publish = (next: ReadonlyMap<string, MailState>) => {
      setMailStates(next);
      const states = ids.map((id) => next.get(id)?.status || 'unknown');
      const sent = states.filter((value) => value === 'sent').length;
      const failed = states.filter((value) => value === 'failed').length;
      const unknown = states.filter((value) => value === 'unknown').length;
      setMailProgress(`邮件已发送 ${sent} / ${states.length} 人${failed ? ` · 失败 ${failed} 人` : ''}${unknown ? ` · ${unknown} 人状态待核对` : ''}`);
      setRetryHidden(sent === states.length);
      setRetryLabel(failed ? `重试 ${failed} 封失败邮件` : unknown ? '核对邮件状态' : '继续发送通知');
    };
    const run = async () => {
      try {
        const response = await readEventMailStatus(event._id);
        if (sequence !== mailSequence.current) return;
        const next = seed();
        for (const item of response.items ?? []) next.set(item.id, item);
        publish(next);
      } catch {
        if (sequence !== mailSequence.current) return;
        publish(seed());
      }
    };
    void run();
  }, [event._id, processedKey, mailEpoch]);

  /* ---- 滚动钳制（D-6，原生 :380-386） ---- */

  const recordsRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const records = recordsRef.current;
    if (!records?.isConnected) return;
    let scroller: HTMLElement | null = records.parentElement;
    while (scroller && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    const viewportHeight = scroller?.clientHeight || window.innerHeight;
    const viewportBottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
    const height = Math.max(0, Math.min(viewportHeight, viewportBottom - records.getBoundingClientRect().top));
    setCssVars(records, { 'roster-min-height': `${height}px` });
  });

  /* ---- 写路径 ---- */

  const [delivering, setDelivering] = useState(false);
  const applyingRef = useRef(false);
  const [busyControl, setBusyControl] = useState<string | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const [profileRow, setProfileRow] = useState<ManagedRow | null>(null);
  const [mailEditorOpen, setMailEditorOpen] = useState(false);

  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  });

  const reloadMail = () => setMailEpoch((value) => value + 1);

  /** 原生 deliver :158-169。三个控件一起禁用，收尾总是刷新。 */
  const deliver = async (action: RosterDeliveryAction, retry = false) => {
    setDelivering(true);
    try {
      let response = await deliverRoster(event._id, action, { token: rosterTokenOf(event), retry });
      for (;;) {
        const result = response.result;
        setMailProgress(`通知进度：已发送 ${result.delivered} / ${result.total} 人，失败 ${result.failedCount} 人`);
        if (!result.remaining) {
          if (result.failedCount || result.unknown.length) {
            notify({ tone: 'warning', title: '结果已保存，部分通知需要处理', message: '可重试失败邮件；状态待核对的邮件不会自动重发。' });
          } else {
            notify({ tone: 'success', title: '结果已保存，通知处理已完成' });
          }
          break;
        }
        response = await drainRosterNotifications(event._id);
      }
    } catch (error) {
      notify(failureFlash(error, '提交或通知未完成，刷新后可继续'));
    } finally {
      // 原生 finally 里直接 await refresh()；这里额外兜住宿主刷新抛错，
      // 否则控件会永久停在禁用态（原生靠重挂恢复）。
      try {
        await refresh();
      } catch {
        /* 刷新失败由宿主自己报告。 */
      }
      setDelivering(false);
      reloadMail();
    }
  };

  const reopen = async () => {
    if (
      !(await confirmAction({
        title: '重新调整名单？',
        description: '报名人暂时继续看到上一版结果。调整报名结果后直接通知，仅结果发生变化的人收到新通知。',
        confirmLabel: '进入调整',
      }))
    )
      return;
    try {
      await reopenRoster(event._id, rosterTokenOf(event));
      await refresh();
      reloadMail();
    } catch (error) {
      notify(failureFlash(error, '暂不能调整名单'));
    }
  };

  /**
   * 原生 apply :249-357。内层吞错 + 续投 + 逐条回执 + 结果抽屉。
   * `decision` 含 'reset'：原生 :412 会把 reset 草稿也交给同一条 immediate 发布
   * 路径（`shared/roster-review.js:49` 的草稿映射含 `reset:'待筛选'`），
   * `decideRegistrations` 的联合已据此收口，三种结果共用同一端点。
   */
  const apply = async (
    ids: string[],
    decision: 'confirm' | 'reject' | 'reset',
    reason: string,
    control: string,
    close: (summary: BatchSummary) => void = () => {},
  ) => {
    if (applyingRef.current) {
      notify({ tone: 'info', title: '正在保存报名结果，请等待' });
      return;
    }
    const submitted = ids.map((id) => ({ id, name: textOf(rowsRef.current.find((row) => row._id === id)?.['姓名']) || id }));
    applyingRef.current = true;
    setBusyControl(control);
    try {
      let response: BatchDecidePayload | null = null;
      try {
        const body = { ids, decision, reason, token: rosterTokenOf(event), immediate: true };
        response = await decideRegistrations(event._id, body);
      } catch {
        // An interrupted response cannot establish which drafts were saved.
      }

      const result = (response?.result ?? null) as DecideResult | null;
      let mail = result?.mail;
      let mailPending = Boolean(result?.mailPending);
      if (mail?.remaining) {
        try {
          while (mail?.remaining) {
            const next = await drainRosterNotifications(event._id);
            mail = next.result;
          }
        } catch {
          mailPending = true;
        }
      }

      const summary = summarizeRosterDraftResult(submitted, response);
      const nextSelected = new Set(selectedRef.current);
      for (const item of summary.items) if (item.status === 'succeeded') nextSelected.delete(item.id);
      commitSelection(nextSelected);

      let refreshed = false;
      try {
        const outcome: unknown = await refresh();
        refreshed = outcome !== false;
      } catch {
        // Keep the received acknowledgement even if list refresh fails.
      }

      close(summary);
      setApplyResult({
        decision,
        summary,
        mailNeedsAttention: Boolean(mailPending || mail?.failedCount || mail?.unknown?.length),
        refreshed,
      });
      reloadMail();
    } catch (error) {
      notify(failureFlash(error, '处理结果展示未完成，请刷新名单核对'));
    } finally {
      applyingRef.current = false;
      setBusyControl(null);
    }
  };

  /** 原生 revoke :375-377 —— decision:'reset'，不发邮件。 */
  const revoke = async (row: ManagedRow) => {
    try {
      await resetRegistrationDecision(event._id, [row._id], rosterTokenOf(event));
      notify({ tone: 'success', title: '已退回待确认，未发送邮件' });
      await refresh();
      reloadMail();
    } catch (error) {
      notify(failureFlash(error, '撤销未完成'));
    }
  };

  /* ---- 报名失败抽屉 ---- */

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectIds, setRejectIds] = useState<string[]>([]);
  const [rejectPreset, setRejectPreset] = useState(REJECT_PRESETS[0]);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectSaving, setRejectSaving] = useState(false);
  const [needsReconciliation, setNeedsReconciliation] = useState(false);
  const [rejectController, setRejectController] = useState<OverlayController | null>(null);
  const rejectBusyRef = useRef(false);
  const rejectGuard = useDrawerDraft(rejectController, {
    readExtraState: () => [rejectPreset, rejectNote],
    isBusy: () => rejectBusyRef.current || applyingRef.current,
  });

  const decide = async (decision: 'confirm' | 'reject', control: string) => {
    const ids = selectedPendingIds(rowsRef.current, selectedRef.current);
    if (!ids.length) {
      notify({ tone: 'warning', title: '请先选择待确认报名' });
      return;
    }
    if (decision === 'reject') {
      setRejectIds(ids);
      setRejectPreset(REJECT_PRESETS[0]);
      setRejectNote(regional ? '很遗憾的通知您，您报名的活动已满' : '');
      setNeedsReconciliation(false);
      setRejectOpen(true);
      return;
    }
    const count = rowsRef.current.filter((row) => ['已确认', '已签到'].includes(textOf(row['报名状态']))).length;
    const capacity = event['容量'];
    if (
      !(await confirmAction({
        title: `批准录取 ${ids.length} 人？`,
        description: `批准后立即发送成功邮件。本次录取 ${ids.length} 人，完成后共录取 ${count + ids.length} 人，推荐录取 ${capacity} 人。${count + ids.length > Number(capacity) ? '本次将使用弹性名额。' : ''}`,
        confirmLabel: '批准并发送成功邮件',
      }))
    )
      return;
    await apply(ids, decision, '', control);
  };

  const confirmReject = async () => {
    if (rejectBusyRef.current || applyingRef.current) return;
    if (needsReconciliation) {
      notify({
        tone: 'warning',
        title: '请先核对最新名单',
        message: '本次结果尚未全部确认，不能直接重复提交。补充说明仍保留在此表单中。',
      });
      return;
    }
    const reason = regional ? rejectNote.trim() : [rejectPreset, rejectNote.trim()].filter(Boolean).join('：');
    if (!reason || reason.length > 500) {
      notify({ tone: 'warning', title: '处理说明不能超过500字' });
      return;
    }
    rejectBusyRef.current = true;
    setRejectSaving(true);
    try {
      await apply(rejectIds, 'reject', reason, 'reject-confirm', (summary) => {
        if (summary.succeeded === rejectIds.length && summary.unknown === 0) {
          rejectGuard?.release();
          setRejectOpen(false);
        } else {
          setNeedsReconciliation(true);
        }
      });
    } finally {
      rejectBusyRef.current = false;
      setRejectSaving(false);
    }
  };

  /* ---- 分组（原生 :402-405） ---- */

  const grouped = useMemo(() => {
    const groups = new Map<string | number, ManagedRow[]>();
    for (const row of visible) {
      const key = positions.entryFor(row)?.number || textOf(row['岗位']) || '不限岗位';
      const bucket = groups.get(key);
      if (bucket) bucket.push(row);
      else groups.set(key, [row]);
    }
    return [...groups].sort(([a], [b]) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'zh-CN')));
  }, [visible, positions]);

  const confirmed = rows.filter((row) => ['已确认', '已签到'].includes(textOf(row['报名状态']))).length;
  const capacityState = registrationCapacity(event, registrations);
  const hasDraft = rows.some((row) => row.rosterDraft);
  const leaveEnabled = !committing && canReviewLeave(event);

  /* ---- 单元格 ---- */

  const cell = (label: string, children: ReactNode): ReactElement | null =>
    columns.isVisible(label) ? (
      <td key={label} data-label={label} data-roster-column={label}>
        {children}
      </td>
    ) : null;

  // 序号跨组连续（原生 :404,:418）。
  const numberOf = new Map<string, number>();
  let counter = 0;
  for (const [, group] of grouped) for (const row of group) numberOf.set(row._id, ++counter);

  const personActions = (row: ManagedRow): ReactElement => {
    const draft = review?.drafts?.[row._id];
    const publishable = adjustable(row) && Boolean(row.rosterDraft) && Boolean(draft);
    const revocable = adjustable(row) && hasRegistrationResult(row);
    return (
      <div className="row-2 row-wrap">
        {eligible(row) ? (
          <Button
            variant="primary"
            size="sm"
            loading={busyControl === `row-confirm:${row._id}`}
            onClick={() => {
              commitSelection(new Set([row._id]));
              void decide('confirm', `row-confirm:${row._id}`);
            }}
          >
            批准录取
          </Button>
        ) : null}
        <Button size="sm" onClick={() => setProfileRow(row)}>
          更多资料
        </Button>
        {publishable || revocable ? (
          <details className="roster-more">
            <summary>处理选项</summary>
            <div className="row-2 row-wrap">
              {publishable && draft ? (
                <Button
                  size="sm"
                  loading={busyControl === `publish:${row._id}`}
                  onClick={() => {
                    void apply([row._id], draft.decision, draft.reason || '', `publish:${row._id}`);
                  }}
                >
                  发布此结果并通知
                </Button>
              ) : null}
              {revocable ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    void revoke(row);
                  }}
                >
                  {row.rosterDraft ? '撤销暂定' : '调整结果'}
                </Button>
              ) : null}
            </div>
          </details>
        ) : null}
      </div>
    );
  };

  const profileItems = (row: ManagedRow): [string, ReactNode][] => {
    const p = row.participant;
    return [
      ['姓名', textOf(row['姓名'])],
      ['学号', textOf(row['学号'])],
      ['校区', textOf(p.campus) || '未提供'],
      ['院系', textOf(p.department) || textOf(row['院系']) || '未提供'],
      ['年级', textOf(p.grade) || '未提供'],
      ['性别', textOf(p.gender) || '未提供'],
      ['邮箱', textOf(p.email) || textOf(row['邮箱'])],
      ['手机号', textOf(p.phone) || '未提供'],
      ['微信', textOf(p.wechat) || '未提供'],
      ['QQ', textOf(p.qq) || '未提供'],
      ['急救证书', textOf(p.certificate) || statusLabel(p.certificateStatus)],
      ['红会核心成员', statusLabel(p.coreMemberStatus)],
      ['岗位', textOf(row['岗位']) || '不限岗位'],
      ['请假状态', textOf(row['请假状态']) || '无'],
      ['请假原因', textOf(row['请假原因']) || '无'],
      ['活动类别', row['活动类型'] ? textOf(row['活动类别']) || '未分类' : '未分类'],
      ['活动地区', textOf(row['地区']) || '未提供'],
      ['备注', textOf(row['备注']) || '无'],
      ['注意事项', textOf(row['注意事项']) || '无'],
      ['资料来源', textOf(row['资料来源']) || '历史报名资料'],
      ['关联状态', textOf(row['关联状态']) || '待完善'],
    ];
  };

  /* ---- 渲染 ---- */

  return (
    <Panel title="报名管理" description={finalized ? '报名结果与通知状态分开显示。' : ''}>
      <div className="activity-roster" data-editing={String(editing)}>
        <div className="activity-roster-actions">
          {capabilities.exportRegistration ? <RegistrationDownloadButton event={event} selectWeeks={selectWeeks} /> : null}
          {capabilities.batchLeave ? (
            <BatchLeaveButton getRows={() => (canReviewLeave(event) && !committing ? [...registrations] : [])} refresh={refresh} />
          ) : null}
          {regional && capacityState.full ? <Badge tone="warning">报名中 · 报名已满</Badge> : null}
          <Button onClick={() => setMailEditorOpen(true)}>{review?.confirmedAt ? '查看成功邮件' : '编辑成功邮件（可选）'}</Button>
        </div>
        {hasDraft ? <Notice tone="info">有历史暂存结果尚未公布。可逐条发布并通知，或撤销暂定后重新处理；不会自动批量发送。</Notice> : null}
        <div className="activity-roster-summary">
          <span>{`推荐录取 ${event['容量']} 人`}</span>
          <strong>{`已录取 ${confirmed} 人`}</strong>
        </div>
        {directoryError ? <Notice tone="warning">志愿者资料暂未加载成功，请刷新重试。未提供的证书和成员身份不会被视为“否”。</Notice> : null}

        <div className="activity-roster-finalize">
          <p className="t-caption">报名结果提交后直接公布并发送邮件通知；发送失败可单独重试，不会重复发送成功邮件。</p>
          <div className="row-2 row-wrap">
            {/* Button 的 inline-flex 会吃掉 hidden 属性，所以按房屋口径条件渲染。 */}
            {retryHidden ? null : (
              <Button
                disabled={delivering}
                onClick={() => {
                  void deliver('notify-results', true);
                }}
              >
                {retryLabel}
              </Button>
            )}
            {finalized ? (
              <Button variant="ghost" disabled={delivering || status !== '报名中'} onClick={() => void reopen()}>
                修改已确认名单
              </Button>
            ) : committing ? (
              <Button variant="primary" disabled={delivering} onClick={() => void deliver('finalize-roster')}>
                继续处理未完成的提交
              </Button>
            ) : null}
          </div>
          <p className="t-caption" aria-live="polite">
            {mailProgress}
          </p>
        </div>

        <div className="activity-roster-tabs" role="group" aria-label="报名状态">
          {TABS.map(([value, label]) => (
            <Button
              key={value || 'all'}
              aria-pressed={filters.status === value}
              onClick={() => {
                statusTouched.current = true;
                setFilters((current) => ({ ...current, status: value }));
                clearSelection();
              }}
            >
              {`${label} ${filterRoster(rows, { status: value }).length}`}
            </Button>
          ))}
        </div>

        <div className="activity-roster-search">
          <Field
            label="搜索报名"
            labelHidden
            name="rosterSearch"
            placeholder="搜索姓名或学号"
            value={filters.search}
            onInput={(change) => setFilter('search', change.target.value)}
          />
          <Button
            aria-expanded={filtersOpen}
            aria-controls={`roster-filters-${event._id}`}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            {chipCount ? `筛选 · ${chipCount}` : '筛选'}
          </Button>
          <details className="relative ml-auto flex-none">
            <summary className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'cursor-pointer list-none [&::-webkit-details-marker]:hidden')}>
              {ROSTER_COLUMN_PICKER_LABEL}
            </summary>
            <div className="absolute right-0 top-[calc(100%+6px)] z-[25] w-60 max-w-[calc(100vw-40px)] rounded-lg border border-line bg-surface-raised p-3 shadow-e1">
              <div className="grid grid-cols-2 gap-2.5">
                {ROSTER_COLUMNS.map((name) => (
                  <Checkbox key={name} label={name} checked={columns.isVisible(name)} onCheckedChange={(checked) => columns.toggle(name, checked === true)} />
                ))}
              </div>
              <p className="t-caption t-muted mt-3">{ROSTER_COLUMN_HINT}</p>
              <Button variant="ghost" size="sm" className="mt-2" onClick={columns.reset}>
                {ROSTER_COLUMN_RESET_LABEL}
              </Button>
            </div>
          </details>
        </div>

        <div className="activity-roster-filters" id={`roster-filters-${event._id}`} hidden={!filtersOpen}>
          <fieldset className="activity-campus-filter">
            <legend className="t-label text-ink-secondary">校区（可多选）</legend>
            <div className="activity-campus-options">
              {campusOptions.map((campus) => (
                <Button
                  key={campus || 'all'}
                  size="sm"
                  aria-pressed={campus ? filters.campus.includes(campus) : !filters.campus.length}
                  onClick={() => selectCampus(campus)}
                >
                  {campus || '全部校区'}
                </Button>
              ))}
            </div>
          </fieldset>
          {fieldFilters.map((entry) => (
            <Field
              key={entry.name}
              label={entry.label}
              name={`roster-${entry.name}`}
              options={entry.options}
              value={filters[entry.name]}
              onInput={(change) => setFilter(entry.name, change.target.value)}
            />
          ))}
        </div>

        <div className="activity-roster-chips" aria-label="已选筛选条件" hidden={!chipCount}>
          {filters.campus.map((campus) => (
            <Button key={campus} size="sm" aria-label={`清除${campus}筛选`} onClick={() => selectCampus(campus)}>
              {`校区：${campus} ×`}
            </Button>
          ))}
          {activeFieldFilters.map((entry) => (
            <Button
              key={entry.name}
              size="sm"
              aria-label={`清除${entry.label}筛选`}
              onClick={() => setFilter(entry.name, '')}
            >
              {`${entry.label}：${entry.options.find((option) => option.value === filters[entry.name])?.label ?? filters[entry.name]} ×`}
            </Button>
          ))}
        </div>

        <div className="activity-roster-selection">
          <div className="row-2 row-wrap">
            {editing ? (
              <Checkbox
                label="全选当前结果"
                checked={selectAllIndeterminate ? 'indeterminate' : selectAllChecked}
                disabled={!selectable.length}
                onCheckedChange={(checked) => {
                  const next = new Set(selectedRef.current);
                  for (const row of selectable) {
                    if (checked === true) next.add(row._id);
                    else next.delete(row._id);
                  }
                  commitSelection(next);
                }}
              />
            ) : null}
            {editing && filters.status === '' ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const next = new Set<string>();
                  for (const row of selectable) if (eligible(row)) next.add(row._id);
                  commitSelection(next);
                }}
              >
                仅选待确认
              </Button>
            ) : null}
            <span className="t-caption">{`显示 ${visible.length} 人`}</span>
          </div>
          <Field
            label="排序"
            name="rosterOrder"
            options={ORDER_OPTIONS}
            value={filters.order}
            onInput={(change) => setFilters((current) => ({ ...current, order: change.target.value }))}
          />
        </div>

        <div className="activity-roster-records" ref={recordsRef}>
          {visible.length ? (
            <table className="activity-roster-table activity-roster-table--grouped" aria-label="报名名单">
              <thead>
                <tr>
                  {ROSTER_COLUMNS.filter(columns.isVisible).map((label) => (
                    <th key={label} scope="col" data-roster-column={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              {grouped.map(([key, group]) => {
                const first = group[0];
                return (
                  <tbody key={String(key)}>
                    <tr className="activity-roster-group">
                      <th scope="rowgroup" colSpan={Math.max(1, columns.visible.length)} data-roster-group="true">
                        {`${positions.labelFor(first)} · ${textOf(first['岗位']) || '整体报名'} · ${group.length} 人`}
                      </th>
                    </tr>
                    {group.map((row) => {
                      const p = row.participant;
                      const leavePending = row['请假状态'] === '待审批';
                      const label = ['待审批', '已批准'].includes(textOf(row['请假状态']))
                        ? leaveStatus(row)
                        : row['报名状态'] === '未入选'
                          ? row.rosterDraft
                            ? '拟不录取'
                            : '报名失败'
                          : row['报名状态'] === '已确认'
                            ? row.rosterDraft
                              ? '拟录取'
                              : '报名成功'
                            : row['报名状态'] === '待筛选'
                              ? '待确认'
                              : textOf(row['报名状态']);
                      // 原生 'danger' → 房屋 BadgeTone 只有 'error'。
                      const tone: BadgeTone =
                        label === '请假待审批'
                          ? 'error'
                          : row['报名状态'] === '待筛选'
                            ? 'warning'
                            : row.rosterDraft
                              ? 'neutral'
                              : ['报名成功', '已签到'].includes(label)
                                ? 'success'
                                : label === '报名失败'
                                  ? 'error'
                                  : 'warning';
                      const mail = mailLabelOf(row, mailStates);
                      const created = row['创建时间']
                        ? new Date(textOf(row['创建时间'])).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
                        : '未记录';
                      const selectableRow = selectable.includes(row);
                      return (
                        <tr
                          key={row._id}
                          className="activity-person"
                          data-registration-id={row._id}
                          data-selected={selectableRow ? String(selected.has(row._id)) : undefined}
                        >
                          {columns.isVisible('序号') ? (
                            <td data-roster-column="序号" data-label="序号">
                              {String(numberOf.get(row._id) ?? 0)}
                            </td>
                          ) : null}
                          {columns.isVisible('选择') ? (
                            <td className="activity-person-check" data-roster-column="选择">
                              {selectableRow ? (
                                <Checkbox
                                  label=""
                                  aria-label={`选择 ${textOf(row['姓名'])}`}
                                  checked={selected.has(row._id)}
                                  onCheckedChange={(checked) => {
                                    const next = new Set(selectedRef.current);
                                    if (checked === true) next.add(row._id);
                                    else next.delete(row._id);
                                    commitSelection(next);
                                  }}
                                />
                              ) : null}
                            </td>
                          ) : null}
                          {columns.isVisible('姓名') ? (
                            <td
                              className="activity-person-name"
                              data-roster-column="姓名"
                              title={`报名时间：${created} · 来源：${textOf(row['报名类型']) || textOf(row['资料来源']) || '未记录'}`}
                            >
                              <strong>{textOf(row['姓名'])}</strong>
                            </td>
                          ) : null}
                          {cell('学号', textOf(row['学号']) || '未提供')}
                          {cell('部门', textOf(row['部门']) || textOf(p.organizationDepartment) || textOf(p.division) || '未提供')}
                          {cell(
                            '岗位 / 日期',
                            <>
                              <span>{positions.labelFor(row)}</span>
                              <small>{[textOf(row['报名日期']), textOf(row['报名时段'])].filter(Boolean).join(' ')}</small>
                            </>,
                          )}
                          {cell('校区', textOf(p.campus) || '未提供')}
                          {cell('急救证', statusLabel(p.certificateStatus))}
                          {cell('核心成员', statusLabel(p.coreMemberStatus))}
                          {columns.isVisible('报名结果 / 邮件') ? (
                            <td className="activity-person-result-cell" data-roster-column="报名结果 / 邮件">
                              <div className="activity-person-result">
                                <Badge tone={tone}>{label}</Badge>
                                <span className="activity-mail-status" data-status={mail.status} aria-live="polite" title={mail.title}>
                                  {mail.text}
                                </span>
                              </div>
                              {row['请假原因'] ? <span className="activity-person-note">{textOf(row['请假原因'])}</span> : null}
                              {row['处理说明'] ? <span className="activity-person-note">{textOf(row['处理说明'])}</span> : null}
                            </td>
                          ) : null}
                          {columns.isVisible('操作') ? (
                            <td className="activity-person-actions" data-roster-column="操作">
                              {leavePending ? (
                                <LeaveReviewActions
                                  row={row}
                                  enabled={leaveEnabled}
                                  decide={(id, approved, reason) => decideLeave(id, approved, reason)}
                                  refresh={refresh}
                                />
                              ) : (
                                personActions(row)
                              )}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          ) : (
            <EmptyState title="没有符合条件的报名" description="调整筛选条件后重试。" />
          )}
        </div>

        <div className="activity-batch-actions" aria-label="批量操作" hidden={!selectedCount}>
          <div className="row-between row-wrap">
            <span className="t-caption" aria-live="polite">
              {`已选 ${selectedCount} 人 · 待确认 ${pendingIds.length} · 已有结果 ${resultCount}`}
            </span>
            <Button size="sm" variant="ghost" onClick={clearSelection}>
              取消选择
            </Button>
          </div>
          <div className="row-2 row-wrap">
            <Button
              variant="primary"
              disabled={!pendingIds.length}
              loading={busyControl === 'approve'}
              onClick={() => {
                void decide('confirm', 'approve');
              }}
            >
              批准录取并通知
            </Button>
            <Button
              disabled={!pendingIds.length}
              loading={busyControl === 'reject'}
              onClick={() => {
                void decide('reject', 'reject');
              }}
            >
              批量报名失败并通知
            </Button>
          </div>
        </div>
      </div>

      <SuccessMailDrawer
        open={mailEditorOpen}
        event={event}
        refresh={async () => {
          await refresh();
        }}
        onOpenChange={setMailEditorOpen}
      />

      <Drawer
        open={Boolean(profileRow)}
        title={`志愿者资料 · ${textOf(profileRow?.['姓名'])}`}
        onOpenChange={(open) => {
          if (!open) setProfileRow(null);
        }}
      >
        {profileRow ? <DefinitionList items={profileItems(profileRow)} /> : null}
      </Drawer>

      <Drawer
        open={rejectOpen}
        title="报名失败"
        description="确认后公布报名失败结果并发送邮件通知。"
        onOpenChange={setRejectOpen}
        onController={setRejectController}
        footer={
          <Button variant="primary" loading={rejectSaving} onClick={() => void confirmReject()}>
            {`确认 ${rejectIds.length} 人报名失败并通知`}
          </Button>
        }
      >
        {regional ? null : (
          <Field
            label="失败原因"
            name="rejectPreset"
            options={REJECT_PRESETS.map((value) => ({ value, label: value }))}
            value={rejectPreset}
            onInput={(change) => setRejectPreset(change.target.value)}
          />
        )}
        <Field
          label={regional ? '失败原因' : '补充说明'}
          name="rejectNote"
          multiline
          rows={4}
          maxLength={500}
          value={rejectNote}
          onInput={(change) => setRejectNote(change.target.value)}
        />
      </Drawer>

      <Drawer
        open={Boolean(applyResult)}
        title="报名处理结果"
        description={applyResult?.decision === 'confirm' ? '录取结果与通知' : '报名失败结果与通知'}
        width={640}
        onOpenChange={(open) => {
          if (!open) setApplyResult(null);
        }}
        footer={
          <Button variant="primary" onClick={() => setApplyResult(null)}>
            完成
          </Button>
        }
      >
        {applyResult ? (
          <>
            <DefinitionList
              items={[
                ['本次提交', `${applyResult.summary.items.length} 人`],
                ['处理成功', `${applyResult.summary.succeeded} 人`],
                ['待核对', `${applyResult.summary.unknown} 人`],
              ]}
            />
            <Notice tone="info">
              {applyResult.decision === 'confirm'
                ? applyResult.mailNeedsAttention
                  ? '录取已保存，部分邮件需要在名单中核对或重试。'
                  : '录取已保存并触发成功邮件发送，请在名单中查看送达服务状态。'
                : '报名失败结果已保存并触发邮件通知，请在名单中核对发送状态。'}
            </Notice>
            {applyResult.summary.unknown ? <Notice tone="warning">部分结果不明确，请先核对最新名单，再决定是否重试。</Notice> : null}
            {!applyResult.refreshed ? <Notice tone="warning">名单刷新失败，请重新刷新核对。</Notice> : null}
            <div className="stack-4">
              {applyResult.summary.items.map((item) => (
                <Panel key={item.id} title={item.name}>
                  <div className="stack-3">
                    <Badge tone={item.status === 'succeeded' ? 'success' : 'warning'}>{item.status === 'succeeded' ? '已保存' : '待核对'}</Badge>
                    <p className="t-secondary">{item.message}</p>
                  </div>
                </Panel>
              ))}
            </div>
          </>
        ) : null}
      </Drawer>
    </Panel>
  );
}