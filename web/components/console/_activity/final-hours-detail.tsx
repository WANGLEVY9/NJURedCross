'use client';

/**
 * 分支 6：分工时长终审 / 已结束归档（切片 C 独占）
 * —— 原生 activity-final-hours-workspace.js
 *
 * 触发条件（SPEC §2.3）：`stage ∈ {时长审核, 已结束}` 且 `config.workspaceSubmission`
 * 且 `!scheduledSession`。
 *
 * 契约要点：
 *  - 列与列说明来自 shared 的 `FINAL_HOURS_COLUMNS` / `FINAL_HOURS_INSTRUCTIONS`，
 *    培训时长取整用 `finalTrainingHours`（不足半小时记 0，否则四舍五入到整小时）。
 *  - F3 `final-hours-export` 的 body **只有 token**；F4 下载走 `requestBlob`，
 *    文件名取 `filename*=UTF-8''`；R11 `hours-supplement-confirm` body **只有 rowId**。
 *  - F8 `hours-posting` 仅启用且已验证的超管；`admit` 原因 5–300 字，keys 去重后 1–100。
 *  - §5.1：写成功后只重取终审投影（它本身就是权威台账），不重建整页；
 *    行内保存只替换该行，选择集保留。
 *  - §5.2：主区域失败 → `ErrorState` + 重试（原生降级成一个「活动信息查看」按钮），
 *    只读预览保留为**次级**入口。
 *  - §5.4：修改明细 / 手动添加人员 / 批量终审都是可编辑表单 → Drawer + `useDrawerDraft`；
 *    「完整分工时长表」是临时只读预览 + 不可逆导出确认 → 合规 Modal。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { FINAL_HOURS_COLUMNS, FINAL_HOURS_INSTRUCTIONS, finalTrainingHours } from '@njuredcross/shared/activity-final-hours';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { DownloadButton } from '@/components/console/download-button';
import { Checkbox } from '@/components/ui/controls';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { DefinitionList } from './activity-bits';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Modal, Sheet, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ReloadAction, useAsyncRegion } from '@/components/ui/async-region';
import { SkeletonRows } from '@/components/ui/skeleton';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { getSessionState, type ErrorLike } from '@/lib/api';
import { useCssVars } from '@/lib/use-css-vars';
import type { ActivityDetailProps, CatalogEvent } from './workspace-model';
import {
  addFinalHoursParticipant,
  confirmHoursSupplement,
  dispositionFilename,
  downloadFinalHours,
  exportFinalHours,
  postHours,
  readFinalHours,
  eventBase,
  retryFinalHoursMail,
  saveFinalHours,
  useRosterDownload,
  HOURS_POSTING_LIMIT,
  type FinalHoursPayload,
  type FinalHoursRow,
  type HoursProgressRow,
} from './roster-api';
import { useManualHoursDialog } from './manual-hours-dialog';
import { useInformationPreview } from './information-detail';

export interface FinalHoursDetailProps extends ActivityDetailProps {
  actionsNode?: ReactNode;
  onEditInformation?: (event: CatalogEvent, onSaved: () => void) => void;
  onPreviewInformation?: (event: CatalogEvent) => void;
  /** 超管「核对并确认入账」入口（切片 A 的 hours-sync 面板）。 */
  openPosting?: () => void;
}

const MAIL_NOTICE: Record<string, string> = {
  sent: '最终表附件及录入提醒已发送给负责人。',
  pending: '负责人邮件等待发送，最终表可直接下载。',
  failed: '负责人邮件暂未发送成功，最终表可直接下载。',
  unknown: '负责人邮件发送结果待核对，最终表可直接下载。',
};

const DETAIL_FIELDS = [
  ['serviceHours', '服务时长'],
  ['trainingHours', '培训时长（整数）'],
  ['travelHours', '交通时长'],
  ['location', '具体工作地点'],
  ['dates', '正式工作日期'],
  ['work', '工作内容'],
  ['remark', '备注'],
  ['reason', '未通过原因'],
] as const;

type DetailKey = (typeof DETAIL_FIELDS)[number][0] | 'decision';

function isValid(row: FinalHoursRow): boolean {
  return (
    row.decision === 'pass' &&
    Number(row.serviceHours ?? 0) + Number(row.trainingHours ?? 0) + Number(row.travelHours ?? 0) > 0
  );
}

function progressTone(row: HoursProgressRow): 'warning' | 'success' | 'info' {
  if (row.code === 'summary_failed' || row.code === 'conflict') return 'warning';
  return row.summarySynced ? 'success' : 'info';
}

export function FinalHoursDetail({
  row,
  sequence,
  onDirectorySync,
  actionsNode,
  onEditInformation,
  onPreviewInformation,
  openPosting,
}: FinalHoursDetailProps): ReactElement {
  const eventId = row.id;
  const event = row.event;
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();
  const narrow = useMediaQuery('(max-width: 720px)');
  const download = useRosterDownload();
  const Surface = narrow ? Sheet : Drawer;
  const previewInformation = useInformationPreview(eventId, event);

  const load = useCallback(({ fresh }: { fresh: boolean }) => readFinalHours(eventId, { fresh }), [eventId]);
  const { data, error, loading, loaded, refreshError, reload } = useAsyncRegion<FinalHoursPayload>({ load });
  const state = data?.result;
  const rows = useMemo(() => state?.rows ?? [], [state]);
  const ended = state?.status === 'exported';
  const canEdit = state?.canEdit === true;
  // 解构成局部量：React Compiler 对 `state?.token` 这类可选链会推断出更宽的
  // `state` 依赖，与手写 deps 不一致时会跳过优化。
  const rosterToken = state?.token;
  const positions = useMemo(() => state?.positions ?? [], [state]);
  const isSuperAdmin = getSessionState().user?.role === 'super_admin';

  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewToken = useRef<string | undefined>(undefined);

  const [editing, setEditing] = useState<FinalHoursRow | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [editEvidence, setEditEvidence] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editUncertain, setEditUncertain] = useState(false);
  const [editFeedback, setEditFeedback] = useState<string | null>(null);
  const [editController, setEditController] = useState<OverlayController | null>(null);

  const [batchOpen, setBatchOpen] = useState(false);
  const [batchDecision, setBatchDecision] = useState('pass');
  const [batchReason, setBatchReason] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchController, setBatchController] = useState<OverlayController | null>(null);

  const { open: openManualHours } = useManualHoursDialog();

  const [postingSelection, setPostingSelection] = useState<string[]>([]);
  const [postingReason, setPostingReason] = useState('');
  const [postingError, setPostingError] = useState<string | null>(null);

  const disposed = useRef(false);
  const loadKey = `${eventId}:${sequence}`;
  const lastLoadKey = useRef(loadKey);

  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
    };
  }, []);

  useEffect(() => {
    if (lastLoadKey.current === loadKey) return;
    lastLoadKey.current = loadKey;
    void reload();
  }, [loadKey, reload]);

  const validRows = useMemo(() => rows.filter(isValid), [rows]);
  const rejectedRows = useMemo(() => rows.filter((item) => item.decision !== 'pass'), [rows]);
  const mergedCount = rows.filter((item) => (item.memberIds ?? []).length > 1).length;
  const unconfirmed = useMemo(() => rows.filter((item) => item.manual && item.manualApproval === 'pending'), [rows]);
  const progress = useMemo(() => state?.hoursProgress ?? [], [state]);
  const pendingPosting = useMemo(
    () => (ended ? progress.filter((item) => item.needsPostingReview && item.sourceKey) : []),
    [ended, progress],
  );
  const postedCount = progress.filter((item) => item.hours && item.summarySynced).length;
  const progressTotal = progress.filter((item) => item.hours).length;
  const failedProgress = progress.filter((item) => item.code === 'summary_failed');

  // 选择集保留，只剔除已消失的行（§5.1）。
  useEffect(() => {
    const ids = new Set(rows.map((item) => item.id));
    setSelected((previous) => {
      const next = previous.filter((id) => ids.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [rows]);

  useEffect(() => {
    const keys = new Set(pendingPosting.map((item) => item.sourceKey ?? ''));
    setPostingSelection((previous) => {
      const next = previous.filter((key) => keys.has(key));
      return next.length === previous.length ? previous : next;
    });
  }, [pendingPosting]);

  const editGuard = useDrawerDraft(editController, { isBusy: () => editBusy });
  const batchGuard = useDrawerDraft(batchController, { isBusy: () => batchBusy });

  const afterWrite = useCallback(() => {
    onDirectorySync();
    void refreshTodos();
  }, [onDirectorySync, refreshTodos]);

  const openEdit = useCallback(
    (target: FinalHoursRow) => {
      if (busy || !canEdit || ended) return;
      const values: Record<string, string> = {};
      for (const [key] of DETAIL_FIELDS) values[key] = String(target[key] ?? '');
      values.decision = target.decision ?? 'pass';
      setEditValues(values);
      setEditEvidence(target.evidenceChecked === true);
      setEditUncertain(false);
      setEditFeedback(null);
      setEditing(target);
    },
    [busy, canEdit, ended],
  );

  const saveEdit = useCallback(async () => {
    if (editBusy || editUncertain || !editing) return;
    setEditBusy(true);
    setBusy(true);
    try {
      const item: Partial<FinalHoursRow> = { id: editing.id, evidenceChecked: editEvidence };
      for (const key of Object.keys(editValues) as DetailKey[]) item[key] = editValues[key];
      item.trainingHours = String(finalTrainingHours(editValues.trainingHours));
      await saveFinalHours(eventId, { token: rosterToken, items: [item] });
      editGuard?.markSaved();
      setEditBusy(false);
      setBusy(false);
      setEditing(null);
      await reload();
      afterWrite();
      notify({ tone: 'success', title: '明细已保存' });
    } catch (caught) {
      const status = (caught as ErrorLike)?.status;
      // 原生 :74：400/403 是确定性拒绝，不进入 uncertain；其余结果待核对。
      setEditUncertain(status !== 400 && status !== 403);
      setEditBusy(false);
      setBusy(false);
      setEditFeedback('填写内容已保留');
      notify({ tone: 'error', title: '请核对保存结果后重试', message: (caught as Error)?.message });
    }
  }, [afterWrite, editBusy, editEvidence, editGuard, editUncertain, editValues, editing, eventId, notify, reload, rosterToken]);

  const reconcileEdit = useCallback(async () => {
    if (editBusy) return;
    setEditBusy(true);
    try {
      await reload();
      setEditUncertain(false);
      setEditFeedback('已载入最新版本，请核对填写内容后保存');
    } catch (caught) {
      notify({ tone: 'error', title: '时长表仍待核对', message: (caught as Error)?.message });
    } finally {
      setEditBusy(false);
    }
  }, [editBusy, notify, reload]);

  const confirmSupplement = useCallback(
    async (target: FinalHoursRow) => {
      if (busy || !canEdit) return;
      const confirmed = await confirmAction({
        title: '确认这条补录？',
        description: `${target.name ?? ''} · ${target.studentId ?? ''} · 服务 ${target.serviceHours ?? 0} 小时`,
        confirmLabel: '确认补录',
      });
      if (!confirmed) return;
      setBusy(true);
      try {
        await confirmHoursSupplement(eventId, target.id);
        await reload();
        afterWrite();
        notify({ tone: 'success', title: '补录已确认，可计入导出' });
      } catch (caught) {
        notify({ tone: 'error', title: '补录确认失败', message: (caught as Error)?.message });
      } finally {
        setBusy(false);
      }
    },
    [afterWrite, busy, canEdit, eventId, notify, reload],
  );

  const saveBatch = useCallback(async () => {
    if (batchBusy || !selected.length) return;
    setBatchBusy(true);
    setBusy(true);
    try {
      // 整份选中记录一次 PATCH，保留各人实际时长与明细，只改终审结果。
      const items = rows
        .filter((item) => selected.includes(item.id))
        .map((item) => ({ id: item.id, decision: batchDecision, reason: batchReason.trim() }));
      await saveFinalHours(eventId, { token: rosterToken, items });
      batchGuard?.markSaved();
      setBatchBusy(false);
      setBusy(false);
      setBatchOpen(false);
      await reload();
      afterWrite();
      notify({ tone: 'success', title: '批量终审已保存' });
    } catch (caught) {
      setBatchBusy(false);
      setBusy(false);
      notify({ tone: 'error', title: '批量终审结果请刷新核对', message: (caught as Error)?.message });
    }
  }, [afterWrite, batchBusy, batchDecision, batchGuard, batchReason, eventId, notify, reload, rows, selected, rosterToken]);

  const downloadTable = useCallback(async (signal?: AbortSignal) => {
    const { blob, disposition } = await downloadFinalHours(eventId, signal);
    return download(blob, dispositionFilename(disposition, '分工时长表.xlsx'));
  }, [download, eventId]);

  const exportTable = useCallback(async () => {
    if (busy || !canEdit || ended || previewToken.current !== rosterToken) return;
    const confirmed = await confirmAction({
      title: '导出最终表并结束活动？',
      description: '导出后锁定最终表，并向负责人发送附件及录入提醒。',
      confirmLabel: '导出并结束',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await exportFinalHours(eventId, rosterToken);
      const next = await readFinalHours(eventId);
      if (disposed.current) return;
      if (next.result?.status === 'exported') {
        try {
          if (!(await downloadTable())) notify({ tone: 'warning', title: '浏览器拦截了下载，请允许弹出后重试' });
        } catch (caught) {
          notify({ tone: 'error', title: '最终表已归档，下载失败请重试', message: (caught as Error)?.message });
        }
        setBusy(false);
        setPreviewOpen(false);
      }
      await reload();
      afterWrite();
      notify({ tone: 'success', title: '最终表已归档，可在已结束页面下载' });
    } catch (caught) {
      notify({ tone: 'error', title: '导出结果请刷新核对', message: (caught as Error)?.message });
      try {
        await reload();
      } catch {
        // 权威刷新成功后下载入口仍然可用。
      }
    } finally {
      setBusy(false);
    }
  }, [afterWrite, busy, canEdit, downloadTable, ended, eventId, notify, reload, rosterToken]);

  const retryMail = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      await retryFinalHoursMail(eventId);
      await reload();
      afterWrite();
    } catch (caught) {
      notify({ tone: 'error', title: '邮件结果请刷新核对', message: (caught as Error)?.message });
    } finally {
      setBusy(false);
    }
  }, [afterWrite, busy, eventId, notify, reload]);

  const openAdd = useCallback(async () => {
    if (busy || !canEdit || ended || !positions.length) return;
    const loadLatest = async () => (await readFinalHours(eventId, { fresh: true })).result;
    setBusy(true);
    try {
      const latest = await loadLatest();
      if (disposed.current) return;
      if (!latest?.canEdit || latest.status === 'exported') {
        notify({ tone: 'warning', title: '当前时长表已不可补录，请刷新后核对' });
        return;
      }
      if (!latest.token || !latest.positions?.length) {
        notify({ tone: 'warning', title: '最新时长表缺少版本或岗位，请刷新后核对' });
        return;
      }
      openManualHours({
        key: `${eventBase(eventId)}/final-hours-download`,
        positions: latest.positions,
        resume: latest.pendingRequests?.[0],
        activity: { eventId, stage: 'final', token: latest.token, loadLatest },
        submit: (body) => addFinalHoursParticipant(eventId, body),
        onSaving: setBusy,
        onSaved: async () => {
          await reload();
          afterWrite();
        },
      });
    } catch (caught) {
      notify({ tone: 'error', title: '最新时长表读取失败，请重试；补录草稿仍保留', message: (caught as Error)?.message });
    } finally {
      setBusy(false);
    }
  }, [afterWrite, busy, canEdit, ended, eventId, notify, openManualHours, positions.length, reload]);

  const submitPosting = useCallback(
    async (keys: readonly string[], action: 'admit' | 'skip') => {
      if (busy || !keys.length) return;
      const text = postingReason.trim();
      if (action === 'admit' && (text.length < 5 || text.length > 300)) {
        setPostingError('请填写 5–300 字的入账说明');
        return;
      }
      const unique = [...new Set(keys)].slice(0, HOURS_POSTING_LIMIT);
      setPostingError(null);
      setBusy(true);
      try {
        const payload = await postHours(eventId, { action, keys: unique, reason: text });
        if (action === 'skip') notify({ tone: 'success', title: '已标记原表已录入' });
        else {
          const { posted, total, message } = payload.result ?? {};
          if (posted === total) notify({ tone: 'success', title: `已入账 ${posted ?? 0} 条` });
          else notify({ tone: 'warning', title: `已入账 ${posted ?? 0}/${total ?? 0} 条`, message: message });
        }
        await reload();
        afterWrite();
      } catch (caught) {
        notify({ tone: 'error', title: '处理入账失败', message: (caught as Error)?.message });
      } finally {
        setBusy(false);
      }
    },
    [afterWrite, busy, eventId, notify, postingReason, reload],
  );

  const tableWidth = useMemo(() => {
    // Generous floors accounting for cell padding + sort indicator so headers
    // like 分工时长表 / 实际培训时长/小时 and dates stay on a single line.
    const widths = ended
      ? [116, 148, 164, 164, 236, 276, 156, 156, 156, 220, 140]
      : [116, 148, 164, 164, 236, 276, 156, 156, 156, 220, 140, 224];
    return `${widths.reduce((sum, width) => sum + width, 0)}px`;
  }, [ended]);
  const tableRef = useCssVars<HTMLDivElement>({ '--final-hours-table-width': tableWidth });
  const progressRef = useCssVars<HTMLSpanElement>({
    '--activity-hours-progress': `${progress.length ? (postedCount / progress.length) * 100 : 0}%`,
  });

  const columns = useMemo<DataTableColumn<FinalHoursRow>[]>(() => {
    const list: DataTableColumn<FinalHoursRow>[] = FINAL_HOURS_COLUMNS.map(([key, label]) => ({
      key,
      label,
      className: `activity-final-hours-col-${key}`,
      value: (item) => (key === 'index' ? String(rows.indexOf(item) + 1) : String(item[key] ?? '')),
      render:
        key === 'name' && !ended
          ? (item) => (
              <div className="activity-hours-person row-2">
                <Checkbox
                  label={<span className="sr-only">{`选择${item.name ?? ''}`}</span>}
                  checked={selected.includes(item.id)}
                  disabled={busy || !canEdit}
                  onCheckedChange={(checked) =>
                    setSelected((previous) => (checked ? [...new Set([...previous, item.id])] : previous.filter((id) => id !== item.id)))
                  }
                />
                <div className="activity-hours-person__identity">
                  <span className="activity-hours-person__name" title={item.name}>
                    {item.name}
                  </span>
                  {(item.memberIds ?? []).length > 1 ? (
                    <span className="activity-hours-person__count t-caption" title="请逐场核对签到和时长">
                      {`${item.memberIds?.length} 场`}
                    </span>
                  ) : null}
                </div>
              </div>
            )
          : undefined,
    }));
    if (!ended) {
      list.push({
        key: 'review',
        label: '审核',
        className: 'activity-final-hours-col-review',
        render: (item) => {
          const approved = item.decision === 'pass';
          const pending = item.manual && item.manualApproval === 'pending';
          return (
            <div className="activity-final-hours-review">
              <div className="activity-final-hours-review__status">
                <StatusIndicator label={approved ? '通过' : '未通过'} tone={approved ? 'success' : 'error'} />
                {item.manual ? (
                  <span className="activity-final-hours-review__flag t-caption">{pending ? '补录 · 待确认' : '补录'}</span>
                ) : null}
              </div>
              <div className="activity-final-hours-review__actions row-2 row-wrap">
                {canEdit ? (
                  <Button size="sm" disabled={busy} onClick={() => openEdit(item)}>
                    修改明细
                  </Button>
                ) : null}
                {canEdit && pending ? (
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => void confirmSupplement(item)}>
                    确认补录
                  </Button>
                ) : null}
              </div>
            </div>
          );
        },
      });
    }
    return list;
  }, [busy, canEdit, confirmSupplement, ended, openEdit, rows, selected]);

  const previewColumns = useMemo<DataTableColumn<FinalHoursRow>[]>(
    () =>
      FINAL_HOURS_COLUMNS.map(([key, label], index) => ({
        key,
        label,
        className: `activity-final-hours-col-${key}`,
        value: (item) => (key === 'index' ? String(validRows.indexOf(item) + 1) : String(item[key] ?? '')),
        render:
          FINAL_HOURS_INSTRUCTIONS[index] && key !== 'index'
            ? (item) => (
                <span title={FINAL_HOURS_INSTRUCTIONS[index]}>{String(item[key] ?? '')}</span>
              )
            : undefined,
      })),
    [validRows],
  );

  return (
    <div className="activity-registration-workspace activity-final-hours-workspace stack-4">
      <div className="activity-draft-toolbar row-2 row-wrap">
        <Button
          variant="secondary"
          onClick={() => {
            if (!event) return;
            if (onPreviewInformation) onPreviewInformation(event);
            else void previewInformation();
          }}
        >
          活动信息查看
        </Button>
        {onEditInformation ? (
          <Button variant="secondary" onClick={() => event && onEditInformation(event, () => void reload())}>
            活动信息修改
          </Button>
        ) : null}
        <span className="activity-draft-toolbar__divider" aria-hidden />
        {ended ? (
          <DownloadButton
            variant="primary"
            loading={busy}
            onDownload={async (signal) => {
              setBusy(true);
              try {
                if (!(await downloadTable(signal))) notify({ tone: 'warning', title: '浏览器拦截了下载，请允许弹出后重试' });
              } finally {
                setBusy(false);
              }
            }}
          >
            下载时长表
          </DownloadButton>
        ) : (
          <>
            <Button disabled={busy || !canEdit || !positions.length} onClick={() => void openAdd()}>
              手动添加人员
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                previewToken.current = rosterToken;
                setPreviewOpen(true);
              }}
            >
              {canEdit ? '预览并导出' : '预览时长表'}
            </Button>
          </>
        )}
        <ReloadAction reload={reload} />
        {actionsNode}
      </div>

      {error ? <ErrorState title="分工时长表加载失败" error={error} onRetry={() => void reload()} /> : null}
      {loading && !loaded ? <SkeletonRows count={6} /> : null}
      {refreshError ? <ErrorState title="分工时长表刷新失败" error={refreshError} onRetry={() => void reload()} /> : null}

      {state ? (
        <div className="activity-registration-content">
          <div className="row-between row-wrap">
            <strong className="t-title text-ink">{ended ? '最终时长表' : '时长审核'}</strong>
            <span className="t-caption text-muted">{`共 ${rows.length} 人 · 通过 ${validRows.length} 人`}</span>
          </div>
          {mergedCount && !ended ? (
            <p className="t-caption text-muted">{`有 ${mergedCount} 人参加了多个场次，请核对每个场次的签到和时长后再确认合计。`}</p>
          ) : null}
          {state.sourceDrift && !ended ? (
            <Notice tone="info">时长初审提交后活动信息有改动；已逐人核对，参与与签到依据未变，本次按当前数据继续审核。</Notice>
          ) : null}
          {ended ? (
            <Notice tone={state.mailStatus === 'sent' ? 'success' : 'warning'}>
              {MAIL_NOTICE[state.mailStatus ?? ''] ?? '最终表已归档。'}
            </Notice>
          ) : null}
          {ended && ['pending', 'failed'].includes(state.mailStatus ?? '') ? (
            <div className="row-2">
              <Button size="sm" disabled={busy} onClick={() => void retryMail()}>
                重试负责人邮件
              </Button>
            </div>
          ) : null}

          {ended && isSuperAdmin && pendingPosting.length ? (
            <section className="stack-3 activity-hours-posting">
              <h3 className="activity-section-title t-h3 text-ink">{`待核对 ${pendingPosting.length} 条`}</h3>
              <p className="t-caption text-muted">原汇总表已有同名活动。新增班次请选择后确认，已计入原表的班次请标记已录入。</p>
              <div className="stack-2">
                {pendingPosting.map((item) => {
                  const hours = item.hours?.serviceHours;
                  const detail = [item.name, item.studentId, item.date, item.slot, hours == null ? '' : `服务 ${hours} 小时`]
                    .filter(Boolean)
                    .join(' · ');
                  const key = item.sourceKey ?? '';
                  return (
                    <div key={key} className="row-between row-wrap activity-hours-posting__row">
                      <Checkbox
                        label={detail}
                        checked={postingSelection.includes(key)}
                        disabled={busy}
                        onCheckedChange={(checked) =>
                          setPostingSelection((previous) => (checked ? [...new Set([...previous, key])] : previous.filter((id) => id !== key)))
                        }
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          void confirmAction({ title: '标记为原表已录入？', description: detail, confirmLabel: '标记已录入' }).then((ok) => {
                            if (ok) void submitPosting([key], 'skip');
                          });
                        }}
                      >
                        标记已录入
                      </Button>
                    </div>
                  );
                })}
              </div>
              <Field
                label="入账说明"
                name="postingReason"
                multiline
                rows={2}
                maxLength={300}
                placeholder="简述核对结果"
                disabled={busy}
                value={postingReason}
                error={postingError}
                onInput={(change) => {
                  setPostingReason(change.target.value);
                  setPostingError(null);
                }}
              />
              <div className="row-2">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || !postingSelection.length}
                  onClick={() => void submitPosting(postingSelection, 'admit')}
                >
                  {postingSelection.length ? `确认选中（${postingSelection.length}）` : '确认选中'}
                </Button>
              </div>
            </section>
          ) : null}

          {ended && progress.length ? (
            <div className="stack-2">
              <div className="activity-hours-progress">
                <div className="activity-hours-progress__head">
                  <div className="activity-hours-progress__title">
                    <strong>时长入账进度</strong>
                    <span className="t-caption text-muted">{`时长已入账 ${postedCount}/${progressTotal} 条 · ${progress.length - postedCount} 条待处理`}</span>
                  </div>
                  <span className="activity-hours-progress__count">{`${postedCount}/${progress.length}`}</span>
                </div>
                <div
                  className="activity-hours-progress__bar"
                  role="progressbar"
                  aria-label="时长入账进度"
                  aria-valuemin={0}
                  aria-valuemax={progress.length}
                  aria-valuenow={postedCount}
                >
                  <span ref={progressRef} />
                </div>
                <details className="activity-hours-progress__details">
                  <summary className="activity-hours-progress__toggle">
                    <span>查看人员入账进度</span>
                    <span className="activity-hours-progress__chevron" aria-hidden="true" />
                  </summary>
                  <div className="activity-hours-progress__body">
                    <ul className="activity-hours-progress__list">
                      {progress.map((item, index) => (
                        <li
                          key={item.sourceKey ?? index}
                          className="activity-hours-progress__row"
                          data-tone={progressTone(item)}
                          aria-label={`${item.name ?? ''} · ${item.studentId ?? ''} · ${item.label ?? ''}${item.reason ? ` · ${item.reason}` : ''}`}
                        >
                          <span className="activity-hours-progress__person">
                            <strong>{item.name || '未填写姓名'}</strong>
                            <span className="activity-hours-progress__student">{item.studentId || '—'}</span>
                          </span>
                          <span className="activity-hours-progress__state">{item.label || '待核对'}</span>
                          {item.reason ? (
                            <span className="activity-hours-progress__reason" title={item.reason}>
                              {item.reason}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </div>
              {failedProgress.some((item) => !item.needsPostingReview) && openPosting ? (
                <Button size="sm" variant="secondary" onClick={openPosting}>
                  核对并确认入账
                </Button>
              ) : null}
            </div>
          ) : null}

          {state.pendingManual ? (
            <Notice tone="warning">存在未完成的人员补录，请重新打开“手动添加人员”核对完成后再导出。</Notice>
          ) : null}
          {unconfirmed.length ? (
            <Notice tone="warning">
              {`有 ${unconfirmed.length} 条人员补录待确认（${unconfirmed.slice(0, 3).map((item) => item.name).join('、')}${unconfirmed.length > 3 ? '等' : ''}），确认后才能导出。`}
            </Notice>
          ) : null}

          {!ended ? (
            <div className="activity-registration-batch row-2 row-wrap">
              <Button size="sm" disabled={busy || !canEdit || !selected.length} onClick={() => setBatchOpen(true)}>
                批量时长终审
              </Button>
              <span className="t-caption" aria-live="polite">{`已选择 ${selected.length} 人`}</span>
              <Button size="sm" onClick={() => setSelected([])}>
                清空选择
              </Button>
            </div>
          ) : null}

          <div ref={tableRef} className="activity-registration-table activity-final-hours-table">
            <DataTable
              rows={ended ? validRows : rows}
              columns={columns}
              getKey={(item) => item.id}
              searchable={false}
              mobileCards
              countLabel={(count) => `${count} 人`}
              empty={<Notice tone="neutral">暂无符合条件的时长</Notice>}
            />
          </div>
        </div>
      ) : null}

      {/* 完整分工时长表：临时只读预览 + 不可逆导出确认 → 合规 Modal。 */}
      <Modal
        open={previewOpen}
        title="完整分工时长表"
        width={1600}
        className="activity-final-hours-modal"
        onOpenChange={(open) => {
          if (!open) {
            setPreviewOpen(false);
            previewToken.current = undefined;
          }
        }}
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setPreviewOpen(false)}>
              关闭
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={busy} disabled={!canEdit || ended} onClick={() => void exportTable()}>
              导出
            </Button>
          </>
        }
      >
        <div className="stack-3 activity-final-hours-full-preview">
          {!canEdit ? (
            <Notice tone="info">当前为预览模式，待对应地区和分管类别的终审人或超管完成终审归档后，即可下载最终时长表。</Notice>
          ) : null}
          <DataTable rows={validRows} columns={previewColumns} getKey={(item) => item.id} searchable={false} mobileCards countLabel={(count) => `${count} 人`} />
          {rejectedRows.length ? (
            <details>
              <summary>{`未通过记录 ${rejectedRows.length} 人`}</summary>
              <div className="stack-1">
                {rejectedRows.map((item) => (
                  <p key={item.id} className="t-secondary">
                    {`${item.name ?? ''} · ${item.studentId ?? ''} · ${item.reason || '未通过'}`}
                  </p>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      </Modal>

      {/* 修改时长明细：可编辑表单 → Drawer（原生 openModal 属 §5.4 违规）。 */}
      <Surface
        open={editing !== null}
        title="修改时长明细"
        width={1000}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onController={setEditController}
        footer={
          <>
            <Button variant="ghost" disabled={editBusy} onClick={() => void editController?.close()}>
              取消
            </Button>
            {editUncertain ? (
              <Button disabled={editBusy} onClick={() => void reconcileEdit()}>
                核对最新版本
              </Button>
            ) : null}
            <span className="flex-1" />
            <Button variant="primary" loading={editBusy} disabled={editUncertain} onClick={() => void saveEdit()}>
              保存明细
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <DefinitionList
            items={[
              ['姓名', editing?.name],
              ['学号', editing?.studentId],
              ['院系', editing?.department],
              ...((editing?.memberIds ?? []).length > 1
                ? [['参与记录', `${editing?.memberIds?.length} 个场次已合并 · 时长按合计填写`] as [string, ReactNode]]
                : []),
            ]}
          />
          {editFeedback ? <Notice tone={editUncertain ? 'warning' : 'neutral'}>{editFeedback}</Notice> : null}
          <div className="activity-draft-grid">
            {DETAIL_FIELDS.map(([key, label]) => (
              <Field
                key={key}
                label={label}
                name={`final-${key}`}
                type={key.endsWith('Hours') ? 'number' : 'text'}
                multiline={!key.endsWith('Hours')}
                rows={3}
                min={key.endsWith('Hours') ? 0 : null}
                max={key.endsWith('Hours') ? 100000 : null}
                step={key === 'trainingHours' ? 1 : key.endsWith('Hours') ? 'any' : null}
                maxLength={key.endsWith('Hours') ? undefined : 1000}
                disabled={editBusy}
                value={editValues[key] ?? ''}
                onInput={(change) => setEditValues((previous) => ({ ...previous, [key]: change.target.value }))}
              />
            ))}
            <Field
              label="审核结果"
              name="final-decision"
              options={[
                { value: 'pass', label: '通过' },
                { value: 'fail', label: '未通过' },
              ]}
              disabled={editBusy}
              value={editValues.decision ?? 'pass'}
              onInput={(change) => setEditValues((previous) => ({ ...previous, decision: change.target.value }))}
            />
          </div>
          <Checkbox
            label="已核对有效签到依据"
            checked={editEvidence}
            disabled={editBusy}
            onCheckedChange={(checked) => setEditEvidence(checked === true)}
          />
        </div>
      </Surface>

      <Surface
        open={batchOpen}
        title="批量时长终审"
        width={640}
        onOpenChange={(open) => {
          if (!open) setBatchOpen(false);
        }}
        onController={setBatchController}
        footer={
          <>
            <Button variant="ghost" disabled={batchBusy} onClick={() => void batchController?.close()}>
              取消
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={batchBusy} onClick={() => void saveBatch()}>
              保存终审结果
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <Notice tone="neutral">
            只修改所选记录的终审结果，保留各人的实际时长、地点与工作明细。完成后请预览并导出最终表。
          </Notice>
          <p className="t-secondary text-ink-secondary">{`已选择 ${selected.length} 人。`}</p>
          <Field
            label="终审结果"
            name="batchDecision"
            options={[
              { value: 'pass', label: '通过' },
              { value: 'fail', label: '未通过' },
            ]}
            disabled={batchBusy}
            value={batchDecision}
            onInput={(change) => setBatchDecision(change.target.value)}
          />
          <Field
            label="说明（选填）"
            name="batchReason"
            multiline
            rows={3}
            maxLength={500}
            disabled={batchBusy}
            value={batchReason}
            onInput={(change) => setBatchReason(change.target.value)}
          />
        </div>
      </Surface>
    </div>
  );
}