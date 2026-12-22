'use client';

/**
 * 分支 4：报名名单工作区（切片 C 独占）—— 原生 activity-registration-workspace.js
 *
 * 触发条件（SPEC §2.3）：`stage==='报名中'` 且 `config.approval.mode==='workspace-regional'`
 * 且 `!scheduledSession`。
 *
 * 相对原生的三处必修：
 *  - §5.1：原生 `fresh()` 每处理一条报名就重取整份 detail、重建整张表、清空选择。
 *    这里写成功后**就地更新受影响行**（DataTable 以 `_id` 为 key 增量复用 DOM），
 *    选择集保留、只剔除不再符合条件的 id；整份 reload 只留给显式刷新与 selection/sequence 变化。
 *  - §5.2：名单加载失败 → `ErrorState` + 重试（原生只有一条 warning notice）；
 *    邮件状态读失败**保留「不推断」语义**：受影响行显式渲染「发送结果待确认」，
 *    区域上方给一条可重试 Notice，绝不留白、绝不推断成已发送/未发送。
 *  - §5.4：报名失败原因、请假审批、批量请假审批都是**可编辑表单**，原生用 openModal
 *    承载属违规，这里改声明式 Drawer（窄屏自动 Sheet）并装 `useDrawerDraft`。
 *    「再次通知 · 收件核验」是只读预览 + 不可逆发送确认，保留 Modal。
 *
 * §5.3 的 uncertain 语义逐字保留：写失败先置 uncertain 阻断后续写，再尝试权威刷新；
 * 只有刷新成功且全部目标行已达成目标状态才算成功，否则继续阻断。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { CheckCheck, SlidersHorizontal } from 'lucide-react';
import { registrationCapabilities } from '@njuredcross/shared/registration-capabilities';
import { registrationCapacity } from '@njuredcross/shared/activity-registration';
import { canReviewActivityLeave } from '@njuredcross/shared/activity-responsibility';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { ReloadAction, useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Modal, Sheet, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonRows } from '@/components/ui/skeleton';
import { getSessionState } from '@/lib/api';
import { tableStateOptions } from '@/lib/table-state';
import type { ActivityDetailProps, CatalogEvent } from './workspace-model';
import { useInformationPreview } from './information-detail';
import {
  approvalAccessOf,
  batchRegistrations,
  closeRegistration,
  decideLeave,
  decideRegistrations,
  downloadRegistrationExport,
  previewNotifyResults,
  readActivityDetail,
  readMailStatusForEvents,
  rosterConfig,
  rosterTokenOf,
  sendNotifyResults,
  textOf,
  useRosterDownload,
  type ActivityDetailPayload,
  type MailStatusItem,
  type NotifyPreviewItem,
  type RegistrationRow,
} from './roster-api';

export interface RegistrationDetailProps extends ActivityDetailProps {
  /** 原生 moreActions(row)：详情工具条上的次级动作，由切片 B 注入。 */
  actionsNode?: ReactNode;
  /** 超管或已结束管理员编辑兜底（对齐原生 adminEditInformation）。 */
  canAdminEdit?: boolean;
  /** 活动信息修改（切片 B 的 live-information / 管理员信息抽屉）。 */
  onEditInformation?: (event: CatalogEvent, onSaved: () => void) => void;
  /** 只读信息预览（合规 Modal，SPEC §5.4 第四行）。 */
  onPreviewInformation?: (event: CatalogEvent) => void;
}

const STATUS_ITEMS = [
  { value: '', label: '全部状态' },
  { value: '待筛选', label: '待判定' },
  { value: '已确认', label: '报名成功' },
  { value: '未入选', label: '报名失败' },
  { value: '已请假', label: '已请假' },
  { value: '已取消', label: '已取消' },
  { value: 'leave-pending', label: '请假待审批' },
];

const DEFAULT_REJECT_REASON = '很遗憾的通知您，您报名的活动已满';
const CONFIRMED = ['已确认', '已签到'];
const RESULT_STATES = ['已确认', '已签到', '未入选'];
const MAIL_LABEL: Record<string, string> = { sent: '已发送', failed: '发送失败', not_sent: '未发送', unknown: '待确认' };
const LEAVE_LABEL: Record<string, string> = { 待审批: '请假待审批', 已批准: '请假已批准', 已驳回: '请假已驳回' };
const LEAVE_TONE: Record<string, 'error' | 'success' | 'neutral'> = { 待审批: 'error', 已批准: 'success', 已驳回: 'neutral' };

function leaveStatusOf(row: RegistrationRow): string {
  const status = row['请假状态'];
  return status ? (LEAVE_LABEL[status] ?? status) : '未请假';
}

/** 原生 :49：报名行归属场次，含 sourceActivityIds 归并；歧义（≠1 个匹配）返回 null。 */
function parentOf(events: readonly CatalogEvent[], row: RegistrationRow): CatalogEvent | null {
  const matches = events.filter((event) => {
    const config = rosterConfig(event);
    const sources = Array.isArray(config.sourceActivityIds) ? config.sourceActivityIds : [];
    return event['活动ID'] === row['活动ID'] || sources.includes(row['活动ID'] ?? '');
  });
  return matches.length === 1 ? matches[0] : null;
}

function departmentOf(row: RegistrationRow, participants: readonly { accountId?: string; organizationDepartment?: string }[]): string {
  return row['部门'] || participants.find((person) => person.accountId === row['账号ID'])?.organizationDepartment || '';
}

function positionLabel(event: CatalogEvent | null | undefined, index: number): string {
  return textOf(event?.['岗位']) || textOf(event?.['活动名称']) || `岗位 ${index + 1}`;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 班次秒级时段（12:00:00–16:00:00）压到分钟，日期补星期，供双行单元格使用。 */
function positionTimeOf(events: readonly CatalogEvent[], item: RegistrationRow): { position: string; meta: string } {
  const parent = parentOf(events, item);
  const date = String(item['报名日期'] || parent?.['报名日期'] || '');
  const parsed = new Date(`${date}T00:00:00+08:00`);
  const weekday = date && !Number.isNaN(parsed.getTime()) ? WEEKDAYS[parsed.getDay()] : '';
  const slot = String(item['报名时段'] || parent?.['报名时段'] || '').replace(/(\d{2}:\d{2}):00/g, '$1');
  return {
    position: textOf(parent?.['岗位']) || textOf(item['岗位']) || '—',
    meta: [date && `${date}${weekday ? ` ${weekday}` : ''}`, slot].filter(Boolean).join(' · '),
  };
}

interface NotifyBatch {
  eventId: string;
  ids: string[];
}

interface NotifyState {
  items: NotifyPreviewItem[];
  batches: NotifyBatch[];
}

export function RegistrationDetail({
  row,
  sequence,
  onDirectorySync,
  actionsNode,
  canAdminEdit = false,
  onEditInformation,
  onPreviewInformation,
}: RegistrationDetailProps): ReactElement {
  const eventId = row.id;
  const event = row.event;
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();
  const narrow = useMediaQuery('(max-width: 720px)');
  const download = useRosterDownload();
  const Surface = narrow ? Sheet : Drawer;
  const openInfoPreview = useInformationPreview(eventId, event);

  const load = useCallback(({ fresh }: { fresh: boolean }) => readActivityDetail(eventId, { fresh }), [eventId]);
  const { data, error, loading, loaded, refreshError, reload } = useAsyncRegion<ActivityDetailPayload>({ load });

  const [snapshot, setSnapshot] = useState<ActivityDetailPayload | null>(null);
  const [activePosition, setActivePosition] = useState('');
  const [statusValue, setStatusValue] = useState('');
  const [campus, setCampus] = useState('');
  const [department, setDepartment] = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>(['部门']);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [mailStatuses, setMailStatuses] = useState<Map<string, MailStatusItem>>(new Map());
  const [mailPending, setMailPending] = useState(false);

  const [rejectRows, setRejectRows] = useState<RegistrationRow[] | null>(null);
  const [rejectReason, setRejectReason] = useState(DEFAULT_REJECT_REASON);
  const [rejectBusy, setRejectBusy] = useState(false);
  const [rejectController, setRejectController] = useState<OverlayController | null>(null);

  const [leaveTarget, setLeaveTarget] = useState<{ row: RegistrationRow; approved: boolean } | null>(null);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveController, setLeaveController] = useState<OverlayController | null>(null);

  const [batchLeaveOpen, setBatchLeaveOpen] = useState(false);
  const [leaveSelected, setLeaveSelected] = useState<string[]>([]);
  const [leaveRange, setLeaveRange] = useState({ start: '1', end: '1' });
  const [leaveBatchReason, setLeaveBatchReason] = useState('');
  const [leaveBatchBusy, setLeaveBatchBusy] = useState(false);
  const [leaveBatchUncertain, setLeaveBatchUncertain] = useState(false);
  const [leaveBatchController, setLeaveBatchController] = useState<OverlayController | null>(null);

  const [notifyState, setNotifyState] = useState<NotifyState | null>(null);
  const [notifyResults, setNotifyResults] = useState<{ id: string; text: string }[]>([]);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const notifyRequestId = useRef('');

  const [reasonPreview, setReasonPreview] = useState<{ name: string; text: string } | null>(null);
  const [mailPreview, setMailPreview] = useState<string | null>(null);
  const [cutoffBlocked, setCutoffBlocked] = useState(false);

  const busyRef = useRef(false);
  const disposed = useRef(false);
  const mailSequence = useRef(0);
  const loadKey = `${eventId}:${sequence}`;
  const lastLoadKey = useRef(loadKey);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      mailSequence.current += 1;
    };
  }, []);

  // 详情只在 selection/sequence 变化或显式刷新时重取（§5.1：目录刷新不得连带重建详情）。
  useEffect(() => {
    if (lastLoadKey.current === loadKey) return;
    lastLoadKey.current = loadKey;
    void reload();
  }, [loadKey, reload]);

  useEffect(() => {
    if (data) setSnapshot(data);
  }, [data]);

  const events = useMemo(() => snapshot?.events ?? [], [snapshot]);
  const registrations = useMemo(() => snapshot?.registrations ?? [], [snapshot]);
  const participants = useMemo(() => snapshot?.participants ?? [], [snapshot]);

  const jobs = useMemo(() => events.filter((item) => rosterConfig(item).bookingMode !== 'grouped'), [events]);
  const current = useCallback(() => events.find((item) => item._id === eventId) ?? event, [events, eventId, event]);
  const manager = useCallback(
    () => approvalAccessOf(current()).canManageRegistration === true && current()?.['状态'] === '报名中',
    [current],
  );

  const rowsForPosition = useCallback(
    (id: string) => registrations.filter((item) => parentOf(events, item)?.['活动ID'] === id),
    [events, registrations],
  );
  const positionRows = useMemo(() => rowsForPosition(activePosition), [activePosition, rowsForPosition]);

  const eligible = useCallback(
    (item: RegistrationRow) => {
      const parent = parentOf(events, item);
      return (
        manager() &&
        parent?.['活动ID'] === item['活动ID'] &&
        approvalAccessOf(parent).canManageRegistration === true &&
        parent?.['状态'] === '报名中' &&
        item['报名状态'] === '待筛选' &&
        item['请假状态'] !== '待审批'
      );
    },
    [events, manager],
  );

  const eligibleIds = useMemo(() => new Set(registrations.filter(eligible).map((item) => item._id)), [registrations, eligible]);

  // 选择集保留，只剔除已不再满足条件的 id（§5.1）。
  useEffect(() => {
    setSelected((previous) => {
      const next = previous.filter((id) => eligibleIds.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [eligibleIds]);

  useEffect(() => {
    if (!jobs.some((item) => item['活动ID'] === activePosition)) setActivePosition(jobs[0]?.['活动ID'] ?? '');
  }, [activePosition, jobs]);

  const leaveCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of registrations) {
      if (item['请假状态'] !== '待审批') continue;
      const id = parentOf(events, item)?.['活动ID'];
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [events, registrations]);

  const visible = useMemo(() => {
    return positionRows.filter((item) => {
      if (statusValue === 'leave-pending') return item['请假状态'] === '待审批';
      if (statusValue === '已确认') return CONFIRMED.includes(item['报名状态'] ?? '');
      if (statusValue && item['报名状态'] !== statusValue) return false;
      if (campus && item['校区'] !== campus) return false;
      if (department && departmentOf(item, participants) !== department) return false;
      return true;
    });
  }, [campus, department, participants, positionRows, statusValue]);

  const campusOptions = useMemo(
    () => [...new Set(positionRows.map((item) => item['校区']).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'zh-CN')),
    [positionRows],
  );
  const departmentOptions = useMemo(
    () =>
      [...new Set(positionRows.map((item) => departmentOf(item, participants)).filter(Boolean))].sort((a, b) =>
        String(a).localeCompare(String(b), 'zh-CN'),
      ),
    [participants, positionRows],
  );

  const confirmedCount = positionRows.filter((item) => CONFIRMED.includes(item['报名状态'] ?? '')).length;
  const pendingCount = positionRows.filter((item) => item['报名状态'] === '待筛选').length;
  const full = jobs.some(
    (item) => item['活动ID'] === activePosition && item['状态'] === '报名中' && registrationCapacity(item, positionRows).full,
  );
  const pendingRows = useMemo(() => registrations.filter(eligible), [registrations, eligible]);
  const pendingTodo = pendingRows.length;
  const pendingLeaveCount = manager() ? (leaveCounts.get(activePosition) ?? 0) : 0;
  const capabilities = registrationCapabilities(event ?? {});
  const blocked = busy || uncertain;

  const patchRows = useCallback((ids: readonly string[], patch: (item: RegistrationRow) => RegistrationRow) => {
    const set = new Set(ids);
    setSnapshot((previous) =>
      previous
        ? { ...previous, registrations: previous.registrations.map((item) => (set.has(item._id) ? patch(item) : item)) }
        : previous,
    );
  }, []);

  const readMailStatuses = useCallback(async () => {
    const currentSequence = ++mailSequence.current;
    const ids = events
      .filter((item) => registrations.some((entry) => entry['活动ID'] === item['活动ID'] && RESULT_STATES.includes(entry['报名状态'] ?? '')))
      .map((item) => item._id);
    if (!ids.length) {
      setMailStatuses(new Map());
      return;
    }
    setMailPending(true);
    try {
      const items = await readMailStatusForEvents(ids);
      if (disposed.current || currentSequence !== mailSequence.current) return;
      setMailStatuses(new Map(items.map((item) => [item.id, item])));
    } catch {
      // 读失败不证明已发送或未发送：保留旧值不推断，也不向使用者抛防御性提示。
    } finally {
      if (!disposed.current && currentSequence === mailSequence.current) setMailPending(false);
    }
  }, [events, registrations]);

  useEffect(() => {
    void readMailStatuses();
  }, [readMailStatuses]);

  const refreshDetail = useCallback(async () => {
    await reload();
  }, [reload]);

  /**
   * uncertain 复核必须读到**刷新后的**名单：reload() 的 state 提交晚于 await 续体，
   * 所以这里直接取权威投影并同步落盘，避免用闭包里的旧快照判定成功。
   */
  const refreshAuthoritative = useCallback(async () => {
    const next = await readActivityDetail(eventId, { fresh: true });
    setSnapshot(next);
    return next;
  }, [eventId]);

  const afterWrite = useCallback(() => {
    onDirectorySync();
    void refreshTodos();
    void readMailStatuses();
  }, [onDirectorySync, readMailStatuses, refreshTodos]);

  /** 原生 commit()：先核对状态，再按场次分组写，失败进入 uncertain 并尝试权威刷新。 */
  const commit = useCallback(
    async (targets: readonly RegistrationRow[], kind: 'confirm' | 'reject', reason = ''): Promise<boolean> => {
      if (busyRef.current || uncertain || disposed.current) return false;
      const matches = (item: RegistrationRow | undefined) =>
        !!item &&
        (kind === 'confirm'
          ? CONFIRMED.includes(item['报名状态'] ?? '')
          : item['报名状态'] === '未入选' && (item['处理说明'] || '') === reason);
      const currentRows = targets.map((target) => registrations.find((next) => next._id === target._id));
      if (currentRows.some((item) => !matches(item) && (!item || !eligible(item)))) {
        notify({ tone: 'warning', title: '名单状态已变化，请刷新核对' });
        return false;
      }
      const pending = currentRows.filter((item): item is RegistrationRow => !!item && !matches(item));
      if (!pending.length) return true;
      setBusy(true);
      try {
        for (const item of events) {
          const ids = pending.filter((entry) => entry['活动ID'] === item['活动ID']).map((entry) => entry._id);
          if (!ids.length) continue;
          await decideRegistrations(item._id, {
            ids,
            decision: kind,
            reason,
            token: rosterTokenOf(item),
            immediate: true,
          });
        }
        // §5.1：就地更新受影响行，不重取整份 detail、不清空选择。
        patchRows(
          pending.map((item) => item._id),
          (item) =>
            kind === 'confirm'
              ? { ...item, 报名状态: '已确认' }
              : { ...item, 报名状态: '未入选', 处理说明: reason },
        );
        setUncertain(false);
        afterWrite();
        notify({ tone: 'success', title: '报名结果已保存，通知已进入发送流程' });
        return true;
      } catch (caught) {
        setUncertain(true);
        notify({ tone: 'error', title: '报名结果待核对', message: (caught as Error)?.message || '请刷新核对已保存结果后再操作' });
        try {
          const next = await refreshAuthoritative();
          setUncertain(false);
          return targets.every((target) => matches(next.registrations.find((item) => item._id === target._id)));
        } catch {
          // 权威刷新也失败：继续阻断写入，直到用户显式刷新成功。
          return false;
        }
      } finally {
        setBusy(false);
      }
    },
    [afterWrite, eligible, events, notify, patchRows, refreshAuthoritative, registrations, uncertain],
  );

  const submit = useCallback(
    async (targets: readonly RegistrationRow[], kind: 'confirm' | 'reject') => {
      const rows = targets.filter(eligible);
      if (!rows.length || blocked) return;
      if (rows.length > 100) {
        notify({ tone: 'warning', title: '每次最多处理100人' });
        return;
      }
      if (kind === 'confirm') {
        const confirmed = await confirmAction({
          title: `确认 ${rows.length} 人报名成功？`,
          description: '确认后发送成功邮件。',
          confirmLabel: '确认成功并通知',
        });
        if (confirmed) await commit(rows, kind);
        return;
      }
      setRejectReason(DEFAULT_REJECT_REASON);
      setRejectRows(rows);
    },
    [blocked, commit, eligible, notify],
  );

  const rejectGuard = useDrawerDraft(rejectController, { isBusy: () => rejectBusy });
  const leaveGuard = useDrawerDraft(leaveController, { isBusy: () => leaveBusy });
  const leaveBatchGuard = useDrawerDraft(leaveBatchController, { isBusy: () => leaveBatchBusy });

  const confirmReject = useCallback(async () => {
    if (rejectBusy || uncertain || !rejectRows) return;
    const reason = rejectReason.trim();
    if (!reason) return;
    setRejectBusy(true);
    const ok = await commit(rejectRows, 'reject', reason);
    setRejectBusy(false);
    if (ok) {
      rejectGuard?.markSaved();
      setRejectRows(null);
    }
  }, [commit, rejectBusy, rejectGuard, rejectReason, rejectRows, uncertain]);

  const reviewLeave = useCallback(async () => {
    if (leaveBusy || !leaveTarget) return;
    setLeaveBusy(true);
    try {
      await decideLeave(leaveTarget.row._id, leaveTarget.approved, leaveReason.trim());
      patchRows([leaveTarget.row._id], (item) => ({
        ...item,
        请假状态: leaveTarget.approved ? '已批准' : '已驳回',
        处理说明: leaveReason.trim(),
      }));
      leaveGuard?.markSaved();
      setLeaveBusy(false);
      setLeaveTarget(null);
      afterWrite();
      notify({ tone: 'success', title: '请假处理结果已保存' });
    } catch (caught) {
      setLeaveBusy(false);
      notify({ tone: 'error', title: '处理结果请刷新核对', message: (caught as Error)?.message });
    }
  }, [afterWrite, leaveBusy, leaveGuard, leaveReason, leaveTarget, notify, patchRows]);

  const leaveBatchRows = useMemo(
    () =>
      registrations.filter(
        (item) =>
          item['请假状态'] === '待审批' &&
          ['待筛选', '已确认'].includes(item['报名状态'] ?? '') &&
          !!parentOf(events, item) &&
          canReviewActivityLeave(parentOf(events, item), getSessionState().user ?? {}),
      ),
    [events, registrations],
  );

  const openBatchLeave = useCallback(() => {
    if (blocked || !manager()) return;
    if (!leaveBatchRows.length) {
      notify({ tone: 'info', title: '暂无可审批的请假' });
      return;
    }
    setLeaveSelected([]);
    setLeaveBatchReason('');
    setLeaveBatchUncertain(false);
    setLeaveRange({ start: '1', end: String(leaveBatchRows.length) });
    setBatchLeaveOpen(true);
  }, [blocked, leaveBatchRows.length, manager, notify]);

  const submitBatchLeave = useCallback(
    async (approved: boolean) => {
      if (leaveBatchBusy || leaveBatchUncertain || !leaveSelected.length) return;
      setLeaveBatchBusy(true);
      try {
        const groups = new Map<string, string[]>();
        for (const item of leaveBatchRows.filter((entry) => leaveSelected.includes(entry._id))) {
          const key = item['活动ID'] ?? '';
          groups.set(key, [...(groups.get(key) ?? []), item._id]);
        }
        for (const ids of groups.values()) {
          for (let index = 0; index < ids.length; index += 100) {
            const payload = await batchRegistrations({
              ids: ids.slice(index, index + 100),
              action: approved ? 'leave-approve' : 'leave-reject',
              reason: leaveBatchReason.trim(),
            });
            if (payload.results?.some((entry) => !entry.ok)) throw new Error('部分请假未处理，请关闭窗口并刷新核对');
          }
        }
        patchRows(leaveSelected, (item) => ({ ...item, 请假状态: approved ? '已批准' : '已驳回', 处理说明: leaveBatchReason.trim() }));
        leaveBatchGuard?.markSaved();
        setLeaveBatchBusy(false);
        setBatchLeaveOpen(false);
        afterWrite();
        notify({ tone: 'success', title: '请假审批已保存' });
      } catch (caught) {
        setLeaveBatchBusy(false);
        setLeaveBatchUncertain(true);
        notify({ tone: 'error', title: '请假审批结果待核对', message: (caught as Error)?.message });
      }
    },
    [afterWrite, leaveBatchBusy, leaveBatchGuard, leaveBatchReason, leaveBatchRows, leaveBatchUncertain, leaveSelected, notify, patchRows],
  );

  const cutoff = useCallback(async () => {
    if (blocked || !manager()) return;
    if (
      registrations.some(
        (item) => item['请假状态'] === '待审批' || !['已确认', '已签到', '未入选', '已请假'].includes(item['报名状态'] ?? ''),
      )
    ) {
      setCutoffBlocked(true);
      return;
    }
    const confirmed = await confirmAction({ title: '截止报名？', description: '截止后进入进行中。', confirmLabel: '确认截止' });
    if (!confirmed) return;
    setBusy(true);
    try {
      await closeRegistration(eventId, 'project');
      await refreshDetail();
      afterWrite();
    } catch (caught) {
      notify({ tone: 'error', title: '截止结果请刷新核对', message: (caught as Error)?.message });
    } finally {
      setBusy(false);
    }
  }, [afterWrite, blocked, eventId, manager, notify, refreshDetail, registrations]);

  const exportRoster = useCallback(async () => {
    if (blocked || !capabilities.exportRegistration) return;
    setBusy(true);
    try {
      const { blob } = await downloadRegistrationExport(eventId);
      if (!download(blob, `${event?.['活动名称'] ?? '活动'}-报名信息表.xlsx`)) {
        notify({ tone: 'warning', title: '浏览器拦截了下载，请允许弹出后重试' });
      }
    } catch (caught) {
      notify({ tone: 'error', title: '报名信息表下载失败', message: (caught as Error)?.message });
    } finally {
      setBusy(false);
    }
  }, [blocked, capabilities.exportRegistration, download, event, eventId, notify]);

  const previewInformation = useCallback(async () => {
    if (onPreviewInformation && current()) {
      onPreviewInformation(current() as CatalogEvent);
      return;
    }
    await openInfoPreview();
  }, [current, onPreviewInformation, openInfoPreview]);

  const renotify = useCallback(async () => {
    if (blocked || !manager()) return;
    const rows = visible.filter((item) => RESULT_STATES.includes(item['报名状态'] ?? '') && item['请假状态'] !== '待审批');
    if (!rows.length) {
      notify({ tone: 'warning', title: '当前筛选结果没有可通知的已处理报名' });
      return;
    }
    setBusy(true);
    const batches: NotifyBatch[] = [];
    const items: NotifyPreviewItem[] = [];
    try {
      for (const item of events) {
        const group = rows.filter((entry) => entry['活动ID'] === item['活动ID']);
        for (let index = 0; index < group.length; index += 10) {
          const ids = group.slice(index, index + 10).map((entry) => entry._id);
          const payload = await previewNotifyResults(item._id, ids);
          items.push(...(payload.items ?? []));
          batches.push({ eventId: item._id, ids });
        }
      }
      // requestId 只在这里铸一次；发送失败后重试必须复用，绝不重新建批次（§5.3）。
      notifyRequestId.current = crypto.randomUUID();
      setNotifyResults([]);
      setNotifyError(null);
      setNotifyState({ items, batches });
    } catch (caught) {
      notify({ tone: 'error', title: '收件核验未完成，没有发送邮件', message: (caught as Error)?.message });
    } finally {
      setBusy(false);
    }
  }, [blocked, events, manager, notify, visible]);

  const sendNotify = useCallback(async () => {
    if (notifyBusy || !notifyState) return;
    setNotifyBusy(true);
    const results: { id: string; text: string }[] = [];
    try {
      for (const batch of notifyState.batches) {
        const payload = await sendNotifyResults(batch.eventId, { requestId: notifyRequestId.current, ids: batch.ids });
        for (const result of payload.results ?? []) {
          const name = notifyState.items.find((item) => item.id === result.id)?.name || '同学';
          const label = result.status === 'sent' ? '已发送' : result.status === 'failed' ? '发送失败' : '发送结果待确认';
          results.push({ id: result.id, text: `${name}：${label}${result.reason ? ` · ${result.reason}` : ''}` });
        }
      }
      setNotifyResults(results);
      await readMailStatuses();
    } catch (caught) {
      setNotifyError(
        `${(caught as Error)?.message || '通知结果待核对'}；本次批次已保留，请勿重新建立通知批次重复发送。`,
      );
    } finally {
      setNotifyBusy(false);
    }
  }, [notifyBusy, notifyState, readMailStatuses]);

  const tableState = useMemo(
    () => tableStateOptions({ prefix: 'reg', sortKeys: ['姓名', '学号'], clearTargets: ['statistics'] }),
    [],
  );

  const columns = useMemo<DataTableColumn<RegistrationRow>[]>(() => {
    const list: DataTableColumn<RegistrationRow>[] = [
      { key: '序号', label: '序号', className: 'w-14', value: (item) => visible.indexOf(item) + 1 },
    ];
    if (batchMode) {
      list.push({
        key: '选择',
        label: '选择',
        className: 'w-12',
        render: (item) => (
          <Checkbox
            label={<span className="sr-only">{`选择${item['姓名'] || '报名人'}`}</span>}
            checked={selected.includes(item._id)}
            disabled={blocked || !eligible(item)}
            onCheckedChange={(checked) =>
              setSelected((previous) => (checked ? [...new Set([...previous, item._id])] : previous.filter((id) => id !== item._id)))
            }
          />
        ),
      });
    }
    for (const key of ['姓名', '学号', '部门', '校区'] as const) {
      if (hiddenColumns.includes(key)) continue;
      list.push({
        key,
        label: key,
        className: key === '姓名' ? 'w-28' : key === '学号' ? 'w-32' : key === '部门' ? 'w-32' : 'w-24',
        sortable: key === '姓名' || key === '学号',
        value: (item) => (key === '部门' ? departmentOf(item, participants) : item[key]) || '—',
      });
    }
    list.push(
      {
        key: '岗位与时间',
        label: '岗位与时间',
        // Fixed table layout: every column needs an explicit width or the one
        // without it collapses to 0px (the "one character per line" bug).
        className: 'w-60',
        render: (item) => {
          const { position, meta } = positionTimeOf(events, item);
          return (
            <div className="activity-registration-session">
              <span className="activity-registration-session__position">{position}</span>
              {meta ? <span className="t-caption text-muted tabular-nums">{meta}</span> : null}
            </div>
          );
        },
      },
      {
        key: '报名状态',
        label: '报名状态',
        className: 'w-40',
        render: (item) => {
          const showLeave =
            item['请假状态'] === '待审批' ||
            item['请假状态'] === '已批准' ||
            (item['请假状态'] === '已驳回' && item['报名状态'] === '待筛选');
          const mail = mailStatuses.get(item._id);
          const mailLabel = mail ? (MAIL_LABEL[mail.status] ?? '待确认') : null;
          return (
            <div className="activity-registration-decision stack-1">
              {showLeave ? (
                <Badge tone={LEAVE_TONE[item['请假状态'] ?? ''] ?? 'neutral'}>{leaveStatusOf(item)}</Badge>
              ) : item['报名状态'] === '待筛选' ? (
                <Badge tone="warning" className="activity-registration-pending">
                  待判定
                </Badge>
              ) : CONFIRMED.includes(item['报名状态'] ?? '') ? (
                <Badge tone="success">报名成功</Badge>
              ) : item['报名状态'] === '未入选' ? (
                <Badge tone="neutral">报名失败</Badge>
              ) : (
                <span className="t-secondary">{item['报名状态']}</span>
              )}
              {item['请假状态'] === '已驳回' && !showLeave ? (
                <Badge tone="neutral">{leaveStatusOf(item)}</Badge>
              ) : null}
              {item['请假状态'] && item['请假原因'] ? (
                <button
                  type="button"
                  className="activity-registration-leave-reason"
                  title={item['请假原因']}
                  aria-label={`查看${item['姓名'] || '报名人'}的完整请假原因`}
                  onClick={() => setReasonPreview({ name: item['姓名'] || '报名人', text: item['请假原因'] ?? '' })}
                >
                  <span className="activity-registration-leave-reason__label">原因：</span>
                  <span>{item['请假原因']}</span>
                </button>
              ) : null}
              {mailLabel ? <small className="t-caption text-muted">{mailLabel}</small> : null}
              {mail && ['failed', 'unknown'].includes(mail.status) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setMailPreview(
                      mail.reason ||
                        (mail.status === 'failed'
                          ? '本次发送未完成，请核对邮箱后重试；报名处理结果已保存。'
                          : '未收到明确发送回执，邮件可能已发出，请先核对，避免重复发送。'),
                    )
                  }
                >
                  查看详情
                </Button>
              ) : null}
              {item['报名状态'] === '未入选' && item['处理说明'] ? (
                <small className="t-caption text-muted">{item['处理说明']}</small>
              ) : null}
            </div>
          );
        },
      },
      {
        key: '操作',
        label: '操作',
        className: 'w-44',
        render: (item) => {
          const parent = parentOf(events, item);
          const canReview =
            manager() && canReviewActivityLeave(parent ?? current(), getSessionState().user ?? {}) && !blocked;
          const canReviewThisLeave = item['请假状态'] === '待审批' && canReview;
          const canDecideThisRow = !batchMode && eligible(item);
          if (!canReviewThisLeave && !canDecideThisRow) return null;
          return (
            <div className="row-2 row-wrap activity-registration-row-actions">
              {canReviewThisLeave ? (
                <>
                  <Button size="sm" onClick={() => { setLeaveReason(''); setLeaveTarget({ row: item, approved: true }); }}>
                    审核通过
                  </Button>
                  <Button size="sm" onClick={() => { setLeaveReason(''); setLeaveTarget({ row: item, approved: false }); }}>
                    不通过
                  </Button>
                </>
              ) : null}
              {canDecideThisRow ? (
                <>
                  <Button size="sm" variant="primary" disabled={blocked} onClick={() => void submit([item], 'confirm')}>
                    报名成功
                  </Button>
                  <Button size="sm" variant="secondary" disabled={blocked} onClick={() => void submit([item], 'reject')}>
                    报名失败
                  </Button>
                </>
              ) : null}
            </div>
          );
        },
      },
    );
    return list;
  }, [batchMode, blocked, eligible, events, hiddenColumns, mailStatuses, manager, participants, selected, submit, current, visible]);

  const summary = `当前显示 ${visible.length} 人 · 报名 ${positionRows.length} 人 · 成功 ${confirmedCount} 人 · 待判定 ${pendingCount} 人${full ? ' · 报名中 · 报名已满' : ''}`;
  const selectedRows = registrations.filter((item) => selected.includes(item._id));
  const currentEvent = current();
  const currentAccess = approvalAccessOf(currentEvent);
  const canEditInformation =
    canAdminEdit ||
    ((currentAccess.canEditInformation ?? currentAccess.canPublish) === true && Boolean(onEditInformation));
  const editUnavailableReason = canEditInformation
    ? ''
    : String((currentAccess as { canEditReason?: string }).canEditReason || '当前账号或活动状态不允许修改活动信息');

  return (
    <div className="activity-registration-workspace stack-4">
      <div className="activity-draft-toolbar row-2 row-wrap">
        <Button variant="secondary" onClick={() => void previewInformation()}>
          活动信息查看
        </Button>
        {onEditInformation ? (
          <Button
            variant="secondary"
            disabled={blocked || !canEditInformation}
            title={editUnavailableReason || undefined}
            onClick={() => currentEvent && onEditInformation(currentEvent as CatalogEvent, () => { void reload(); onDirectorySync(); })}
          >
            活动信息修改
          </Button>
        ) : null}
        <span className="activity-draft-toolbar__divider" aria-hidden />
        <Button variant="primary" disabled={blocked || !manager()} onClick={() => void cutoff()}>
          报名截止
        </Button>
        <Button disabled={blocked || !capabilities.exportRegistration} onClick={() => void exportRoster()}>
          下载报名信息表
        </Button>
        <ReloadAction reload={reload} />
        {actionsNode}
      </div>

      {error ? <ErrorState title="报名名单加载失败" error={error} onRetry={() => void reload()} /> : null}
      {loading && !loaded ? <SkeletonRows count={6} /> : null}

      {snapshot ? (
        <div className="activity-registration-content">
          {pendingTodo ? (
            <section className="activity-pending-tasks activity-pending-tasks--list" role="region" aria-label="待办事项" aria-live="polite">
              <header className="activity-pending-tasks__head">
                <strong className="t-strong">{`待办事项：报名待审批 ${pendingTodo} 人`}</strong>
                <span className="t-caption text-muted">跨岗位汇总，可直接批准或拒绝</span>
              </header>
              <div className="activity-pending-tasks__scroll" data-mobile-cards="true">
                <div className="table-wrap">
                  <table className="table activity-pending-tasks__table">
                    <thead>
                      <tr>
                        <th scope="col">姓名</th>
                        <th scope="col">学号</th>
                        <th scope="col">岗位与时间</th>
                        <th scope="col" className="activity-pending-tasks__actions-col">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingRows.map((item) => {
                        const { position, meta } = positionTimeOf(events, item);
                        return (
                          <tr key={item._id}>
                            <td data-label="姓名" data-summary="true" className="t-strong">{item['姓名'] || '—'}</td>
                            <td data-label="学号" className="tabular-nums">{item['学号'] || '—'}</td>
                            <td data-label="岗位与时间">
                              <div className="activity-registration-session">
                                <span className="activity-registration-session__position">{position}</span>
                                {meta ? <span className="t-caption text-muted tabular-nums">{meta}</span> : null}
                              </div>
                            </td>
                            <td data-label="操作" className="activity-pending-tasks__actions-col">
                              <div className="row-2 activity-pending-tasks__actions">
                                <Button size="sm" variant="primary" disabled={blocked} onClick={() => void submit([item], 'confirm')}>
                                  报名成功
                                </Button>
                                <Button size="sm" variant="secondary" disabled={blocked} onClick={() => void submit([item], 'reject')}>
                                  报名失败
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          ) : null}

          {mailPending ? <p className="t-caption text-muted">正在核对邮件发送状态…</p> : null}
          {refreshError ? <ErrorState title="报名名单刷新失败" error={refreshError} onRetry={() => void reload()} /> : null}
          {uncertain ? (
            <Notice tone="warning" title="报名结果待核对">
              上一次写入没有拿到确定结果，已暂停后续操作。请刷新名单核对后再继续。
            </Notice>
          ) : null}

          <div className="activity-registration-filterbar" role="group" aria-label="名单筛选">
            {jobs.length > 1 || jobs.some((item) => leaveCounts.get(item['活动ID'] ?? '')) ? (
              <div className="activity-registration-filterbar__group">
                <span className="activity-registration-filterbar__label t-caption">
                  {narrow && jobs.length > 3 ? `岗位（共 ${jobs.length} 个）` : '岗位'}
                </span>
                {narrow && jobs.length > 3 ? (
                  <Field
                    label="活动岗位"
                    labelHidden
                    name="regPosition"
                    disabled={busy}
                    value={activePosition}
                    options={jobs.map((item, index) => {
                      const id = item['活动ID'] ?? '';
                      const label = positionLabel(item, index);
                      const count = rowsForPosition(id).length;
                      const leaves = leaveCounts.get(id) ?? 0;
                      return {
                        value: id,
                        label: `${label}（${count}人${leaves ? ` · 待审请假${leaves}` : ''}）`,
                      };
                    })}
                    onInput={(change) => {
                      if (busy) return;
                      setActivePosition(change.target.value);
                      setSelected([]);
                    }}
                  />
                ) : (
                  <div className="activity-registration-filterbar__scroll">
                    <Segmented
                      role="tablist"
                      ariaLabel="活动岗位"
                      className="activity-registration-segment activity-registration-segment--position"
                      items={jobs.map((item, index) => {
                        const id = item['活动ID'] ?? '';
                        const count = leaveCounts.get(id) ?? 0;
                        const label = positionLabel(item, index);
                        return {
                          value: id,
                          label,
                          badge: count ? String(count) : undefined,
                          ariaLabel: count ? `${label}，${count} 条请假待审批` : label,
                        };
                      })}
                      value={activePosition}
                      onChange={(value) => {
                        if (busy) return;
                        setActivePosition(value);
                        setSelected([]);
                      }}
                    />
                  </div>
                )}
              </div>
            ) : null}
            <div className="activity-registration-filterbar__group">
              <span className="activity-registration-filterbar__label t-caption">状态</span>
              <div className="activity-registration-filterbar__scroll">
                <Segmented
                  role="radiogroup"
                  ariaLabel="报名状态"
                  className="activity-registration-segment activity-registration-segment--status"
                  items={STATUS_ITEMS}
                  value={statusValue}
                  onChange={(value) => {
                    setStatusValue(value);
                    setSelected([]);
                  }}
                />
              </div>
            </div>
            {pendingLeaveCount ? (
              <div className="activity-registration-leave-hint row-2" role="status">
                <span>{`当前岗位有 ${pendingLeaveCount} 条请假待审批`}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setCampus('');
                    setDepartment('');
                    setStatusValue('leave-pending');
                    setSelected([]);
                  }}
                >
                  查看待审批
                </Button>
              </div>
            ) : null}
          </div>

          <DataTable
            rows={visible}
            columns={columns}
            getKey={(item) => item._id}
            searchable
            searchPlaceholder="姓名或学号"
            searchKeys={['姓名', '学号']}
            initialQuery={tableState.initialQuery}
            initialSort={tableState.initialSort}
            onStateChange={tableState.onStateChange}
            countLabel={(count) => `${count} 人`}
            empty={<Notice tone="neutral">暂无符合条件的报名</Notice>}
            className="activity-registration-table activity-registration-table--review"
            mobileCards
            filters={
              <div className="activity-registration-filters row-2 row-wrap">
                {narrow ? (
                  <>
                    <div className="activity-registration-filters__mobile-bar">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={SlidersHorizontal}
                        aria-expanded={filtersExpanded}
                        onClick={() => setFiltersExpanded((previous) => !previous)}
                      >
                        {`校区/部门${campus || department ? ` (${(campus ? 1 : 0) + (department ? 1 : 0)})` : ''}`}
                      </Button>
                      {campus || department || statusValue ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setCampus('');
                            setDepartment('');
                            setStatusValue('');
                            setSelected([]);
                          }}
                        >
                          重置筛选
                        </Button>
                      ) : null}
                    </div>
                    {filtersExpanded ? (
                      <div className="activity-registration-filters__mobile-drawer">
                        <Field
                          label="校区"
                          labelHidden
                          name="regCampus"
                          options={[{ value: '', label: '全部校区' }, ...campusOptions.map((value) => ({ value: String(value), label: String(value) }))]}
                          value={campus}
                          onInput={(change) => {
                            setCampus(change.target.value);
                            setSelected([]);
                          }}
                        />
                        <Field
                          label="部门"
                          labelHidden
                          name="regDepartment"
                          options={[{ value: '', label: '全部部门' }, ...departmentOptions.map((value) => ({ value, label: value }))]}
                          value={department}
                          onInput={(change) => {
                            setDepartment(change.target.value);
                            setSelected([]);
                          }}
                        />
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Field
                      label="校区"
                      labelHidden
                      name="regCampus"
                      options={[{ value: '', label: '全部校区' }, ...campusOptions.map((value) => ({ value: String(value), label: String(value) }))]}
                      value={campus}
                      onInput={(change) => {
                        setCampus(change.target.value);
                        setSelected([]);
                      }}
                    />
                    <Field
                      label="部门"
                      labelHidden
                      name="regDepartment"
                      options={[{ value: '', label: '全部部门' }, ...departmentOptions.map((value) => ({ value, label: value }))]}
                      value={department}
                      onInput={(change) => {
                        setDepartment(change.target.value);
                        setSelected([]);
                      }}
                    />
                    <Button
                      size="sm"
                      onClick={() => {
                        setCampus('');
                        setDepartment('');
                        setStatusValue('');
                        setSelected([]);
                      }}
                    >
                      重置
                    </Button>
                  </>
                )}
                <span className="t-caption text-muted" role="status">
                  {summary}
                </span>
              </div>
            }
            actions={
              <div className="activity-registration-batch row-2 row-wrap">
                <Button
                  size="sm"
                  disabled={blocked || !manager()}
                  onClick={() => {
                    setBatchMode((previous) => !previous);
                    setSelected([]);
                  }}
                >
                  {batchMode ? '退出批量操作' : '批量操作'}
                </Button>
                {batchMode ? (
                  <>
                    <span className="t-caption" aria-live="polite">{`已选择 ${selected.length} 人`}</span>
                    <Button size="sm" onClick={() => setSelected(positionRows.filter(eligible).map((item) => item._id))}>
                      全选本岗位
                    </Button>
                    <Button size="sm" onClick={() => setSelected([])}>
                      清空选择
                    </Button>
                    <Button size="sm" disabled={blocked || !manager() || !selected.length} onClick={() => void submit(selectedRows, 'confirm')}>
                      批量报名成功
                    </Button>
                    <Button size="sm" disabled={blocked || !manager() || !selected.length} onClick={() => void submit(selectedRows, 'reject')}>
                      批量报名失败
                    </Button>
                  </>
                ) : null}
                <Button size="sm" icon={CheckCheck} disabled={blocked || !manager()} onClick={openBatchLeave}>
                  批量请假审批
                </Button>
                <Button size="sm" disabled={blocked || !manager()} onClick={() => void renotify()}>
                  再次通知
                </Button>
                <details className="roster-column-picker">
                  <summary>显示列</summary>
                  <div className="roster-column-picker__menu">
                    <div className="roster-column-picker__options">
                      {(['姓名', '学号', '部门', '校区'] as const).map((key) => (
                        <Checkbox
                          key={key}
                          label={key}
                          checked={!hiddenColumns.includes(key)}
                          onCheckedChange={(checked) =>
                            setHiddenColumns((previous) => (checked ? previous.filter((item) => item !== key) : [...previous, key]))
                          }
                        />
                      ))}
                    </div>
                  </div>
                </details>
              </div>
            }
          />
        </div>
      ) : null}

      {/* 报名失败原因：可编辑表单 → Drawer（§5.4），不是原生 openModal。 */}
      <Surface
        open={rejectRows !== null}
        title="报名失败"
        width={560}
        onOpenChange={(open) => {
          if (!open) setRejectRows(null);
        }}
        onController={setRejectController}
        footer={
          <>
            <Button variant="ghost" disabled={rejectBusy} onClick={() => setRejectRows(null)}>
              取消
            </Button>
            <span className="flex-1" />
            {uncertain ? (
              <Button
                disabled={rejectBusy}
                onClick={() => {
                  void refreshDetail().then(
                    () => setUncertain(false),
                    (caught: Error) => notify({ tone: 'error', title: '名单仍待核对，填写原因已保留', message: caught?.message }),
                  );
                }}
              >
                核对名单
              </Button>
            ) : null}
            <Button variant="primary" loading={rejectBusy} disabled={uncertain} onClick={() => void confirmReject()}>
              确认失败并通知
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <p className="t-secondary text-ink-secondary">{`将为 ${rejectRows?.length ?? 0} 人写入报名失败结果并发送通知。`}</p>
          <Field
            label="失败原因"
            name="rejectReason"
            multiline
            rows={4}
            required
            maxLength={500}
            disabled={rejectBusy}
            value={rejectReason}
            onInput={(change) => setRejectReason(change.target.value)}
          />
        </div>
      </Surface>

      {/* 请假审批：可编辑表单 → Drawer。 */}
      <Surface
        open={leaveTarget !== null}
        title={leaveTarget?.approved ? '批准请假' : '驳回请假'}
        width={560}
        onOpenChange={(open) => {
          if (!open) setLeaveTarget(null);
        }}
        onController={setLeaveController}
        footer={
          <>
            <Button variant="ghost" disabled={leaveBusy} onClick={() => setLeaveTarget(null)}>
              取消
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={leaveBusy} onClick={() => void reviewLeave()}>
              {leaveTarget?.approved ? '确认批准请假' : '确认驳回请假'}
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <p className="t-secondary text-ink-secondary">
            {`${leaveTarget?.row['姓名'] ?? ''}：${leaveTarget?.row['请假原因'] || '未填写原因'}`}
          </p>
          <Field
            label="处理说明（选填）"
            name="leaveReason"
            multiline
            rows={3}
            maxLength={500}
            disabled={leaveBusy}
            value={leaveReason}
            onInput={(change) => setLeaveReason(change.target.value)}
          />
        </div>
      </Surface>

      {/* 批量请假审批：独立选择，与录取选择互不影响（原生 :17 注释）。 */}
      <Surface
        open={batchLeaveOpen}
        title="批量请假审批"
        width={720}
        onOpenChange={(open) => {
          if (!open) {
            setBatchLeaveOpen(false);
            if (leaveBatchUncertain) void refreshDetail();
          }
        }}
        onController={setLeaveBatchController}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={leaveBatchBusy}
              onClick={() => {
                setBatchLeaveOpen(false);
                if (leaveBatchUncertain) void refreshDetail();
              }}
            >
              关闭
            </Button>
            <span className="flex-1" />
            <Button disabled={leaveBatchBusy || leaveBatchUncertain || !leaveSelected.length} onClick={() => void submitBatchLeave(false)}>
              不通过
            </Button>
            <Button
              variant="primary"
              loading={leaveBatchBusy}
              disabled={leaveBatchUncertain || !leaveSelected.length}
              onClick={() => void submitBatchLeave(true)}
            >
              审核通过
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <div className="row-2 row-wrap">
            <Button size="sm" disabled={leaveBatchBusy} onClick={() => setLeaveSelected(leaveBatchRows.map((item) => item._id))}>
              全选
            </Button>
            <Button size="sm" disabled={leaveBatchBusy} onClick={() => setLeaveSelected([])}>
              清空选择
            </Button>
          </div>
          <div className="row-2 row-wrap">
            <Field
              label="起始序号"
              name="leaveStart"
              type="number"
              min={1}
              max={leaveBatchRows.length}
              disabled={leaveBatchBusy}
              value={leaveRange.start}
              onInput={(change) => setLeaveRange((previous) => ({ ...previous, start: change.target.value }))}
            />
            <Field
              label="结束序号"
              name="leaveEnd"
              type="number"
              min={1}
              max={leaveBatchRows.length}
              disabled={leaveBatchBusy}
              value={leaveRange.end}
              onInput={(change) => setLeaveRange((previous) => ({ ...previous, end: change.target.value }))}
            />
            <Button
              size="sm"
              disabled={leaveBatchBusy}
              onClick={() => {
                const from = Number(leaveRange.start);
                const to = Number(leaveRange.end);
                if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) return;
                const ids = leaveBatchRows.slice(from - 1, to).map((item) => item._id);
                setLeaveSelected((previous) => [...new Set([...previous, ...ids])]);
              }}
            >
              选择区间
            </Button>
          </div>
          <p className="t-secondary" role="status">{`已选择 ${leaveSelected.length} 条`}</p>
          {leaveBatchUncertain ? (
            <Notice tone="warning">处理结果待核对，请关闭窗口并刷新名单后重新操作。</Notice>
          ) : null}
          <div className="stack-2">
            {leaveBatchRows.map((item, index) => (
              <Checkbox
                key={item._id}
                label={`${index + 1}. ${item['姓名'] ?? ''} · ${item['学号'] ?? ''} · ${item['请假原因'] || '未填写原因'}`}
                checked={leaveSelected.includes(item._id)}
                disabled={leaveBatchBusy || leaveBatchUncertain}
                onCheckedChange={(checked) =>
                  setLeaveSelected((previous) => (checked ? [...new Set([...previous, item._id])] : previous.filter((id) => id !== item._id)))
                }
              />
            ))}
          </div>
          <Field
            label="处理说明（选填）"
            name="leaveBatchReason"
            multiline
            rows={3}
            maxLength={500}
            disabled={leaveBatchBusy}
            value={leaveBatchReason}
            onInput={(change) => setLeaveBatchReason(change.target.value)}
          />
        </div>
      </Surface>

      {/* 再次通知：只读收件核验 + 不可逆发送确认 → 合规 Modal（§5.4）。 */}
      <Modal
        open={notifyState !== null}
        title="再次通知 · 收件核验"
        width={860}
        onOpenChange={(open) => {
          if (!open) setNotifyState(null);
        }}
        footer={
          <>
            <Button variant="ghost" disabled={notifyBusy} onClick={() => setNotifyState(null)}>
              关闭
            </Button>
            <span className="flex-1" />
            <Button
              variant="primary"
              loading={notifyBusy}
              disabled={notifyState?.items.some((item) => item.reason) || notifyResults.length > 0}
              onClick={() => void sendNotify()}
            >
              {notifyResults.length ? '本次通知已处理' : '确认再次通知'}
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <p className="t-secondary text-ink-secondary">
            {`本次 ${notifyState?.items.length ?? 0} 人，可发送 ${notifyState?.items.filter((item) => !item.reason).length ?? 0} 人；需核对 ${notifyState?.items.filter((item) => item.reason).length ?? 0} 人。`}
          </p>
          {notifyError ? (
            <p className="t-secondary text-error" role="alert">
              {notifyError}
            </p>
          ) : null}
          {notifyResults.length ? (
            <div className="stack-2">
              {notifyResults.map((result) => (
                <p key={result.id} className="t-secondary">
                  {result.text}
                </p>
              ))}
            </div>
          ) : (
            <div className="stack-3">
              {notifyState?.items.map((item) => (
                <section key={item.id} className="panel">
                  <div className="panel__body stack-2">
                    <strong>{item.name}</strong>
                    <p className="t-caption text-muted">{item.reason || item.email}</p>
                    <pre className="mail-template-preview">{item.information}</pre>
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <Modal open={reasonPreview !== null} title="请假原因" onOpenChange={(open) => !open && setReasonPreview(null)}>
        <p className="activity-registration-leave-full-reason">{reasonPreview?.text}</p>
      </Modal>
      <Modal open={mailPreview !== null} title="邮件发送详情" onOpenChange={(open) => !open && setMailPreview(null)}>
        <p className="t-secondary">{mailPreview}</p>
      </Modal>
      <Modal open={cutoffBlocked} title="暂不能截止报名" onOpenChange={setCutoffBlocked}>
        <p className="t-secondary">请先完成所有有效报名的成功／失败判定，并处理待审批请假。</p>
      </Modal>
    </div>
  );
}