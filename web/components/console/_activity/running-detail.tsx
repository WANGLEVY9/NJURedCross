'use client';

/**
 * 分支 5：进行中参与名单 + 负责人初审（切片 C 独占）
 * —— 原生 activity-running-workspace.js / activity-running-editor.js
 *
 * 触发条件（SPEC §2.3）：`stage==='进行中'` 且 `config.workspaceSubmission` 且 `!scheduledSession`。
 *
 * 契约要点：
 *  - **初审整份提交**（SPEC §3.4 注、§9）：R2/R4/R5 一次提交整份名单（献血周 16 场次
 *    ≈384 条 ≈90KB，服务端特意放大 body 上限），绝不为了「减小 payload」拆成多次 PATCH。
 *    `previewToken` 只在 R5 submit 出现，R4 preview 的 body 里没有它。
 *  - §5.1：初审行更新走 `applyReview(next)` 等价物——**只替换 entries，不重建面板**；
 *    整份 detail reload 只留给显式刷新与 selection/sequence 变化。
 *  - §5.2：`loadReview` 失败照搬原生正确范式（activity-workspace-page.js:420）——
 *    把原因交给工作区自己显示：`{entries:[],canRecord:false,canRecordReason}`，
 *    名单本身不被辅助读拖垮。主区域失败仍是 `ErrorState` + 重试。
 *  - §5.4：初审编辑、补录、回退/退回原因都是可编辑表单 → Drawer（窄屏自动 Sheet）
 *    + `useDrawerDraft`；签到记录是临时只读预览 → 合规 Modal。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  positionOptionLabel,
  pendingReviewFirst,
  runningHourDefaults,
  runningHours,
  runningParticipants,
  runningPositions,
  runningPresetHours,
} from '@njuredcross/shared/activity-running';
import { positionLeaveSummary, type PositionLeaveSummary } from '@njuredcross/shared/activity-leave-attention';
import { canReviewActivityLeave } from '@njuredcross/shared/activity-responsibility';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { DefinitionList } from './activity-bits';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Modal, Sheet, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ReloadAction, useAsyncRegion } from '@/components/ui/async-region';
import { SkeletonRows } from '@/components/ui/skeleton';
import { getSessionState, type ErrorLike } from '@/lib/api';
import { tableStateOptions } from '@/lib/table-state';
import type { ActivityDetailProps, CatalogEvent } from './workspace-model';
import {
  addHoursSupplement,
  approvalAccessOf,
  decideLeave,
  downloadRunningTemplate,
  importRunningFile,
  previewRunningReview,
  readActivityDetail,
  readAttendanceDetail,
  readHoursSupplement,
  readRunningReview,
  readSupplementDirectory,
  registrationPhotoUrl,
  reopenRegistration,
  reopenRunningReview,
  revokeHoursSupplement,
  saveRunningReview,
  submitRunningReview,
  textOf,
  useRosterDownload,
  RUNNING_IMPORT_MAX_BYTES,
  type ActivityDetailPayload,
  type AttendanceDetailPayload,
  type ManualHoursInput,
  type RegistrationRow,
  type RunningReviewEntry,
  type RunningReviewPayload,
  type SupplementDirectoryItem,
  type SupplementRow,
} from './roster-api';
import { useInformationPreview } from './information-detail';

export interface RunningDetailProps extends ActivityDetailProps {
  actionsNode?: ReactNode;
  canAdminEdit?: boolean;
  onEditInformation?: (event: CatalogEvent, onSaved: () => void) => void;
  onPreviewInformation?: (event: CatalogEvent) => void;
}

const HOUR_KEYS = ['serviceHours', 'trainingHours', 'travelHours'] as const;
const HOUR_LABEL: Record<(typeof HOUR_KEYS)[number], string> = { serviceHours: '服务', trainingHours: '培训', travelHours: '交通' };
const DECISION_OPTIONS = [
  { value: '', label: '待选择' },
  { value: 'pass', label: '审核通过' },
  { value: 'fail', label: '不通过' },
];
const REVIEW_FILTER = [
  { value: '', label: '全部状态' },
  { value: '待初审', label: '待初审' },
  { value: '初审通过', label: '初审通过' },
  { value: '初审不通过', label: '初审不通过' },
];
const LEAVE_LABEL: Record<string, string> = { 待审批: '请假待审批', 已批准: '请假已批准', 已驳回: '请假已驳回' };

interface EditorRow {
  id: string;
  name: string;
  studentId: string;
  position: string;
  date?: string;
  slot?: string;
  participationCount: number;
  item: RunningReviewEntry;
}

interface Proof {
  items: RunningReviewEntry[];
  rows: { id: string }[];
  token?: string;
  previewToken?: string;
}

const EMPTY_REVIEW: RunningReviewPayload['result'] = { entries: [], canRecord: false };

export function RunningDetail({
  row,
  sequence,
  onDirectorySync,
  actionsNode,
  canAdminEdit = false,
  onEditInformation,
  onPreviewInformation,
}: RunningDetailProps): ReactElement {
  const eventId = row.id;
  const event = row.event;
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();
  const narrow = useMediaQuery('(max-width: 720px)');
  const download = useRosterDownload();
  const Surface = narrow ? Sheet : Drawer;
  const previewInformation = useInformationPreview(eventId, event);

  const load = useCallback(({ fresh }: { fresh: boolean }) => readActivityDetail(eventId, { fresh }), [eventId]);
  const { data, error, loading, loaded, refreshError, reload } = useAsyncRegion<ActivityDetailPayload>({ load });
  const [snapshot, setSnapshot] = useState<ActivityDetailPayload | null>(null);

  const loadReview = useCallback(async () => {
    try {
      return await readRunningReview(eventId);
    } catch (caught) {
      // 原生 :420 的正确范式：失败原因交给工作区显示，而不是静默。
      return {
        ok: false,
        result: {
          ...EMPTY_REVIEW,
          canRecordReason: (caught as Error)?.message || '初审状态加载失败，请刷新重试',
        },
      } satisfies RunningReviewPayload;
    }
  }, [eventId]);
  const reviewRegion = useAsyncRegion<RunningReviewPayload>({ load: loadReview });
  const { data: reviewData, error: reviewError, reload: reloadReview } = reviewRegion;
  const review = reviewData?.result ?? EMPTY_REVIEW;

  const [active, setActive] = useState('');
  const [reviewFilter, setReviewFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorSingle, setEditorSingle] = useState<string | null>(null);
  const [editorBase, setEditorBase] = useState<EditorRow[]>([]);
  const [items, setItems] = useState<RunningReviewEntry[]>([]);
  const [proof, setProof] = useState<Proof | null>(null);
  const [editorToken, setEditorToken] = useState<string | undefined>(undefined);
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorUncertain, setEditorUncertain] = useState(false);
  const [editorFeedback, setEditorFeedback] = useState<string | null>(null);
  const [editorController, setEditorController] = useState<OverlayController | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [leaveTarget, setLeaveTarget] = useState<{ row: RegistrationRow; approved: boolean } | null>(null);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveController, setLeaveController] = useState<OverlayController | null>(null);

  const [reasonKind, setReasonKind] = useState<'reopen' | 'reopenReview' | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonBusy, setReasonBusy] = useState(false);
  const [reasonController, setReasonController] = useState<OverlayController | null>(null);

  const [supplementOpen, setSupplementOpen] = useState(false);
  const [supplementBusy, setSupplementBusy] = useState(false);
  const [supplementController, setSupplementController] = useState<OverlayController | null>(null);
  const [supplementForm, setSupplementForm] = useState({
    accountId: '',
    name: '',
    studentId: '',
    department: '',
    positionId: '',
    serviceHours: '',
    trainingHours: '',
    travelHours: '',
    work: '',
    location: '',
    dates: '',
    reason: '',
  });
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [directoryItems, setDirectoryItems] = useState<SupplementDirectoryItem[]>([]);
  const [directoryError, setDirectoryError] = useState<ErrorLike | null>(null);

  const [attendance, setAttendance] = useState<{ row: RegistrationRow; detail: AttendanceDetailPayload | null; error: ErrorLike | null; loading: boolean; photoFailed: boolean } | null>(null);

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
    void reloadReview();
  }, [loadKey, reload, reloadReview]);

  useEffect(() => {
    if (data) setSnapshot(data);
  }, [data]);

  const runningData = useMemo(
    () => ({ events: snapshot?.events ?? [], registrations: snapshot?.registrations ?? [], ledger: snapshot?.ledger ?? [] }),
    [snapshot],
  );
  const jobs = useMemo(() => runningPositions(runningData), [runningData]);
  const entries = useMemo(() => review.entries ?? [], [review]);
  const participants = useMemo(() => runningParticipants(runningData, active, entries), [active, entries, runningData]);

  useEffect(() => {
    if (!jobs.some((job) => job['活动ID'] === active)) setActive(jobs[0]?.['活动ID'] ?? '');
  }, [active, jobs]);

  const leaveSummary = useMemo(() => positionLeaveSummary(runningData), [runningData]);
  const canManage = approvalAccessOf(event).canManageRegistration === true;
  const canReviewLeave = canManage && canReviewActivityLeave(event, getSessionState().user ?? {});
  const attentionSummary = useMemo(
    () => (canReviewLeave ? leaveSummary : new Map<string, PositionLeaveSummary>()),
    [canReviewLeave, leaveSummary],
  );
  const leaveRows = useMemo(
    () => ((attentionSummary.get(active)?.rows ?? []) as RegistrationRow[]).filter((item) => item['请假状态'] === '待审批'),
    [active, attentionSummary],
  );

  const editorRows = useMemo<EditorRow[]>(() => {
    const rows = jobs.flatMap((job) =>
      runningParticipants(runningData, job['活动ID'] ?? '', entries).map(({ registration, firstReview }) => {
        const preset = runningHourDefaults(job);
        return {
          id: registration._id,
          name: String(registration['姓名'] ?? ''),
          studentId: String(registration['学号'] ?? ''),
          position: String(job['岗位'] || job['活动名称'] || ''),
          date: String(registration['报名日期'] ?? ''),
          slot: String(registration['报名时段'] ?? ''),
          participationCount: 1,
          item:
            (firstReview as RunningReviewEntry | undefined) ?? {
              id: registration._id,
              serviceHours: preset.serviceHours ?? '',
              trainingHours: preset.trainingHours ?? '',
              travelHours: preset.travelHours ?? '',
              decision: '',
              reason: '',
              evidenceChecked: false,
            },
        };
      }),
    );
    const counts = new Map<string, number>();
    for (const item of rows) {
      const key = item.name && item.studentId ? JSON.stringify([item.name, item.studentId]) : null;
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return rows.map((item) => ({
      ...item,
      participationCount: (item.name && item.studentId ? counts.get(JSON.stringify([item.name, item.studentId])) : 1) ?? 1,
    }));
  }, [entries, jobs, runningData]);

  const visible = useMemo(
    () => participants.filter((item) => !reviewFilter || item.review === reviewFilter),
    [participants, reviewFilter],
  );
  const pendingCount = review.canRecord ? participants.filter((item) => item.review === '待初审').length : 0;
  const blockedReason = review.canRecord || review.status === 'submitted' ? '' : review.canRecordReason || '当前账号或项目状态不允许进行时长初审';
  const supplements = useMemo(() => (review.supplements ?? []) as SupplementRow[], [review]);
  const supplementGroups = useMemo(() => {
    const groups = new Map<string, SupplementRow[]>();
    for (const item of supplements) {
      const key = item.position || '未标岗位';
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups];
  }, [supplements]);

  /** 只替换 entries，不重建面板（§5.1 / 原生 applyReview）：整份 detail 不重取。 */
  const refreshAll = useCallback(async () => {
    await Promise.all([reload(), reloadReview()]);
    if (disposed.current) return;
    onDirectorySync();
    void refreshTodos();
  }, [onDirectorySync, refreshTodos, reload, reloadReview]);

  const patchRegistration = useCallback((id: string, patch: Partial<RegistrationRow>) => {
    setSnapshot((previous) =>
      previous
        ? { ...previous, registrations: previous.registrations.map((item) => (item._id === id ? { ...item, ...patch } : item)) }
        : previous,
    );
  }, []);

  const openEditor = useCallback(
    (only: string | null, decision?: string) => {
      if (!review.canRecord || busy) return;
      const base = editorRows.filter((item) => !only || item.id === only);
      setEditorBase(base);
      setItems(
        base.map((item) => ({
          ...item.item,
          decision: decision ?? (item.item.decision || 'pass'),
        })),
      );
      setEditorToken(review.token);
      setProof(null);
      setEditorUncertain(false);
      setEditorFeedback(null);
      setEditorSingle(only);
      setEditorOpen(true);
    },
    [busy, editorRows, review.canRecord, review.token],
  );

  const editorGuard = useDrawerDraft(editorController, { isBusy: () => editorBusy });
  const leaveGuard = useDrawerDraft(leaveController, { isBusy: () => leaveBusy });
  const reasonGuard = useDrawerDraft(reasonController, { isBusy: () => reasonBusy });
  const supplementGuard = useDrawerDraft(supplementController, { isBusy: () => supplementBusy });

  const closeEditor = useCallback(() => {
    editorGuard?.markSaved();
    setEditorBusy(false);
    setEditorOpen(false);
  }, [editorGuard]);

  const editorPrimary = useCallback(async () => {
    if (editorBusy || editorUncertain) return;
    setEditorBusy(true);
    let writing = false;
    try {
      if (editorSingle) {
        writing = true;
        // 整份名单一次 PATCH（这里只有单人子集，仍是同一契约，不拆分）。
        await saveRunningReview(eventId, { token: editorToken, items });
        closeEditor();
        await refreshAll();
        notify({ tone: 'success', title: '初审已保存' });
      } else if (!proof) {
        const payload = await previewRunningReview(eventId, { token: editorToken, items });
        const result = payload.result ?? {};
        setItems((result.items ?? items) as RunningReviewEntry[]);
        setProof({
          items: (result.items ?? items) as RunningReviewEntry[],
          rows: (result.rows ?? []) as { id: string }[],
          token: result.token,
          previewToken: result.previewToken,
        });
        setEditorFeedback(null);
      } else {
        writing = true;
        // R5：整份提交，previewToken 只在这里出现。
        await submitRunningReview(eventId, { token: proof.token, items: proof.items, previewToken: proof.previewToken });
        closeEditor();
        await refreshAll();
        notify({ tone: 'success', title: '已提交时长审核' });
      }
    } catch (caught) {
      notify({
        tone: 'error',
        title: writing ? '保存结果请核对后再操作' : '请检查时长与初审结果',
        message: (caught as Error)?.message,
      });
      if (writing) {
        setEditorUncertain(true);
        setEditorFeedback('请先核对提交结果，填写内容已保留');
      }
    } finally {
      setEditorBusy(false);
    }
  }, [closeEditor, editorBusy, editorSingle, editorToken, editorUncertain, eventId, items, notify, proof, refreshAll]);

  const reconcile = useCallback(async () => {
    if (editorBusy) return;
    setEditorBusy(true);
    try {
      await refreshAll();
      const payload = await readRunningReview(eventId);
      if (disposed.current) return;
      if (payload.result?.status === 'submitted') {
        closeEditor();
        notify({ tone: 'success', title: '时长已提交' });
        return;
      }
      setEditorToken(payload.result?.token);
      setEditorUncertain(false);
      setProof(null);
      setEditorFeedback('已核对当前状态，请检查填写内容后重新预览');
    } catch (caught) {
      notify({ tone: 'error', title: '提交结果仍待核对', message: (caught as Error)?.message });
    } finally {
      setEditorBusy(false);
    }
  }, [closeEditor, editorBusy, eventId, notify, refreshAll]);

  const pickFile = useCallback(
    async (chosen: File | undefined) => {
      if (!chosen || editorBusy) return;
      if (chosen.size > RUNNING_IMPORT_MAX_BYTES) {
        setEditorFeedback('文件不能超过40KB');
        return;
      }
      setEditorBusy(true);
      try {
        const bytes = new Uint8Array(await chosen.arrayBuffer());
        let binary = '';
        for (const value of bytes) binary += String.fromCharCode(value);
        const payload = await importRunningFile(eventId, { name: chosen.name, bytes: btoa(binary) });
        if (disposed.current) return;
        const next = (payload.result?.items ?? []) as RunningReviewEntry[];
        if (next.length !== editorBase.length || next.some((item) => !editorBase.some((base) => base.id === item.id))) {
          throw new Error('参与名单已变化，请关闭窗口并刷新名单后重新上传');
        }
        const previous = new Map(items.map((item) => [item.id, item]));
        setItems(
          next.map((item) => {
            const old = previous.get(item.id);
            return { ...item, decision: old?.decision || item.decision || 'pass', reason: old?.reason ?? item.reason };
          }),
        );
        setEditorToken(payload.result?.token ?? editorToken);
        setProof(null);
        setEditorFeedback(null);
      } catch (caught) {
        notify({ tone: 'error', title: '时长表读取失败', message: (caught as Error)?.message });
      } finally {
        setEditorBusy(false);
        if (fileRef.current) fileRef.current.value = '';
      }
    },
    [editorBase, editorBusy, editorToken, eventId, items, notify],
  );

  const downloadTemplate = useCallback(async () => {
    if (editorBusy || editorUncertain) return;
    setEditorBusy(true);
    try {
      const { blob, disposition } = await downloadRunningTemplate(eventId);
      const filename = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      let name = '时长初审名单.xlsx';
      if (filename) {
        try {
          name = decodeURIComponent(filename[1]);
        } catch {
          // 头部异常时保留可读的兜底名。
        }
      }
      if (!download(blob, name)) notify({ tone: 'warning', title: '浏览器拦截了下载，请允许弹出后重试' });
    } catch (caught) {
      notify({ tone: 'error', title: '模板下载失败，请重试', message: (caught as Error)?.message });
    } finally {
      setEditorBusy(false);
    }
  }, [download, editorBusy, editorUncertain, eventId, notify]);

  const setItem = useCallback((id: string, patch: Partial<RunningReviewEntry>) => {
    setItems((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    setProof(null);
  }, []);

  const reviewLeave = useCallback(async () => {
    if (leaveBusy || !leaveTarget) return;
    setLeaveBusy(true);
    try {
      await decideLeave(leaveTarget.row._id, leaveTarget.approved, leaveReason.trim());
      patchRegistration(leaveTarget.row._id, { 请假状态: leaveTarget.approved ? '已批准' : '已驳回', 处理说明: leaveReason.trim() });
      leaveGuard?.markSaved();
      setLeaveBusy(false);
      setLeaveTarget(null);
      await refreshAll();
      notify({ tone: 'success', title: '请假处理结果已保存' });
    } catch (caught) {
      setLeaveBusy(false);
      notify({ tone: 'error', title: '处理结果请刷新核对', message: (caught as Error)?.message });
    }
  }, [leaveBusy, leaveGuard, leaveReason, leaveTarget, notify, patchRegistration, refreshAll]);

  const submitReason = useCallback(async () => {
    if (reasonBusy || !reasonKind) return;
    const reason = reasonText.trim();
    if (!reason) return;
    setReasonBusy(true);
    try {
      if (reasonKind === 'reopen') await reopenRegistration(eventId, reason);
      else await reopenRunningReview(eventId, reason);
      reasonGuard?.markSaved();
      setReasonBusy(false);
      setReasonKind(null);
      await refreshAll();
      notify({ tone: 'success', title: reasonKind === 'reopen' ? '已回退到报名中' : '已重新打开初审' });
    } catch (caught) {
      setReasonBusy(false);
      notify({
        tone: 'error',
        title: reasonKind === 'reopen' ? '回退未完成，请刷新核对' : '退回初审未完成，请刷新核对',
        message: (caught as Error)?.message,
      });
    }
  }, [eventId, notify, reasonBusy, reasonGuard, reasonKind, reasonText, refreshAll]);

  const openSupplement = useCallback(async () => {
    if (busy || !review.canRecord) return;
    setBusy(true);
    try {
      const latest = await readHoursSupplement(eventId);
      if (latest.result?.canSupplement !== true) {
        const failure = new Error('当前账号不能为该活动补录人员') as Error & { status?: number };
        failure.status = 403;
        throw failure;
      }
      setSupplementForm({
        accountId: '',
        name: '',
        studentId: '',
        department: '',
        positionId: jobs[0]?._id ?? '',
        serviceHours: '',
        trainingHours: '',
        travelHours: '',
        work: '',
        location: '',
        dates: '',
        reason: '',
      });
      setDirectoryQuery('');
      setDirectoryItems([]);
      setDirectoryError(null);
      setSupplementOpen(true);
    } catch (caught) {
      notify({ tone: 'error', title: '补录入口加载失败', message: (caught as Error)?.message });
    } finally {
      setBusy(false);
    }
  }, [busy, eventId, jobs, notify, review.canRecord]);

  // E29：q.trim().length < 2 时服务端直接返回空数组，不必额外请求。
  useEffect(() => {
    const query = directoryQuery.trim();
    if (!supplementOpen || query.length < 2) {
      setDirectoryItems([]);
      setDirectoryError(null);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      readSupplementDirectory(eventId, query).then(
        (payload) => {
          if (alive) {
            setDirectoryItems(payload.items ?? []);
            setDirectoryError(null);
          }
        },
        (caught: ErrorLike) => {
          if (alive) setDirectoryError(caught);
        },
      );
    }, 150);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [directoryQuery, eventId, supplementOpen]);

  const submitSupplement = useCallback(async () => {
    if (supplementBusy) return;
    const form = supplementForm;
    if (!form.name.trim() || !form.studentId.trim() || !form.reason.trim()) {
      notify({ tone: 'warning', title: '请填写姓名、学号与补录原因' });
      return;
    }
    setSupplementBusy(true);
    try {
      const body: ManualHoursInput = {
        requestId: crypto.randomUUID(),
        eventId: form.positionId || eventId,
        token: review.token,
        accountId: form.accountId || undefined,
        name: form.name.trim(),
        studentId: form.studentId.trim(),
        department: form.department.trim(),
        reason: form.reason.trim(),
        evidenceChecked: true,
        details: {
          serviceHours: form.serviceHours || '0',
          trainingHours: form.trainingHours || '0',
          travelHours: form.travelHours || '0',
          work: form.work,
          location: form.location,
          dates: form.dates,
        },
      };
      await addHoursSupplement(eventId, body);
      supplementGuard?.markSaved();
      setSupplementBusy(false);
      setSupplementOpen(false);
      await refreshAll();
      notify({ tone: 'success', title: '补录已提交，等待主席团确认' });
    } catch (caught) {
      setSupplementBusy(false);
      notify({ tone: 'error', title: '补录未保存', message: (caught as Error)?.message });
    }
  }, [eventId, notify, refreshAll, review.token, supplementBusy, supplementForm, supplementGuard]);

  const revoke = useCallback(
    async (item: SupplementRow) => {
      const confirmed = await confirmAction({
        title: '撤回这条补录？',
        description: `${item.name ?? ''} · ${item.studentId ?? ''}`,
        confirmLabel: '撤回补录',
      });
      if (!confirmed) return;
      try {
        await revokeHoursSupplement(eventId, item.id);
        await refreshAll();
      } catch (caught) {
        notify({ tone: 'error', title: '撤回失败', message: (caught as Error)?.message });
      }
    },
    [eventId, notify, refreshAll],
  );

  const openAttendance = useCallback(
    async (target: RegistrationRow) => {
      setAttendance({ row: target, detail: null, error: null, loading: true, photoFailed: false });
      try {
        const detail = await readAttendanceDetail(target._id);
        if (disposed.current) return;
        setAttendance({ row: target, detail, error: null, loading: false, photoFailed: false });
      } catch (caught) {
        if (disposed.current) return;
        setAttendance({ row: target, detail: null, error: caught as ErrorLike, loading: false, photoFailed: false });
      }
    },
    [],
  );

  const tableState = useMemo(() => tableStateOptions({ prefix: 'run', sortKeys: ['姓名', '学号'], clearTargets: ['statistics'] }), []);

  const columns = useMemo<DataTableColumn<(typeof participants)[number]>[]>(
    () => [
      {
        key: '姓名',
        label: '姓名',
        sortable: true,
        value: (item) => item.registration['姓名'],
        render: (item) => (
          <div className="activity-hours-person row-2">
            <Checkbox
              label={<span className="sr-only">{`选择${item.registration['姓名'] ?? ''}`}</span>}
              checked={selected.includes(item.registration._id)}
              disabled={busy || !review.canRecord}
              onCheckedChange={(checked) =>
                setSelected((previous) =>
                  checked ? [...new Set([...previous, item.registration._id])] : previous.filter((id) => id !== item.registration._id),
                )
              }
            />
            <span>{String(item.registration['姓名'] ?? '')}</span>
            {(editorRows.find((entry) => entry.id === item.registration._id)?.participationCount ?? 1) > 1 ? (
              <small className="t-caption text-muted">
                {`${editorRows.find((entry) => entry.id === item.registration._id)?.participationCount} 条参与记录`}
              </small>
            ) : null}
          </div>
        ),
      },
      { key: '学号', label: '学号', sortable: true, value: (item) => item.registration['学号'] },
      {
        key: '时长（小时）',
        label: '时长（小时）',
        value: (item) => {
          if (item.firstReview) {
            const entry = item.firstReview as RunningReviewEntry;
            return `服务 ${entry.serviceHours} · 培训 ${entry.trainingHours} · 交通 ${entry.travelHours}`;
          }
          if (item.ambiguous) return '记录待核对';
          const recorded = runningHours(item.entry);
          if (recorded !== '—') return recorded;
          const job = jobs.find((position) => position['活动ID'] === item.registration['活动ID']);
          return runningPresetHours(job ? runningHourDefaults(job) : {});
        },
      },
      {
        key: '签到',
        label: '签到',
        render: (item) => {
          const registration = item.registration as RegistrationRow;
          const firstReview = item.firstReview as RunningReviewEntry | undefined;
          return (
            <div className="activity-running-evidence-actions row-2 row-wrap">
              {registration['签到照片ID'] || registration['签到行ID'] ? (
                <Button size="sm" variant="ghost" onClick={() => void openAttendance(registration)}>
                  查看签到
                </Button>
              ) : null}
              {firstReview?.attendanceUrl ? (
                <a href={firstReview.attendanceUrl} target="_blank" rel="noopener noreferrer" className="t-secondary text-accent">
                  签到链接
                </a>
              ) : null}
              {!registration['签到照片ID'] && !registration['签到行ID'] && !firstReview?.attendanceUrl ? (
                <span className="t-caption text-muted">未提供</span>
              ) : null}
              {review.canRecord ? (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => openEditor(registration._id)}>
                  补充签到
                </Button>
              ) : null}
            </div>
          );
        },
      },
      {
        key: '负责人初审',
        label: '负责人初审',
        render: (item) => {
          const firstReview = item.firstReview as RunningReviewEntry | undefined;
          return (
            <div className="stack-1">
              <Field
                label={`${item.registration['姓名'] ?? ''} 负责人初审`}
                labelHidden
                name={`review-${item.registration._id}`}
                options={DECISION_OPTIONS}
                disabled={busy || !review.canRecord}
                value={firstReview?.decision || ''}
                onInput={(change) => openEditor(item.registration._id, change.target.value)}
              />
              {firstReview?.reason ? <small className="t-caption text-muted">{firstReview.reason}</small> : null}
            </div>
          );
        },
      },
    ],
    [busy, editorRows, jobs, openAttendance, openEditor, review.canRecord, selected],
  );

  const displayedEditorRows = useMemo(() => {
    const current = new Map(items.map((item) => [item.id, item]));
    const base = proof ? proof.rows.map((entry) => editorBase.find((item) => item.id === entry.id)).filter((item): item is EditorRow => !!item) : editorBase;
    return pendingReviewFirst(base, (entry) => current.get(entry.id)?.decision || '');
  }, [editorBase, items, proof]);

  const currentEvent = snapshot?.events.find((item) => item._id === eventId) ?? event;
  const currentAccess = approvalAccessOf(currentEvent);
  const canEditInformation = canAdminEdit || (currentAccess.canEditInformation === true && Boolean(onEditInformation));
  const editUnavailableReason = canEditInformation
    ? ''
    : String((currentAccess as { canEditReason?: string }).canEditReason || '当前账号或活动状态不允许修改活动信息');
  const supplementTitle =
    review.status === 'submitted'
      ? '时长已提交主席团审核；如需补录请先「重新打开初审」'
      : review.canRecord
        ? ''
        : '当前账号或项目状态不允许补录人员';

  return (
    <div className="activity-registration-workspace activity-running-workspace stack-4">
      {pendingCount ? (
        <aside className="activity-pending-tasks" role="region" aria-label="待办事项" aria-live="polite">
          {`待办事项：签到与时长待核对 ${pendingCount} 人`}
        </aside>
      ) : null}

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
          <Button
            variant="secondary"
            disabled={busy || !canEditInformation}
            title={editUnavailableReason || undefined}
            onClick={() => currentEvent && onEditInformation(currentEvent, () => void refreshAll())}
          >
            活动信息修改
          </Button>
        ) : null}
        <span className="activity-draft-toolbar__divider" aria-hidden />
        <Button variant="primary" disabled={busy || !review.canRecord} onClick={() => openEditor(null)}>
          上传及预览时长表
        </Button>
        <Button disabled={busy || !review.canRecord} title={supplementTitle} onClick={() => void openSupplement()}>
          手动添加人员
        </Button>
        {approvalAccessOf(event).canReopenRegistration === true ? (
          <Button
            disabled={busy || review.status === 'submitted' || entries.length > 0}
            onClick={() => {
              setReasonText('');
              setReasonKind('reopen');
            }}
          >
            回退报名中
          </Button>
        ) : null}
        {canManage ? (
          <Button
            disabled={busy || review.status !== 'submitted'}
            title={review.status !== 'submitted' ? '当前没有已提交的时长初审' : '把初审退回草稿，补充遗漏的班次或人员'}
            onClick={() => {
              setReasonText('');
              setReasonKind('reopenReview');
            }}
          >
            重新打开初审
          </Button>
        ) : null}
        <ReloadAction reload={refreshAll} />
        {actionsNode}
      </div>

      {error ? <ErrorState title="参与名单加载失败" error={error} onRetry={() => void reload()} /> : null}
      {loading && !loaded ? <SkeletonRows count={6} /> : null}
      {refreshError ? <ErrorState title="参与名单刷新失败" error={refreshError} onRetry={() => void reload()} /> : null}
      {reviewError ? (
        <ErrorState title="初审状态加载失败" error={reviewError} onRetry={() => void reloadReview()} />
      ) : null}

      {snapshot ? (
        <div className="activity-registration-content">
          {blockedReason ? <Notice tone="warning">{blockedReason}</Notice> : null}

          {jobs.length > 1 || [...leaveSummary.values()].some((value) => value.pending) ? (
            narrow && jobs.length > 3 ? (
              <div className="activity-registration-filterbar">
                <div className="activity-registration-filterbar__group">
                  <span className="activity-registration-filterbar__label t-caption">{`岗位（共 ${jobs.length} 个）`}</span>
                  <Field
                    label="活动岗位"
                    labelHidden
                    name="runningPosition"
                    value={active}
                    options={jobs.map((job, index) => {
                      const id = job['活动ID'] ?? '';
                      const pending = leaveSummary.get(id)?.pending ?? 0;
                      const label = textOf(job['岗位']) || textOf(job['活动名称']) || `岗位 ${index + 1}`;
                      return {
                        value: id,
                        label: pending ? `${label}（请假待审批 ${pending}）` : label,
                      };
                    })}
                    onInput={(change) => setActive(change.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div className="activity-registration-positions" role="tablist" aria-label="活动岗位">
                {jobs.map((job, index) => {
                  const id = job['活动ID'] ?? '';
                  const pending = leaveSummary.get(id)?.pending ?? 0;
                  const label = textOf(job['岗位']) || textOf(job['活动名称']) || `岗位 ${index + 1}`;
                  const isActive = active === id;
                  return (
                    <button
                      key={id || index}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={pending ? `${label}，${pending} 条请假待审批` : label}
                      tabIndex={isActive ? 0 : -1}
                      className={`activity-registration-position${pending ? ' has-pending-leave' : ''}`}
                      onClick={() => setActive(id)}
                      onKeyDown={(keyboard) => {
                        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(keyboard.key)) return;
                        keyboard.preventDefault();
                        const next =
                          keyboard.key === 'Home'
                            ? 0
                            : keyboard.key === 'End'
                              ? jobs.length - 1
                              : (index + (keyboard.key === 'ArrowRight' ? 1 : -1) + jobs.length) % jobs.length;
                        setActive(jobs[next]['活动ID'] ?? '');
                      }}
                    >
                      {label}
                      {pending ? (
                        <Badge tone="warning" count className="activity-registration-position-alert">
                          {`请假待审批 ${pending}`}
                        </Badge>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )
          ) : null}

          {leaveRows.length ? (
            <section className="stack-3" aria-label="待办事项 · 请假待审批">
              <h3 className="t-h3 text-ink">待办事项 · 请假待审批</h3>
              <DataTable
                rows={leaveRows}
                columns={[
                  { key: '姓名', label: '姓名' },
                  { key: '学号', label: '学号' },
                  { key: '部门', label: '部门', value: (item) => item['部门'] || '—' },
                  { key: '请假状态', label: '请假状态', value: (item) => LEAVE_LABEL[item['请假状态'] ?? ''] ?? item['请假状态'] },
                  { key: '请假原因', label: '请假原因', value: (item) => item['请假原因'] || '—' },
                  {
                    key: '操作',
                    label: '操作',
                    render: (item) => (
                      <div className="row-2 row-wrap">
                        <Button size="sm" disabled={busy} onClick={() => { setLeaveReason(''); setLeaveTarget({ row: item, approved: true }); }}>
                          审核通过
                        </Button>
                        <Button size="sm" disabled={busy} onClick={() => { setLeaveReason(''); setLeaveTarget({ row: item, approved: false }); }}>
                          不通过
                        </Button>
                      </div>
                    ),
                  },
                ]}
                getKey={(item) => item._id}
                searchable={false}
                mobileCards
                className="activity-registration-table"
                countLabel={(count) => `${count} 条请假`}
              />
            </section>
          ) : null}

          {supplements.length ? (
            <section className="stack-2">
              <h3 className="activity-section-title t-h3 text-ink">{`已补录 ${supplements.length} 人`}</h3>
              <p className="t-caption text-muted">补录人员不计入初审名单；主席团确认后才计入最终时长表。</p>
              {supplementGroups.map(([position, group]) => (
                <div key={position} className="stack-2">
                  <h4 className="t-title text-ink">{`${position} · ${group.length} 人`}</h4>
                  {group.map((item) => (
                    <div key={item.id} className="row-between row-wrap">
                      <span className="t-caption text-muted">
                        {`${item.name ?? ''} · ${item.studentId ?? ''} · ${item.department || '院系未填'} · 服务 ${item.serviceHours ?? '—'} · 培训 ${item.trainingHours ?? '—'} · 交通 ${item.travelHours ?? '—'}`}
                      </span>
                      <span className="row-2">
                        <span className="t-caption text-muted">{item.approval === 'pending' ? '待主席团确认' : '已确认'}</span>
                        {item.canRevoke ? (
                          <Button size="sm" variant="ghost" onClick={() => void revoke(item)}>
                            撤回
                          </Button>
                        ) : null}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </section>
          ) : null}

          <DataTable
            rows={visible}
            columns={columns}
            getKey={(item) => item.registration._id}
            searchable={false}
            mobileCards
            initialQuery={tableState.initialQuery}
            initialSort={tableState.initialSort}
            onStateChange={tableState.onStateChange}
            countLabel={(count) => `${count} 人`}
            empty={<Notice tone="neutral">暂无符合条件的参与记录</Notice>}
            className="activity-registration-table"
            filters={
              <div className="activity-registration-filters row-2 row-wrap">
                <Field
                  label="初审状态"
                  labelHidden
                  name="runningReviewFilter"
                  options={REVIEW_FILTER}
                  value={reviewFilter}
                  onInput={(change) => setReviewFilter(change.target.value)}
                />
                <span className="t-caption text-muted" role="status">
                  {`参与 ${participants.length} 人 · 待初审 ${participants.filter((item) => item.review === '待初审').length} 人`}
                </span>
              </div>
            }
            actions={
              <div className="activity-registration-batch row-2 row-wrap">
                <Button
                  size="sm"
                  disabled={busy || !review.canRecord || !selected.length}
                  onClick={() => {
                    // 批量负责人初审：按岗位预设带出三档时长，整份名单一次保存。
                    const base = editorRows.filter((entry) => selected.includes(entry.id));
                    setEditorBase(base);
                    setItems(base.map((entry) => ({ ...entry.item, decision: entry.item.decision || 'pass' })));
                    setEditorToken(review.token);
                    setProof(null);
                    setEditorUncertain(false);
                    setEditorFeedback(null);
                    setEditorSingle(null);
                    setEditorOpen(true);
                  }}
                >
                  批量负责人初审
                </Button>
                <span className="t-caption" aria-live="polite">{`已选择 ${selected.length} 人`}</span>
                <Button size="sm" onClick={() => setSelected([])}>
                  清空选择
                </Button>
              </div>
            }
          />
        </div>
      ) : null}

      {/* 初审编辑：可编辑表单 → Drawer（原生 openModal 属 §5.4 违规）。 */}
      <Surface
        open={editorOpen}
        title={editorSingle ? '负责人初审' : '上传与预览时长表'}
        width={1400}
        onOpenChange={(open) => {
          if (!open) setEditorOpen(false);
        }}
        onController={setEditorController}
        footer={
          <>
            <Button variant="ghost" disabled={editorBusy} onClick={() => setEditorOpen(false)}>
              取消
            </Button>
            {editorUncertain ? (
              <Button disabled={editorBusy} onClick={() => void reconcile()}>
                核对提交结果
              </Button>
            ) : null}
            {proof ? (
              <Button disabled={editorBusy || editorUncertain} onClick={() => setProof(null)}>
                返回修改
              </Button>
            ) : null}
            <span className="flex-1" />
            <Button variant="primary" loading={editorBusy} disabled={editorUncertain} onClick={() => void editorPrimary()}>
              {editorSingle ? '保存初审' : proof ? '提交' : '预览时长表'}
            </Button>
          </>
        }
      >
        <div className="stack-3">
          {editorFeedback ? <Notice tone={editorUncertain ? 'warning' : 'neutral'}>{editorFeedback}</Notice> : null}
          {!proof ? (
            <Button
              size="sm"
              disabled={editorBusy || editorUncertain}
              onClick={() => setItems((previous) => previous.map((item) => ({ ...item, decision: 'pass' })))}
            >
              一键全部通过
            </Button>
          ) : null}
          {!editorSingle && !proof ? (
            <div className="stack-2">
              <Button size="sm" variant="ghost" disabled={editorBusy || editorUncertain} onClick={() => void downloadTemplate()}>
                下载名单模板
              </Button>
              <span className="t-caption text-muted">
                模板已含姓名、学号、岗位、日期、时段与预设时长，只需修改三档时长后原样上传。
              </span>
              <label className="stack-1">
                <span className="t-secondary text-ink">时长表（XLSX / CSV，40KB以内）</span>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.csv"
                  disabled={editorBusy || editorUncertain}
                  className="block w-full rounded-control border border-line bg-surface-raised px-3 py-2 font-ui text-secondary text-ink"
                  onChange={(change) => void pickFile(change.target.files?.[0])}
                />
              </label>
              <span className="t-caption text-muted">
                服务、培训、交通三项已按岗位配置自动带出，可直接修改；上传名单后以表内数值为准。
              </span>
            </div>
          ) : null}
          <div className="activity-registration-table activity-running-review-table" data-mobile-cards="true">
            <div className="table-wrap">
              <table className="w-full">
                <thead>
                  <tr>
                    {['姓名', '学号', '岗位与时间', '服务时长', '培训时长', '交通时长', '初审结果', '原因', '签到链接（选填）', '已核对签到（选填）'].map(
                      (label) => (
                        <th key={label} scope="col" className="t-caption text-muted">
                          {label}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {displayedEditorRows.map((entry) => {
                    const item = items.find((candidate) => candidate.id === entry.id);
                    if (!item) return null;
                    const editable = !proof;
                    return (
                      <tr key={entry.id}>
                        <td data-label="姓名" data-summary="true">
                          <span>{entry.name}</span>
                          {entry.participationCount > 1 ? (
                            <small className="t-caption text-muted" title="请逐条核对班次和时长">
                              {` · ${entry.participationCount} 条参与记录`}
                            </small>
                          ) : null}
                        </td>
                        <td data-label="学号">{entry.studentId}</td>
                        <td data-label="岗位与时间">{[entry.position, entry.date, entry.slot].filter(Boolean).join(' · ')}</td>
                        {HOUR_KEYS.map((key) => (
                          <td key={key} data-label={`${HOUR_LABEL[key]}时长`}>
                            {editable ? (
                              <input
                                type="number"
                                min={0}
                                max={100000}
                                step="any"
                                aria-label={`${entry.name} ${HOUR_LABEL[key]}时长`}
                                disabled={editorBusy || editorUncertain}
                                value={String(item[key] ?? '')}
                                className="w-24 rounded-control border border-line bg-surface-raised px-2 py-1 font-ui text-secondary text-ink"
                                onChange={(change) => setItem(entry.id, { [key]: change.target.value, evidenceChecked: false })}
                              />
                            ) : (
                              <span>{String(item[key] ?? '—')}</span>
                            )}
                          </td>
                        ))}
                        <td data-label="初审结果">
                          {editable ? (
                            <Field
                              label={`${entry.name} 初审结果`}
                              labelHidden
                              name={`decision-${entry.id}`}
                              options={DECISION_OPTIONS}
                              disabled={editorBusy || editorUncertain}
                              value={item.decision || ''}
                              onInput={(change) => setItem(entry.id, { decision: change.target.value })}
                            />
                          ) : (
                            <span>{item.decision === 'pass' ? '初审通过' : item.decision === 'fail' ? '初审不通过' : '待初审'}</span>
                          )}
                        </td>
                        <td data-label="原因">
                          {editable ? (
                            <input
                              aria-label={`${entry.name} 初审原因`}
                              maxLength={500}
                              disabled={editorBusy || editorUncertain}
                              value={String(item.reason ?? '')}
                              className="w-full rounded-control border border-line bg-surface-raised px-2 py-1 font-ui text-secondary text-ink"
                              onChange={(change) => setItem(entry.id, { reason: change.target.value })}
                            />
                          ) : (
                            <span>{item.reason || '—'}</span>
                          )}
                        </td>
                        <td data-label="签到链接">
                          {editable ? (
                            <input
                              type="url"
                              aria-label={`${entry.name} 签到链接（选填）`}
                              disabled={editorBusy || editorUncertain}
                              value={String(item.attendanceUrl ?? '')}
                              className="w-full rounded-control border border-line bg-surface-raised px-2 py-1 font-ui text-secondary text-ink"
                              onChange={(change) => setItem(entry.id, { attendanceUrl: change.target.value.trim() })}
                            />
                          ) : (
                            <span>{item.attendanceUrl || '—'}</span>
                          )}
                        </td>
                        <td data-label="已核对签到">
                          {editable ? (
                            <Checkbox
                              label={<span className="sr-only">{`${entry.name} 已核对签到依据`}</span>}
                              checked={item.evidenceChecked === true}
                              disabled={editorBusy || editorUncertain}
                              onCheckedChange={(checked) => setItem(entry.id, { evidenceChecked: checked === true })}
                            />
                          ) : (
                            <span>{item.evidenceChecked ? '已核对' : '—'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Surface>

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
            name="runningLeaveReason"
            multiline
            rows={3}
            maxLength={500}
            disabled={leaveBusy}
            value={leaveReason}
            onInput={(change) => setLeaveReason(change.target.value)}
          />
        </div>
      </Surface>

      <Surface
        open={reasonKind !== null}
        title={reasonKind === 'reopen' ? '回退到报名中' : '重新打开时长初审'}
        width={560}
        onOpenChange={(open) => {
          if (!open) setReasonKind(null);
        }}
        onController={setReasonController}
        footer={
          <>
            <Button variant="ghost" disabled={reasonBusy} onClick={() => setReasonKind(null)}>
              取消
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={reasonBusy} onClick={() => void submitReason()}>
              {reasonKind === 'reopen' ? '确认回退' : '确认退回'}
            </Button>
          </>
        }
      >
        <div className="stack-3">
          {reasonKind === 'reopenReview' ? (
            <Notice tone="info">退回后各岗位可继续补充初审，已保存的明细会保留；再次提交后进入终审。</Notice>
          ) : null}
          <Field
            label={reasonKind === 'reopen' ? '回退原因' : '退回原因'}
            name="runningReason"
            multiline
            rows={4}
            required
            maxLength={500}
            disabled={reasonBusy}
            value={reasonText}
            onInput={(change) => setReasonText(change.target.value)}
          />
        </div>
      </Surface>

      <Surface
        open={supplementOpen}
        title="手动添加人员"
        width={720}
        onOpenChange={(open) => {
          if (!open) setSupplementOpen(false);
        }}
        onController={setSupplementController}
        footer={
          <>
            <Button variant="ghost" disabled={supplementBusy} onClick={() => setSupplementOpen(false)}>
              取消
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={supplementBusy} onClick={() => void submitSupplement()}>
              提交补录
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <Notice tone="neutral">补录人员不进初审名单，提交后由主席团逐条确认才计入最终时长表。</Notice>
          <Field
            label="搜索人员（姓名或学号，至少 2 个字）"
            name="supplementSearch"
            type="search"
            value={directoryQuery}
            onInput={(change) => setDirectoryQuery(change.target.value)}
          />
          {directoryError ? (
            <ErrorState title="人员目录加载失败" error={directoryError} onRetry={() => setDirectoryQuery((previous) => `${previous} `)} />
          ) : null}
          {directoryItems.length ? (
            <div className="stack-1">
              {directoryItems.map((person) => (
                <Button
                  key={person.accountId}
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setSupplementForm((previous) => ({
                      ...previous,
                      accountId: person.accountId,
                      name: person.name ?? previous.name,
                      studentId: person.studentId ?? previous.studentId,
                      department: person.department ?? previous.department,
                    }))
                  }
                >
                  {`${person.name ?? ''} · ${person.studentId ?? ''} · ${person.department ?? ''}`}
                </Button>
              ))}
            </div>
          ) : null}
          <Field
            label="岗位"
            name="supplementPosition"
            options={jobs.map((job) => ({ value: job._id ?? '', label: positionOptionLabel(job) }))}
            value={supplementForm.positionId}
            onInput={(change) => setSupplementForm((previous) => ({ ...previous, positionId: change.target.value }))}
          />
          {(
            [
              ['name', '姓名'],
              ['studentId', '学号'],
              ['department', '部门'],
              ['serviceHours', '服务时长'],
              ['trainingHours', '培训时长'],
              ['travelHours', '交通时长'],
              ['dates', '服务日期'],
              ['location', '地点'],
              ['work', '工作内容'],
            ] as const
          ).map(([key, label]) => (
            <Field
              key={key}
              label={label}
              name={`supplement-${key}`}
              type={key.endsWith('Hours') ? 'number' : 'text'}
              min={key.endsWith('Hours') ? 0 : null}
              step={key.endsWith('Hours') ? 0.1 : null}
              disabled={supplementBusy}
              value={supplementForm[key]}
              onInput={(change) => setSupplementForm((previous) => ({ ...previous, [key]: change.target.value }))}
            />
          ))}
          <Field
            label="补录原因"
            name="supplementReason"
            multiline
            rows={3}
            required
            maxLength={500}
            disabled={supplementBusy}
            value={supplementForm.reason}
            onInput={(change) => setSupplementForm((previous) => ({ ...previous, reason: change.target.value }))}
          />
        </div>
      </Surface>

      {/* 签到记录：临时只读预览 → 合规 Modal（NOTES §11.12）。 */}
      <Modal
        open={attendance !== null}
        title="签到记录"
        width={900}
        onOpenChange={(open) => {
          if (!open) setAttendance(null);
        }}
      >
        {attendance?.loading ? <SkeletonRows count={3} /> : null}
        {attendance?.error ? (
          <ErrorState
            title="签到记录加载失败"
            error={attendance.error}
            onRetry={() => attendance && void openAttendance(attendance.row)}
          />
        ) : null}
        {attendance?.detail ? (
          <div className="stack-3">
            <DefinitionList
              items={[
                ['姓名', attendance.detail.name],
                ['学号', attendance.detail.studentId],
                ['提交时间', attendance.detail.submittedAt || '未提交'],
                ['签到核验', attendance.detail.verified ? `已核验 · ${attendance.detail.verified.at || ''}` : '未核验'],
              ]}
            />
            {attendance.detail.hasPhoto && !attendance.photoFailed ? (
              // eslint-disable-next-line @next/next/no-img-element -- 签到凭据是受权二进制端点，next/image 会改写 URL 并丢失鉴权语义
              <img
                src={registrationPhotoUrl(attendance.row._id)}
                alt="签到照片"
                className="activity-running-evidence"
                onError={() => setAttendance((previous) => (previous ? { ...previous, photoFailed: true } : previous))}
              />
            ) : null}
            {attendance.detail.hasPhoto && attendance.photoFailed ? (
              <Notice tone="warning">签到照片暂时无法加载，请稍后重试</Notice>
            ) : null}
            {(attendance.detail.warnings ?? []).map((warning) => (
              <Notice key={warning} tone="warning">
                {warning}
              </Notice>
            ))}
            {(attendance.detail.legacy ?? []).map((legacy, index) => (
              <div key={index} className="stack-2">
                <DefinitionList
                  items={[
                    ['签到时间', legacy.time],
                    ['备注', legacy.note],
                    ['核对状态', legacy.status],
                  ]}
                />
                {(legacy.photos ?? []).map((url, photoIndex) => (
                  <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="t-secondary text-accent">
                    {`原表签到照片 ${photoIndex + 1}`}
                  </a>
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}