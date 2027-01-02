'use client';

/**
 * 时长审核与导出（切片 E3）—— 原生 `pages/hours-workspace.js`（316 行）。
 *
 * 句柄语义逐字照 `hours-workspace.js:312-314`：`hasUnsaved` 就是 busy（不是
 * dirty），`focusWorkspace` 只在复核表已加载时滚动，否则记一个待聚焦标记，
 * 加载完成后消费。没有 `discard`。
 *
 * 复核页把台账行**按人合并显示**，但每一次修改与批准都保留单条台账身份
 * （`hours-workspace.js:20`）：`groups()[i].ids` 是合并关系，编辑抽屉逐条渲染，
 * 批量提交逐条带 `expectedDigest`。
 *
 * 覆盖层选型（§5.4）：修改明细 / 批量修改是可编辑表单 → Drawer（窄屏 Sheet）；
 * 在线预览是临时只读预览 → Modal；归档是不可逆确认 → `confirmAction`。
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement } from 'react';
import { bloodWeekArchived } from '@njuredcross/shared/blood-lifecycle';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import { supportsHoursSubmission } from '@njuredcross/shared/hours-submission';
import { positionOptionLabel } from '@njuredcross/shared/activity-running';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useDownloadAction } from '@/components/console/download-button';
import { Checkbox } from '@/components/ui/controls';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { ObjectMenu } from '@/components/ui/object-menu';
import { Modal, Sheet, Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { type ErrorLike } from '@/lib/api';
import { BloodPhaseBoard } from './blood-phase-board';
import { ServiceRecordTable } from './service-record-table';
import {
  BulkHoursFields,
  HoursFields,
  BULK_FIELD_EMPTY_ERROR,
  draftValues,
  hoursDraftError,
  makeHoursDraft,
  type HoursDraft,
} from './hours-fields';
import { useManualHoursDialog, type ManualHoursPosition } from './manual-hours-dialog';
import {
  canReviewHours,
  entryValues,
  HOUR_VALUE_KEYS,
  hoursValuesError,
  isApproved,
  parseConfig,
  reviewBlockReason,
  text,
  type HoursValueKey,
  type HoursValues,
  type ServiceEvent,
  type ServiceLedgerRow,
  type ServiceRegistrationRow,
} from './service-state';
import {
  addHoursParticipant,
  approveHours,
  archiveBloodWeek,
  downloadBloodWeek,
  downloadHoursExport,
  editHours,
  hoursExportFilename,
  readExportPreview,
  readHoursReview,
  SERVICE_BATCH_LIMIT,
  type BatchOutcome,
  type HoursEditItem,
  type HoursParticipantInput,
  type HoursReviewPayload,
} from './registry-api';
import { dispositionFilename, useRosterDownload } from './roster-api';
import type { BloodBoardRow, HoursEmbedProps, HoursHandle, ServiceRecordRow } from './service-contract';

/**
 * 看板分支把合计行拆成单条，时长因此可能是字符串（`entryValues` 的投影）。
 * `HoursReviewRow` 带 `[key:string]: unknown` 索引签名，`Omit` 会连具名键一起
 * 抹掉（keyof 退化成 string|number），所以这里显式重写同一组键。
 */
type ReviewRow = {
  姓名: string;
  院系: string;
  学号: string;
  具体工作地点: string;
  正式工作日期: string;
  培训时长: string | number;
  交通时长: string | number;
  服务时长: string | number;
  志愿者具体工作内容: string;
  备注: string;
  [key: string]: unknown;
};

interface ReviewGroup {
  row: ReviewRow;
  ids: string[];
  index: number;
}

const FILTER_OPTIONS = [
  { value: 'todo', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'all', label: '全部名单' },
];

const NO_REVIEW_NOTICE = '当前账号无终审权限，请由对应分管主席团补录或导出。';
const NO_REVIEW_BOARD_NOTICE = '当前账号可查看初审结果；终审、补录和导出由对应分管主席团操作。';
const PENDING_MANUAL_NOTICE = '存在未完成的人员补录，点击“手动添加人员”可恢复填写并核对同步结果。';
const EDIT_HINT = '身份信息由平台资料自动带入，不能在此修改。多次服务按下列记录逐条核对；保存后自动重新汇总，不会把总时长重复写入每次服务。';
const BULK_DESCRIPTION = '只覆盖勾选字段。日期列表会应用到每条所选待审核明细；合并关系和未勾选的时长保持不变。';
const ARCHIVE_DESCRIPTION = '本周所有班次结束，报名、请假、签到和时长全部处理后才可归档。归档后冻结最终表，本周进入历史活动，其他周不受影响。';

/** `hours-workspace.js:304` 的岗位过滤：配置解析失败时原生返回 false，不是 true。 */
function bookable(row: ServiceEvent): boolean {
  try {
    return (JSON.parse(row['报名页配置'] || '{}') as { bookingMode?: string }).bookingMode !== 'grouped';
  } catch {
    return false;
  }
}

/** `hours-workspace.js:40-45`。看板只给一个状态词，普通页逐状态计数后换行拼接。 */
function statusText(entries: readonly ServiceLedgerRow[], board: boolean): string {
  if (board) {
    if (entries.some((entry) => entry['状态'] === '待批准')) return '待审核';
    if (entries.some((entry) => entry['状态'] === '已退回')) return '待重新录入';
    return '已通过';
  }
  return ([['待批准', '待审核'], ['已退回', '待重新录入']] as const)
    .flatMap(([state, label]) => {
      const count = entries.filter((entry) => entry['状态'] === state).length;
      return count ? [count > 1 ? `${label} ${count} 次` : label] : [];
    })
    .concat(entries.some(isApproved) ? ['已通过'] : [])
    .join('\n');
}

interface GroupContext {
  board: boolean;
  boardEvents: readonly ServiceEvent[];
  filter: string;
  search: string;
  sort: string;
  direction: number;
}

/** `hours-workspace.js:46-63`，逐字保留过滤词、排序键与回落顺序。 */
function reviewGroups(review: HoursReviewPayload, context: GroupContext): ReviewGroup[] {
  const byId = (id: string) => review.entries.find((entry) => entry._id === id);
  let result: ReviewGroup[] = review.rows.map((row, index) => ({ row, ids: review.groups[index]?.ids ?? [], index }));
  if (context.board) {
    const wanted = new Set(context.boardEvents.map((row) => text(row['活动ID'])));
    result = result
      .flatMap((group) =>
        group.ids.map((id) => {
          const entry = byId(id);
          const registration = review.registrations.find((row) => row._id === entry?.['报名行ID']);
          const source = review.events.find((row) => row['活动ID'] === entry?.['活动ID']);
          const values = entryValues(entry, registration, source);
          return {
            ...group,
            ids: [id],
            row: {
              ...group.row,
              正式工作日期: values.dates,
              具体工作地点: values.location,
              服务时长: values.serviceHours,
              培训时长: values.trainingHours,
              交通时长: values.travelHours,
            },
          };
        }),
      )
      .filter((group) => wanted.has(text(byId(group.ids[0])?.['活动ID'])));
  }
  const needle = context.search.trim();
  return result
    .filter((group) => {
      const entries = group.ids.map(byId).filter((entry): entry is ServiceLedgerRow => Boolean(entry));
      const wanted =
        context.filter === 'all' ||
        entries.some((entry) => (context.filter === 'approved' ? isApproved(entry) : entry['状态'] === '待批准'));
      return wanted && `${group.row.姓名} ${group.row.学号} ${group.row.院系}`.includes(needle);
    })
    .sort((a, b) => {
      const direction = context.direction;
      if (context.sort === 'name') return direction * a.row.姓名.localeCompare(b.row.姓名, 'zh-CN');
      if (context.sort === 'id') return direction * a.row.学号.localeCompare(b.row.学号);
      if (context.sort === 'service') return direction * (Number(a.row.服务时长 || 0) - Number(b.row.服务时长 || 0));
      if (context.sort === 'training') return direction * (Number(a.row.培训时长 || 0) - Number(b.row.培训时长 || 0));
      if (context.sort === 'travel') return direction * (Number(a.row.交通时长 || 0) - Number(b.row.交通时长 || 0));
      return direction * (a.index - b.index);
    });
}

function hourValue(value: string | number | null | undefined): number {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

/** `HoursValues` 是 interface（无隐式索引签名），提交体要的是闭集 Record。 */
function detailsOf(values: HoursValues): Record<string, string> {
  const details: Record<string, string> = {};
  for (const key of HOUR_VALUE_KEYS) details[key] = values[key];
  return details;
}

function patchOf(enabled: readonly HoursValueKey[], draft: HoursDraft): Record<string, string> {
  const values = draftValues(draft);
  const patch: Record<string, string> = {};
  for (const key of HOUR_VALUE_KEYS) if (enabled.includes(key)) patch[key] = values[key];
  return patch;
}

function failureLines(outcome: BatchOutcome, nameOf: (id: string) => string): string[] {
  return outcome.results.filter((row) => !row.ok).map((row) => `${nameOf(row.id)}：${row.message ?? ''}`);
}

function failureMessages(outcome: BatchOutcome): string {
  return outcome.results
    .filter((row) => !row.ok)
    .map((row) => row.message ?? '')
    .join('；');
}

interface EditRecord {
  entry: ServiceLedgerRow;
  registration: ServiceRegistrationRow;
  source: ServiceEvent;
  values: HoursValues;
  editable: boolean;
  reason: string;
}

export const ActivityHoursEmbed = forwardRef<HoursHandle, HoursEmbedProps>(function ActivityHoursEmbed(
  { event, actor, superAdmin, onSaved, bloodBoard, initialFilter },
  ref,
): ReactElement {
  const eventId = event._id;
  const { notify } = useFlash();
  const download = useRosterDownload();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  const manualHours = useManualHoursDialog();

  const archived = bloodWeekArchived(event);
  const blood = Boolean(parseConfig(event).blood);
  const canReview = canReviewHours(event, actor, superAdmin);
  const boardView = bloodBoard?.view;
  const board = boardView === 'board';
  const boardEvents = bloodBoard?.events ?? [];
  const boardSwitcher = bloodBoard?.switcher;
  const boardWeekPicker = bloodBoard?.weekPicker;
  const eventStatus = event['状态'];
  const eventDate = event['报名日期'];
  const submission = event.hoursSubmission;
  const submissionPhase = submission?.phase;

  const [month, setMonth] = useState(() => (blood && !bloodBoard ? text(eventDate).slice(0, 7) : ''));
  const [filter, setFilter] = useState(() => {
    const seed = archived ? 'all' : initialFilter || (bloodBoard ? 'all' : 'todo');
    return seed === 'returned' ? 'all' : seed;
  });
  const [sort, setSort] = useState('time');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [boardSelecting, setBoardSelecting] = useState(false);
  const [boardScrollLeft, setBoardScrollLeft] = useState(0);
  const [retryIds, setRetryIds] = useState<ReadonlySet<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [approveResult, setApproveResult] = useState<BatchOutcome | null>(null);

  const [editing, setEditing] = useState<ReviewGroup | null>(null);
  const [editDrafts, setEditDrafts] = useState<Record<string, HoursDraft>>({});
  const [editBaseline, setEditBaseline] = useState<Record<string, string>>({});
  const [editDigests, setEditDigests] = useState<Record<string, string | undefined>>({});
  const [editResult, setEditResult] = useState<BatchOutcome | null>(null);
  const [editError, setEditError] = useState<{ id: string; message: string } | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editController, setEditController] = useState<OverlayController | null>(null);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkItems, setBulkItems] = useState<HoursEditItem[]>([]);
  const [bulkPending, setBulkPending] = useState<HoursEditItem[]>([]);
  const [bulkDraft, setBulkDraft] = useState<HoursDraft>(() => makeHoursDraft(entryValues(null, null, null)));
  const [bulkBase, setBulkBase] = useState<HoursValues>(() => entryValues(null, null, null));
  const [bulkEnabled, setBulkEnabled] = useState<HoursValueKey[]>([]);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkController, setBulkController] = useState<OverlayController | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewScope, setPreviewScope] = useState<'current' | 'export'>('current');
  const [previewRows, setPreviewRows] = useState<ReviewRow[]>([]);
  const [previewError, setPreviewError] = useState<ErrorLike | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const rootRef = useRef<HTMLElement | null>(null);
  // 守卫的 isBusy 必须读 ref：Surface 的 close effect 在子组件里先跑，父组件
  // 更新 useDrawerDraft 闭包的 effect 后跑，读 state 会拿到上一次提交的 busy=true
  // 而永久拒绝关闭（NOTES §11.30 的同款陷阱）。
  const editBusyRef = useRef(false);
  const bulkBusyRef = useRef(false);
  const focusPending = useRef(false);
  const previewRevision = useRef(0);
  const monthRef = useRef(month);

  const load = useCallback(
    ({ fresh }: { fresh: boolean }) => readHoursReview(eventId, { month: monthRef.current, fresh }),
    [eventId],
  );
  const { data: review, error, loading, loaded, reload } = useAsyncRegion<HoursReviewPayload>({ load });

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput), 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const blockReason = useCallback(
    (entry: ServiceLedgerRow): string => {
      if (archived) return '本周已归档，最终表只读。';
      if (!canReview) return '仅指定审核人可修改或批准时长。';
      if (eventStatus === '已结束' && supportsHoursSubmission(event)) return '活动已结束，仅可查看。';
      if (submission && submissionPhase !== 'submitted') return '整份时长表尚未提交或已退回。';
      return reviewBlockReason(entry, actor, superAdmin);
    },
    [archived, canReview, eventStatus, event, submission, submissionPhase, actor, superAdmin],
  );
  const canEdit = useCallback((entry: ServiceLedgerRow) => !blockReason(entry), [blockReason]);

  const visible = useMemo(
    () =>
      review
        ? reviewGroups(review, {
            board,
            boardEvents: bloodBoard?.events ?? [],
            filter,
            search,
            sort,
            direction: sortDirection === 'desc' ? -1 : 1,
          })
        : [],
    [review, board, bloodBoard, filter, search, sort, sortDirection],
  );
  const entriesOf = useCallback(
    (group: ReviewGroup): ServiceLedgerRow[] =>
      group.ids.map((id) => review?.entries.find((entry) => entry._id === id)).filter((entry): entry is ServiceLedgerRow => Boolean(entry)),
    [review],
  );
  const nameOf = useCallback((id: string) => text(review?.entries.find((entry) => entry._id === id)?.['姓名']) || id, [review]);

  // 原生在每次 render 里剔除不再可审核的勾选（hours-workspace.js:96-97）。
  useEffect(() => {
    const allowed = new Set(visible.filter((group) => entriesOf(group).some(canEdit)).map((group) => group.ids[0]));
    setSelected((previous) => {
      const next = new Set([...previous].filter((id) => allowed.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [visible, entriesOf, canEdit]);

  useEffect(() => {
    if (!review || !focusPending.current) return;
    focusPending.current = false;
    rootRef.current?.scrollIntoView({ block: 'start' });
  }, [review]);

  useImperativeHandle(
    ref,
    () => ({
      isSaving: () => busy,
      hasUnsaved: () => busy,
      focusWorkspace: () => {
        if (review) rootRef.current?.scrollIntoView({ block: 'start' });
        else focusPending.current = true;
      },
    }),
    [busy, review],
  );

  const editGuard = useDrawerDraft(editController, { isBusy: () => editBusyRef.current });
  const bulkGuard = useDrawerDraft(bulkController, { isBusy: () => bulkBusyRef.current });

  const selectGroup = useCallback((id: string, checked: boolean) => {
    setRetryIds(null);
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const changeMonth = useCallback(
    (value: string) => {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
      monthRef.current = value;
      setMonth(value);
      setSelected(new Set());
      setRetryIds(null);
      void reload();
    },
    [reload],
  );

  const downloadWorkbook = useCallback(async (signal?: AbortSignal) => {
    const payload = archived ? await downloadBloodWeek(eventId, monthRef.current, signal) : await downloadHoursExport(eventId, monthRef.current, signal);
    download(payload.blob, dispositionFilename(payload.disposition, hoursExportFilename(event, monthRef.current)));
  }, [archived, download, event, eventId]);

  const { start: exportWorkbook, active: exporting, cancel: cancelExport } = useDownloadAction(
    downloadWorkbook,
    (message) => notify({ tone: 'error', title: '文件下载未完成', message }),
  );

  const approveSelection = useCallback(async () => {
    if (busy || !review) return;
    const items = visible
      .filter((group) => selected.has(group.ids[0]))
      .flatMap(entriesOf)
      .filter((entry) => canEdit(entry) && (!retryIds || retryIds.has(text(entry._id))))
      .map((entry) => ({ id: text(entry._id), expectedDigest: entry['核对摘要'] }));
    if (!items.length) {
      notify({ tone: 'warning', title: '请先勾选需要审核的名单' });
      return;
    }
    if (items.length > SERVICE_BATCH_LIMIT) {
      notify({ tone: 'warning', title: '一次最多审核200条服务记录，请减少勾选人数' });
      return;
    }
    setBusy(true);
    try {
      const out = await approveHours(eventId, { items, month });
      setApproveResult(out);
      const failedIds = out.failed ? new Set(out.results.filter((row) => !row.ok).map((row) => row.id)) : null;
      setRetryIds(failedIds);
      if (failedIds) {
        setSelected((previous) => {
          const next = new Set(previous);
          for (const group of visible) if (!group.ids.some((id) => failedIds.has(id))) next.delete(group.ids[0]);
          return next;
        });
        notify({ tone: 'warning', title: '部分记录未通过', message: failureMessages(out) });
      } else {
        setSelected(new Set());
        notify({ tone: 'success', title: `已通过 ${out.succeeded} 条服务记录` });
      }
      if (out.succeeded && !out.failed) setFilter('approved');
      await onSaved();
      await reload();
    } catch (caught) {
      notify({ tone: 'error', title: '审核未完成', message: (caught as Error)?.message });
    } finally {
      setBusy(false);
    }
  }, [busy, review, visible, selected, entriesOf, canEdit, retryIds, notify, eventId, month, onSaved, reload]);

  const editRecords: EditRecord[] =
    editing && review
      ? editing.ids
          .map((id) => review.entries.find((entry) => entry._id === id))
          .filter((entry): entry is ServiceLedgerRow => Boolean(entry))
          .map((entry) => {
            const registration = review.registrations.find((row) => row._id === entry['报名行ID']) ?? { _id: '' };
            const source = review.events.find((row) => row['活动ID'] === entry['活动ID']) ?? event;
            const reason = blockReason(entry);
            return { entry, registration, source, values: entryValues(entry, registration, source), editable: !reason, reason };
          })
      : [];
  const editForms = editRecords.filter((record) => record.editable);

  const openEdit = useCallback(
    (group: ReviewGroup) => {
      if (!review) return;
      const drafts: Record<string, HoursDraft> = {};
      const baseline: Record<string, string> = {};
      const digests: Record<string, string | undefined> = {};
      for (const id of group.ids) {
        const entry = review.entries.find((row) => row._id === id);
        if (!entry) continue;
        const registration = review.registrations.find((row) => row._id === entry['报名行ID']);
        const source = review.events.find((row) => row['活动ID'] === entry['活动ID']);
        const values = entryValues(entry, registration, source);
        drafts[id] = makeHoursDraft(values);
        baseline[id] = JSON.stringify(values);
        digests[id] = entry['核对摘要'];
      }
      setEditDrafts(drafts);
      setEditBaseline(baseline);
      setEditDigests(digests);
      setEditResult(null);
      setEditError(null);
      setEditing(group);
    },
    [review],
  );

  const saveEdit = useCallback(async () => {
    if (editBusy || !editing || !review) return;
    const invalid = editForms
      .map((record) => {
        const id = text(record.entry._id);
        const message = hoursDraftError(editDrafts[id] ?? makeHoursDraft(record.values));
        return message ? { id, message } : null;
      })
      .find(Boolean);
    if (invalid) {
      setEditError(invalid);
      return;
    }
    const changed = editForms.filter((record) => {
      const id = text(record.entry._id);
      const draft = editDrafts[id];
      return draft && JSON.stringify(draftValues(draft)) !== editBaseline[id];
    });
    if (!changed.length) {
      setEditing(null);
      return;
    }
    setEditError(null);
    editBusyRef.current = true;
    setEditBusy(true);
    setBusy(true);
    try {
      const out = await editHours(eventId, {
        month,
        items: changed.map((record) => {
          const id = text(record.entry._id);
          return { id, expectedDigest: editDigests[id], details: detailsOf(draftValues(editDrafts[id])) };
        }),
      });
      const digests = { ...editDigests };
      const baseline = { ...editBaseline };
      for (const row of out.results.filter((item) => item.ok)) {
        digests[row.id] = row.result?.['核对摘要'];
        const draft = editDrafts[row.id];
        if (draft) baseline[row.id] = JSON.stringify(draftValues(draft));
      }
      setEditDigests(digests);
      setEditBaseline(baseline);
      setEditResult(out.failed ? out : null);
      if (out.failed) {
        notify({ tone: 'warning', title: `已保存 ${out.succeeded} 条，${out.failed} 条未保存`, message: failureMessages(out) });
      } else {
        editGuard?.markSaved();
        editBusyRef.current = false;
        setEditBusy(false);
        setBusy(false);
        setEditing(null);
        notify({ tone: 'success', title: '已保存修改，汇总与预览已更新，仍待审核' });
      }
      setSelected(new Set());
      await onSaved();
      await reload();
    } catch (caught) {
      notify({ tone: 'error', title: '保存未完成，输入已保留', message: (caught as Error)?.message });
    } finally {
      editBusyRef.current = false;
      setEditBusy(false);
      setBusy(false);
    }
  }, [editBusy, editing, review, editForms, editDrafts, editBaseline, editDigests, editGuard, eventId, month, notify, onSaved, reload]);

  const openBulk = useCallback(() => {
    if (!review) return;
    const entries = visible.filter((group) => selected.has(group.ids[0])).flatMap(entriesOf).filter(canEdit);
    if (!entries.length) {
      notify({ tone: 'warning', title: '请先勾选需要批量修改的名单' });
      return;
    }
    if (entries.length > SERVICE_BATCH_LIMIT) {
      notify({ tone: 'warning', title: '每次最多修改200条服务记录，请减少勾选人数' });
      return;
    }
    const first = entries[0];
    const firstRegistration = review.registrations.find((row) => row._id === first['报名行ID']);
    const firstEvent = review.events.find((row) => row['活动ID'] === first['活动ID']);
    const firstGroup = visible.find((group) => selected.has(group.ids[0]));
    const values = { ...entryValues(first, firstRegistration, firstEvent), dates: firstGroup?.row.正式工作日期 ?? '' };
    const items = entries.map((entry) => ({
      id: text(entry._id),
      expectedDigest: entry['核对摘要'],
      details: detailsOf(
        entryValues(
          entry,
          review.registrations.find((row) => row._id === entry['报名行ID']),
          review.events.find((row) => row['活动ID'] === entry['活动ID']),
        ),
      ),
    }));
    setBulkItems(items);
    setBulkPending(items);
    setBulkBase(values);
    setBulkDraft(makeHoursDraft(values));
    setBulkEnabled([]);
    setBulkError(null);
    setBulkOpen(true);
  }, [review, visible, selected, entriesOf, canEdit, notify]);

  const saveBulk = useCallback(async () => {
    if (bulkBusy || !bulkPending.length) return;
    if (!bulkEnabled.length) {
      setBulkError(BULK_FIELD_EMPTY_ERROR);
      return;
    }
    // 原生 bulkHoursFields.valid() 只对勾选字段 reportValidity；未勾选字段沿用
    // 首条明细的既有值，因此校验也只落在勾选键上。
    const invalid = hoursValuesError({ ...bulkBase, ...patchOf(bulkEnabled, bulkDraft) });
    if (invalid) {
      setBulkError(invalid);
      return;
    }
    setBulkError(null);
    bulkBusyRef.current = true;
    setBulkBusy(true);
    setBusy(true);
    const patch = patchOf(bulkEnabled, bulkDraft);
    const items = bulkPending.map((entry) => ({ ...entry, details: { ...entry.details, ...patch } }));
    try {
      const out = await editHours(eventId, { month, items });
      const succeeded = new Set(out.results.filter((row) => row.ok).map((row) => row.id));
      const remaining = bulkPending.filter((entry) => !succeeded.has(entry.id));
      setBulkPending(remaining);
      if (out.failed) {
        notify({ tone: 'warning', title: `已保存 ${out.succeeded} 条，${out.failed} 条未保存`, message: failureMessages(out) });
      } else {
        bulkGuard?.markSaved();
        bulkBusyRef.current = false;
        setBulkBusy(false);
        setBusy(false);
        setBulkOpen(false);
        notify({ tone: 'success', title: `已批量保存 ${out.succeeded} 条修改，仍待审核` });
      }
      setSelected(new Set());
      await onSaved();
      await reload();
    } catch (caught) {
      notify({ tone: 'error', title: '批量修改未完成，输入已保留', message: (caught as Error)?.message });
    } finally {
      bulkBusyRef.current = false;
      setBulkBusy(false);
      setBusy(false);
    }
  }, [bulkBusy, bulkPending, bulkEnabled, bulkDraft, bulkBase, bulkGuard, eventId, month, notify, onSaved, reload]);

  const showPreview = useCallback(
    async (scope: 'current' | 'export', currentRows: ReviewRow[]) => {
      const revision = ++previewRevision.current;
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const rows = scope === 'export' ? (await readExportPreview(eventId, monthRef.current)).rows : currentRows;
        if (revision !== previewRevision.current) return;
        setPreviewRows(rows);
      } catch (caught) {
        if (revision === previewRevision.current) setPreviewError(caught as ErrorLike);
      } finally {
        if (revision === previewRevision.current) setPreviewLoading(false);
      }
    },
    [eventId],
  );

  const openPreview = useCallback(() => {
    if (!review) return;
    setPreviewScope('current');
    setPreviewOpen(true);
    void showPreview('current', visible.map((group) => group.row));
  }, [review, showPreview, visible]);

  const archiveWeek = useCallback(async () => {
    if (busy || !review) return;
    if (
      !(await confirmAction({
        title: '导出并结束本周？',
        description: ARCHIVE_DESCRIPTION,
        confirmLabel: '导出并归档',
      }))
    )
      return;
    setBusy(true);
    try {
      await archiveBloodWeek(eventId);
      try {
        await downloadWorkbook();
      } catch (caught) {
        notify({ tone: 'error', title: '本周已归档，下载失败，可从历史活动重新下载', message: (caught as Error)?.message });
      }
      notify({ tone: 'success', title: '本周已归档，可在历史活动下载最终表' });
      await onSaved();
    } catch (caught) {
      notify({ tone: 'error', title: '本周尚未归档', message: (caught as Error)?.message });
    } finally {
      setBusy(false);
    }
  }, [busy, review, eventId, downloadWorkbook, notify, onSaved]);

  const openManual = useCallback(() => {
    if (busy || !review) return;
    const events = bloodBoard ? bloodBoard.events : review.events;
    const positions: ManualHoursPosition[] = events.filter(bookable).map((row) => ({ id: row._id, name: positionOptionLabel(row), event: row }));
    manualHours.open({
      key: eventId,
      resume: review.pendingManual?.[0],
      positions,
      submit: (body: HoursParticipantInput) => addHoursParticipant(eventId, { ...body, ...(monthRef.current ? { month: monthRef.current } : {}) }),
      onSaving: setBusy,
      onSaved: async () => {
        setFilter('todo');
        await onSaved();
        await reload();
      },
    });
  }, [busy, review, bloodBoard, manualHours, eventId, onSaved, reload]);

  const addHidden = archived || !canReview || (eventStatus === '已结束' && !blood);
  const exportHidden = !archived && !canReview;
  const archiveHidden = !bloodBoard || archived || !canReview;
  const selectAllHidden = board && !boardSelecting;
  const approveHidden = bloodBoard ? board && !boardSelecting : !selected.size;
  const selectionHidden = !selected.size;
  const selectAllDisabled = busy || !visible.some((group) => entriesOf(group).some(canEdit));
  const selectAllTitle =
    selectAllDisabled && !busy ? (canReview ? '当前没有可审核记录' : '当前账号无本周终审权限，请由对应分管主席团操作') : undefined;
  const counts = `${
    bloodBoard ? (scheduledSession(event) ? '所选周排班服务' : '所选周献血车服务') : month ? `${month} 献血车全部场次` : '本次活动'
  } · ${visible.length} 人 / ${visible.reduce((total, group) => total + group.ids.length, 0)} 条服务记录。`;

  const recordRows: ServiceRecordRow[] = visible.map((group) => {
    const entries = entriesOf(group);
    const enabled = entries.some(canEdit);
    return {
      id: group.ids[0],
      name: group.row.姓名,
      studentId: group.row.学号,
      context: group.ids.length > 1 ? `合并 ${group.ids.length} 次服务` : '',
      status: statusText(entries, Boolean(bloodBoard)),
      tone: entries.every(isApproved) ? 'success' : 'error',
      hours: {
        serviceHours: hourValue(group.row.服务时长),
        trainingHours: hourValue(group.row.培训时长),
        travelHours: hourValue(group.row.交通时长),
      },
      enabled,
      action: enabled ? '编辑信息' : '查看明细',
    };
  });

  const boardRows: BloodBoardRow[] = visible.map((group) => {
    const entry = review?.entries.find((row) => row._id === group.ids[0]);
    return {
      id: group.ids[0],
      activityId: text(entry?.['活动ID']),
      name: group.row.姓名,
      studentId: group.row.学号,
      registration: review?.registrations.find((row) => row._id === entry?.['报名行ID']) ?? { _id: '' },
    };
  });
  const boardGroupOf = (id: string) => visible.find((group) => group.ids[0] === id);

  const rowKeys = new Map(visible.map((group) => [group.row, group.ids[0]]));

  const columns: DataTableColumn<ReviewRow>[] = [
    {
      key: 'select',
      label: '选择',
      sortable: false,
      render: (row) => {
        const group = visible.find((item) => item.row === row);
        if (!group) return '—';
        const entries = entriesOf(group);
        if (!entries.some(canEdit)) return '—';
        return (
          <Checkbox
            label={<span className="sr-only">{`选择${row.姓名}`}</span>}
            checked={selected.has(group.ids[0])}
            disabled={busy}
            onCheckedChange={(checked) => selectGroup(group.ids[0], checked === true)}
          />
        );
      },
    },
    {
      key: 'name',
      label: '姓名',
      strong: true,
      render: (row) => {
        const group = visible.find((item) => item.row === row);
        const merged = (group?.ids.length ?? 0) > 1;
        return (
          <div className={bloodBoard ? 'blood-hours-name' : 'stack-1'}>
            <strong>{row.姓名}</strong>
            {merged ? (
              <span
                className={bloodBoard ? 'blood-hours-count' : 'service-aggregate-mark'}
                title={`共 ${group?.ids.length ?? 0} 次服务`}
              >
                {bloodBoard ? String(group?.ids.length ?? 0) : `合并 ${group?.ids.length ?? 0} 次`}
              </span>
            ) : null}
          </div>
        );
      },
    },
    { key: 'id', label: '学号', className: 'service-student-id', render: (row) => row.学号 },
    { key: 'department', label: '院系', sortable: false, render: (row) => row.院系 || '未填写' },
    {
      key: 'location',
      label: '具体工作地点',
      sortable: false,
      render: (row) => <span title={row.具体工作地点}>{row.具体工作地点}</span>,
    },
    {
      key: 'dates',
      label: '正式工作日期',
      sortable: false,
      render: (row) => <span title={row.正式工作日期}>{row.正式工作日期}</span>,
    },
    { key: 'service', label: '服务时长', className: 'service-duration-value', render: (row) => row.服务时长 ?? 0 },
    { key: 'training', label: '培训时长', className: 'service-duration-value', render: (row) => row.培训时长 ?? 0 },
    { key: 'travel', label: '交通时长', className: 'service-duration-value', render: (row) => row.交通时长 ?? 0 },
    {
      key: 'work',
      label: '志愿者工作内容',
      sortable: false,
      render: (row) => <span title={row.志愿者具体工作内容}>{row.志愿者具体工作内容}</span>,
    },
    { key: 'remark', label: '备注', sortable: false, render: (row) => row.备注 || '—' },
    {
      key: 'status',
      label: '状态',
      sortable: false,
      render: (row) => {
        const group = visible.find((item) => item.row === row);
        const entries = group ? entriesOf(group) : [];
        return (
          <Badge tone={entries.every(isApproved) ? 'success' : 'error'} className="whitespace-pre-line">
            {statusText(entries, Boolean(bloodBoard))}
          </Badge>
        );
      },
    },
  ];

  const previewColumns: DataTableColumn<ReviewRow>[] = (review?.columns ?? []).map((key) => ({
    key,
    label: key,
    strong: key === '姓名',
    sortable: false,
  }));

  const monthField =
    blood && !bloodBoard ? (
      <Field
        label="献血车汇总月份"
        name="hours-month"
        type="month"
        required
        disabled={busy}
        value={month}
        onInput={(change) => changeMonth(change.target.value)}
      />
    ) : null;

  const addButton = (
    <Button disabled={busy || !review} onClick={openManual}>
      手动添加人员
    </Button>
  );
  const previewButton = <Button onClick={openPreview}>在线预览</Button>;
  const exportButton = exporting ? <Button onClick={cancelExport}>取消下载</Button> : <Button onClick={exportWorkbook}>{archived ? '下载最终表' : '导出 Excel'}</Button>;
  const archiveButton = (
    <Button variant="primary" loading={busy} disabled={busy || !review} onClick={() => void archiveWeek()}>
      导出并结束本周
    </Button>
  );

  const moreMenu = (
    <ObjectMenu
      label="补录与分批导出"
      trigger={<Button variant="secondary">补录与分批导出</Button>}
      items={[
        // 原生把同一批 addPerson/exportButton 节点塞进 .blood-more-menu，
        // 它们的 hidden 仍然生效，所以这里按同样的可见性过滤条目。
        ...(addHidden ? [] : [{ label: '手动添加人员', disabled: busy || !review, onSelect: openManual }]),
        ...(exportHidden ? [] : [{ label: archived ? '下载最终表' : '导出 Excel', onSelect: () => void exportWorkbook() }]),
        ...(canReview ? [] : [{ heading: true, label: NO_REVIEW_NOTICE }]),
      ]}
    />
  );

  const totalHours = (records: EditRecord[], key: '服务时长' | '培训时长' | '交通时长') =>
    records.reduce((sum, record) => sum + (Number(record.entry[key]) || 0), 0);

  return (
    <section
      ref={rootRef}
      className={`service-workspace stack-4${bloodBoard ? ' blood-hours-list' : ''}`}
      aria-label="时长审核与导出"
    >
      <header className="service-heading service-review-heading">
        <div className="stack-2">
          <h3 className="t-h3 text-ink">时长审核与导出</h3>
        </div>
        <div className="service-primary-actions">
          {boardSwitcher}
          {bloodBoard ? null : monthField}
          {!bloodBoard || archived ? (
            <>
              {addHidden ? null : addButton}
              {previewButton}
              {exportHidden ? null : exportButton}
            </>
          ) : (
            <>
              {previewButton}
              {archiveHidden ? null : archiveButton}
              {exporting ? exportButton : moreMenu}
            </>
          )}
        </div>
      </header>

      <p className="t-caption t-muted">{counts}</p>
      {bloodBoard && !canReview && !archived ? <Notice tone="neutral">{NO_REVIEW_BOARD_NOTICE}</Notice> : null}

      <div className={bloodBoard ? 'blood-hours-operations' : 'service-table-operations'}>
        <div className={bloodBoard ? 'blood-hours-filters' : 'service-tools service-tools--review'}>
          {boardWeekPicker}
          <Field
            label="记录搜索"
            name="hours-search"
            type="search"
            placeholder="姓名、学号或院系"
            autoComplete="off"
            value={searchInput}
            onInput={(change) => setSearchInput(change.target.value)}
          />
          <Field
            label="状态筛选"
            name="hours-filter"
            options={FILTER_OPTIONS}
            value={filter}
            onInput={(change) => setFilter(change.target.value)}
          />
          {bloodBoard ? monthField : null}
          {bloodBoard ? (
            <div className="blood-inline-selection">
              {board ? null : (
                <Button
                  onClick={() => {
                    setBoardSelecting((previous) => !previous);
                    setSelected(new Set());
                  }}
                >
                  {boardSelecting ? '退出批量操作' : '批量操作'}
                </Button>
              )}
            </div>
          ) : null}
        </div>
        <div className={bloodBoard ? 'blood-hours-selection' : 'service-selection-tools'}>
          <span aria-label={`已选 ${selected.size} 人，仅处理其中待审核记录`}>{`已选 ${selected.size} 人`}</span>
          {selectAllHidden ? null : (
            <Button disabled={selectAllDisabled} title={selectAllTitle} onClick={() => {
              setRetryIds(null);
              setSelected((previous) => {
                const next = new Set(previous);
                for (const group of visible) if (entriesOf(group).some(canEdit)) next.add(group.ids[0]);
                return next;
              });
            }}>
              全选当前可审核名单
            </Button>
          )}
          {selectionHidden ? null : (
            <Button
              variant="ghost"
              disabled={busy || !selected.size}
              onClick={() => {
                setRetryIds(null);
                setSelected(new Set());
              }}
            >
              取消选择
            </Button>
          )}
          {selectionHidden ? null : (
            <Button className="service-edit-button" variant="secondary" disabled={busy || !selected.size} onClick={openBulk}>
              批量修改
            </Button>
          )}
          {approveHidden ? null : (
            <Button variant="primary" loading={busy} disabled={busy || !selected.size} onClick={() => void approveSelection()}>
              {retryIds?.size ? '重试未通过记录' : '审核通过'}
            </Button>
          )}
        </div>
      </div>

      <div aria-live="polite">
        {approveResult ? (
          <div className="stack-2">
            <Notice tone={approveResult.failed ? 'warning' : 'success'}>
              {`通过 ${approveResult.succeeded} 条服务记录，${approveResult.failed} 条未完成。${failureMessages(approveResult)}`}
            </Notice>
            {approveResult.failed ? (
              <ul className="service-failures">
                {failureLines(approveResult, nameOf).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="service-content stack-3">
        {loading && !loaded ? <Notice tone="neutral">正在加载复核表…</Notice> : null}
        {error ? <ErrorState title="加载失败" error={error} onRetry={() => void reload()} /> : null}
        {review?.pendingManual?.length ? <Notice tone="warning">{PENDING_MANUAL_NOTICE}</Notice> : null}
        {review && !visible.length && !board ? (
          <EmptyState title="当前没有符合条件的记录" description="可切换状态、月份或清空筛选。" />
        ) : null}
        {review && board ? (
          <BloodPhaseBoard
            events={boardEvents}
            rows={boardRows}
            selected={selected}
            phase="时长审核"
            batchMode={boardSelecting}
            scrollLeft={boardScrollLeft}
            onScrollLeft={setBoardScrollLeft}
            onBatchMode={(next) => {
              setBoardSelecting(next);
              setSelected(new Set());
            }}
            enabled={(row) => {
              const group = boardGroupOf(row.id);
              return group ? entriesOf(group).some(canEdit) : false;
            }}
            label={(row) => {
              const group = boardGroupOf(row.id);
              return group ? statusText(entriesOf(group), true) : '';
            }}
            onOpen={(row) => {
              const group = boardGroupOf(row.id);
              if (group) openEdit(group);
            }}
            onSelect={selectGroup}
          />
        ) : null}
        {review && !board && visible.length ? (
          <>
            <div className="md:hidden">
              <ServiceRecordTable rows={recordRows} selected={selected} busy={busy} open={(row) => {
                const group = boardGroupOf(row.id);
                if (group) openEdit(group);
              }} onSelect={selectGroup} />
            </div>
            <DataTable
              className="service-table-scroll service-table-scroll--review hidden md:flex"
              columns={columns}
              rows={visible.map((group) => group.row)}
              getKey={(row) => rowKeys.get(row) ?? `${row.姓名}:${row.学号}`}
              searchable={false}
              countLabel={(count) => `${count} 人`}
              initialSort={null}
              // 原生只有表头 sortHeader 能改排序（:279-284 的 Field/Button 从未挂载）。
              // 排序真相只有一份：表头回写 state，visible 重算，手机卡与看板共用同一顺序。
              onStateChange={({ sort: next }) => {
                setSort(next?.key ?? 'time');
                setSortDirection(next?.direction ?? 'asc');
              }}
              buildRowAction={(row) => {
                const group = visible.find((item) => item.row === row);
                const enabled = group ? entriesOf(group).some(canEdit) : false;
                return (
                  <Button
                    size="sm"
                    className={enabled ? (bloodBoard ? 'blood-hours-edit' : 'service-edit-button') : undefined}
                    onClick={() => {
                      if (group) openEdit(group);
                    }}
                  >
                    {enabled ? (bloodBoard ? '编辑' : '编辑信息') : '查看明细'}
                  </Button>
                );
              }}
            />
          </>
        ) : null}
      </div>

      <Surface
        open={editing !== null}
        title={`${editing?.row.姓名 ?? ''} · 服务明细`}
        width={960}
        workspace
        className="field-edit-dialog service-detail-dialog"
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onController={setEditController}
        footer={
          editForms.length ? (
            <Button variant="primary" loading={editBusy} onClick={() => void saveEdit()}>
              保存修改
            </Button>
          ) : null
        }
      >
        {editing ? (
          <div className="service-detail-editor stack-4">
            <div className="service-detail-identity">
              <div className="service-detail-identity__main stack-1">
                <h3 className="service-detail-identity__name t-h3 text-ink">{editing.row.姓名 || '未提供姓名'}</h3>
                <p className="service-detail-identity__meta t-caption t-muted">
                  {[editing.row.院系, `学号 ${editing.row.学号 || '未提供'}`].filter(Boolean).join(' · ')}
                </p>
              </div>
              <dl className="service-detail-identity__stats">
                <div>
                  <dt className="t-caption t-muted">服务记录</dt>
                  <dd className="t-secondary">{`${editRecords.length} 条`}</dd>
                </div>
                <div>
                  <dt className="t-caption t-muted">服务时长合计</dt>
                  <dd className="t-secondary">{`${totalHours(editRecords, '服务时长')} 小时`}</dd>
                </div>
                <div>
                  <dt className="t-caption t-muted">培训 / 交通</dt>
                  <dd className="t-secondary">{`${totalHours(editRecords, '培训时长')} / ${totalHours(editRecords, '交通时长')} 小时`}</dd>
                </div>
              </dl>
            </div>
            <Notice tone="neutral">{EDIT_HINT}</Notice>
            {editRecords.map((record, index) => {
              const id = text(record.entry._id);
              const draft = editDrafts[id] ?? makeHoursDraft(record.values);
              return (
                <section className="service-detail-record stack-3" key={id}>
                  <header className="service-detail-record__head">
                    <div className="service-detail-record__title stack-1">
                      <span className="service-detail-record__index t-caption t-faint">{`记录 ${index + 1}`}</span>
                      <h3 className="service-detail-record__date t-title text-ink">
                        {`${record.registration['报名日期'] ?? ''} ${record.registration['报名时段'] ?? ''}`}
                      </h3>
                      <p className="service-detail-record__event t-caption t-muted">{record.source['活动名称']}</p>
                    </div>
                    <Badge tone={isApproved(record.entry) ? 'success' : 'warning'}>{record.entry['状态'] || '待审核'}</Badge>
                  </header>
                  {record.editable ? (
                    <HoursFields
                      draft={draft}
                      disabled={editBusy}
                      error={editError?.id === id ? editError.message : null}
                      namePrefix={`record-${id}`}
                      onChange={(next) => {
                        setEditError(null);
                        setEditDrafts((previous) => ({ ...previous, [id]: next }));
                      }}
                    />
                  ) : (
                    <>
                      <Notice tone="neutral">{record.reason}</Notice>
                      <dl className="service-detail-readonly">
                        <div>
                          <dt className="t-caption t-muted">地点</dt>
                          <dd className="t-secondary">{record.values.location || '未提供'}</dd>
                        </div>
                        <div>
                          <dt className="t-caption t-muted">日期</dt>
                          <dd className="t-secondary">{record.values.dates || '未提供'}</dd>
                        </div>
                        <div>
                          <dt className="t-caption t-muted">服务 / 培训 / 交通</dt>
                          <dd className="t-secondary">{`${record.values.serviceHours} / ${record.values.trainingHours} / ${record.values.travelHours} 小时`}</dd>
                        </div>
                        <div>
                          <dt className="t-caption t-muted">工作内容</dt>
                          <dd className="t-secondary">{record.values.work || '未提供'}</dd>
                        </div>
                        <div>
                          <dt className="t-caption t-muted">备注</dt>
                          <dd className="t-secondary">{record.values.remark || '无'}</dd>
                        </div>
                      </dl>
                    </>
                  )}
                  {record.entry['修订人'] ? (
                    <p className="service-detail-record__revision t-caption t-faint">
                      {`最近修改：${record.entry['修订人']} · ${record.entry['修订时间'] ?? ''}`}
                    </p>
                  ) : null}
                </section>
              );
            })}
            <div className="stack-2" role="status">
              {editResult ? (
                <>
                  <Notice tone="warning">{`已保存 ${editResult.succeeded} 条，以下记录未完成`}</Notice>
                  <ul className="service-failures">
                    {failureLines(editResult, nameOf).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </Surface>

      <Surface
        open={bulkOpen}
        title={`批量修改 ${bulkItems.length} 条服务记录`}
        description={BULK_DESCRIPTION}
        width={720}
        onOpenChange={(open) => {
          if (!open) setBulkOpen(false);
        }}
        onController={setBulkController}
        footer={
          <Button variant="primary" loading={bulkBusy} onClick={() => void saveBulk()}>
            {`保存 ${bulkPending.length} 条修改`}
          </Button>
        }
      >
        <BulkHoursFields
          draft={bulkDraft}
          enabled={bulkEnabled}
          disabled={bulkBusy}
          error={bulkError}
          onChange={setBulkDraft}
          onEnabledChange={(next) => {
            setBulkEnabled(next);
            setBulkError(null);
          }}
        />
      </Surface>

      <Modal
        open={previewOpen}
        title="志愿时长录入表 · 在线预览"
        width={1440}
        className="service-preview-modal"
        onOpenChange={(open) => {
          if (!open) setPreviewOpen(false);
        }}
      >
        <div className="stack-3">
          <Field
            label="预览范围"
            name="hours-preview-scope"
            value={previewScope}
            options={[
              { value: 'current', label: '当前筛选名单（审核前可看）' },
              { value: 'export', label: '已通过名单（实际导出内容）' },
            ]}
            onInput={(change) => {
              const scope = change.target.value === 'export' ? 'export' : 'current';
              setPreviewScope(scope);
              void showPreview(scope, visible.map((group) => group.row));
            }}
          />
          {previewLoading ? <Notice tone="neutral">正在加载预览…</Notice> : null}
          {previewError ? <Notice tone="warning">{previewError.message || '加载失败'}</Notice> : null}
          {!previewLoading && !previewError ? (
            <>
              <p className="t-secondary text-ink-secondary">
                {`共 ${previewRows.length} 人，每人一行。${previewScope === 'export' ? '与实际Excel导出内容一致。' : '当前筛选范围，含尚未通过的记录。'}`}
              </p>
              <DataTable
                rows={previewRows}
                columns={previewColumns}
                getKey={(row) => `${row.姓名}:${row.学号}`}
                searchable={false}
                mobileCards
                countLabel={(count) => `${count} 人`}
              />
            </>
          ) : null}
        </div>
      </Modal>
    </section>
  );
});

export type { HoursHandle, HoursEmbedProps };