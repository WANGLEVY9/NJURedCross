'use client';

/**
 * 草稿编辑器 —— 原生 activity-draft-workspace.js（155 行）的等价实现，切片 B 独占。
 *
 * 它是**内联面板编辑器**，不是覆盖层，所以 §5.4 的「可编辑表单必须用 Drawer」
 * 不适用于它本身；只有它的「完整活动预览」是覆盖层，按原生用 Drawer(width 1100)。
 * 审批分支（approval-detail.tsx）把同一个编辑器放进 Drawer 里复用，
 * 通过 `endpoints` 换成 workspace-content 的读写，与原生 :23-29 一致。
 *
 * §4.3 两层校验，阻断级别不同：
 *   Tier A `normalizeWorkspaceDraft` 会 throw —— 连「保存草稿」都硬阻断，
 *          错误作为单条提示显示在表单顶部（`blocking`）。
 *   Tier B `workspaceDraftErrors` 返回 string[] —— 允许保存，只阻断预览确认与提交，
 *          由服务端 preview 返回的 `errors` 呈现（React 不重写规则）。
 *
 * §5.3：提交链 preview → confirm-preview(digest) → submit(同一 digest + expectedVersion)。
 * 网络层不确定时保留输入、锁定按钮并提示「操作结果待核对」，绝不重发新请求。
 *
 * OverlayHost 挂在 FlashProvider 之外，而本组件会被审批抽屉当作 body 渲染，
 * 因此**不调用 useFlash()**：notify 由页面树捕获后作为 prop 传入（§5.5）。
 */
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  isWorkspaceNoticeAuto,
  normalizeWorkspaceDraft,
  workspaceCategories,
  workspaceNotice,
  workspaceNoticeWhileEditing,
  workspaceResponsibleIds,
  type WorkspaceDraft,
  type WorkspacePosition,
} from '@njuredcross/shared/activity-workspace';
import { SCHEDULE_ACTIVITY_NAMES, type ScheduleDraft } from '@njuredcross/shared/special-activity';
import { positionLabel } from '@njuredcross/shared/position-labels';
import { ApiError, getSessionState } from '@/lib/api';
import { setCssVars } from '@/lib/use-css-vars';
import type { ConsoleFlash } from '@/components/console/flash';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, ReadonlyField, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { Drawer, confirmAction } from '@/components/ui/overlay';
import {
  loadProjectPeopleOptions,
  loadResponsibleOptions,
  type CreationScope,
  type DraftAccess,
  type DraftPayload,
  type DraftPreview,
  type ProjectPeopleOptions,
  type ResponsibleOption,
} from './draft-api';
import { ActivityInformationPreview, isScheduleSpecial } from './information-detail';
import { ScheduleEditor } from './schedule-editor';

type Notify = (flash: ConsoleFlash) => void;

const REGION_OPTIONS = [
  { value: '', label: '请选择' },
  { value: 'nanjing', label: '南京地区' },
  { value: 'suzhou', label: '苏州地区' },
];
const MODE_OPTIONS = [
  { value: '', label: '待选择' },
  { value: 'unified', label: '单岗位' },
  { value: 'grouped', label: '多岗位' },
];
/** 原生 :91 —— 切换岗位数量时清空的字段闭集。 */
const MODE_CLEAR_KEYS = ['start', 'end', 'location', 'capacity', 'flexibleCapacity', 'serviceHours', 'trainingHours', 'travelHours', 'work'] as const;
const FLEXIBLE_HINT = '1–10人；0为关闭';

/**
 * 种子内容解析失败时的占位：不能再调 `normalizeWorkspaceDraft({})`（它会 throw
 * 「请填写活动名称」，把一条可呈现的错误变成渲染期崩溃）。表单本身不渲染。
 */
const BLANK_DRAFT: WorkspaceDraft = {
  name: '',
  region: '',
  category: '',
  responsibleId: '',
  description: '',
  bookingMode: '',
  date: '',
  endDate: '',
  start: '',
  end: '',
  deadline: '',
  location: '',
  capacity: '',
  serviceHours: '',
  trainingHours: '',
  travelHours: '',
  work: '',
  notice: '',
  qqGroup: '',
  invitation: '',
  notes: '',
  positions: [],
};

type PositionKey = keyof Omit<WorkspacePosition, 'id'>;
const POSITION_FIELDS: readonly [PositionKey, string, string][] = [
  ['name', '岗位名称', 'text'],
  ['date', '日期', 'date'],
  ['start', '开始时间', 'time'],
  ['end', '结束时间', 'time'],
  ['location', '地点', 'text'],
  ['capacity', '人数', 'number'],
  ['serviceHours', '服务时长', 'number'],
  ['trainingHours', '培训时长', 'number'],
  ['travelHours', '交通时长', 'number'],
  ['work', '工作内容', 'text'],
];
const POSITION_HEADINGS = ['岗位与人数', '日期与时间', '地点与工作', '时长（小时）', '操作'];
/** 原生 :101 的列归属。 */
const POSITION_CELL: Readonly<Record<string, number>> = {
  name: 0,
  capacity: 0,
  flexibleCapacity: 0,
  date: 1,
  start: 1,
  end: 1,
  location: 2,
  work: 2,
  serviceHours: 3,
  trainingHours: 3,
  travelHours: 3,
};

const UNIFIED_FIELDS: readonly [keyof WorkspaceDraft, string, string][] = [
  ['start', '开始时间', 'time'],
  ['end', '结束时间', 'time'],
  ['location', '地点', 'text'],
  ['capacity', '报名人数', 'number'],
  ['serviceHours', '服务时长', 'number'],
  ['trainingHours', '培训时长', 'number'],
  ['travelHours', '交通时长', 'number'],
  ['work', '工作内容', 'text'],
];

export interface DraftFormSaveResult {
  id?: string;
  version: number;
  content: WorkspaceDraft;
  access?: DraftAccess;
}

/** 审批分支用 workspace-content 端点替换草稿端点（原生 :24-27）。 */
export interface DraftFormEndpoints {
  save: (args: { id: string; expectedVersion: number; content: WorkspaceDraft }) => Promise<DraftFormSaveResult>;
  preview: (id: string, expectedVersion: number) => Promise<DraftPreview>;
  confirmPreview: (id: string, body: { expectedVersion: number; digest: string }) => Promise<unknown>;
  submit: (id: string, body: { expectedVersion: number; digest: string }) => Promise<unknown>;
}

export interface DraftFormHandle {
  hasUnsaved: () => boolean;
  isSaving: () => boolean;
  getId: () => string;
  focusName: () => void;
  /** 审批抽屉把保存/提交按钮移到 footer（原生 :31 的 DOM 移动），由这里代触发。 */
  save: () => void;
  previewAndSubmit: () => void;
}

export interface DraftFormProps {
  initial: DraftPayload;
  notify: Notify;
  endpoints: DraftFormEndpoints;
  creationScopes?: CreationScope[] | null;
  editable?: boolean;
  allowSubmit?: boolean;
  saveLabel?: string;
  showSubmissionActions?: boolean;
  ownerNode?: ReactNode;
  actionsNode?: ReactNode;
  /** true 时工具条不再渲染保存/预览按钮，改由外部（抽屉 footer）通过 handle 触发。 */
  externalActions?: boolean;
  saveVariant?: 'primary' | 'secondary';
  onLockedChange?: (locked: boolean) => void;
  onSubmitted?: (id: string) => void | Promise<void>;
  onSaved?: (result: DraftFormSaveResult) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onPendingChange?: (pending: boolean, busy: boolean) => void;
  onRecheck?: (version: number, local: WorkspaceDraft, dirty: boolean) => Promise<boolean>;
}

function errorStatus(error: unknown): number {
  if (error instanceof ApiError) return error.status;
  const code = (error as { statusCode?: number } | null)?.statusCode;
  return typeof code === 'number' ? code : 0;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** 同名账号要带 id 才能区分（原生 :64、activity-project-people.js:23）。 */
function choiceLabel(rows: readonly ResponsibleOption[], row: ResponsibleOption): string {
  return rows.filter((other) => other.name === row.name).length > 1 ? `${row.name}（${row.id}）` : row.name;
}

function withMissing(rows: readonly ResponsibleOption[], selected: readonly string[], loading: boolean): ResponsibleOption[] {
  const missing = selected.filter((id) => !rows.some((row) => row.id === id)).map((id) => ({ id, name: loading ? id : `${id}（已不在有效名单）` }));
  return [...rows, ...missing];
}

export const ActivityDraftForm = forwardRef<DraftFormHandle, DraftFormProps>(function ActivityDraftForm(
  {
    initial,
    notify,
    endpoints,
    creationScopes = null,
    editable = false,
    allowSubmit = true,
    saveLabel = '保存草稿',
    showSubmissionActions = true,
    ownerNode,
    actionsNode,
    externalActions = false,
    saveVariant = 'secondary',
    onLockedChange,
    onSubmitted,
    onSaved,
    onDirtyChange,
    onPendingChange,
    onRecheck,
  },
  ref,
): ReactElement {
  const seed = useMemo(() => {
    try {
      const content = normalizeWorkspaceDraft(initial.content);
      return { content, message: null as string | null };
    } catch (error) {
      return { content: null, message: errorText(error, '草稿内容无效') };
    }
  }, [initial.content]);

  const [content, setContent] = useState<WorkspaceDraft>(() => seed.content ?? BLANK_DRAFT);
  const [version, setVersion] = useState(initial.version);
  const [draftId, setDraftId] = useState(initial.id);
  const [saved, setSaved] = useState(() => JSON.stringify(seed.content ?? {}));
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [blocking, setBlocking] = useState<string | null>(seed.message);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ data: DraftPreview; confirmable: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewStale, setPreviewStale] = useState(false);

  const [responsibleRows, setResponsibleRows] = useState<ResponsibleOption[]>([]);
  const [responsibleMessage, setResponsibleMessage] = useState('');
  const [responsibleLoading, setResponsibleLoading] = useState(false);
  const [people, setPeople] = useState<ProjectPeopleOptions | null>(null);
  const [peopleMessage, setPeopleMessage] = useState('');
  const [peopleLoading, setPeopleLoading] = useState(false);

  const contentRef = useRef(content);
  const versionRef = useRef(version);
  const idRef = useRef(draftId);
  const savedRef = useRef(saved);
  const pristineRef = useRef(saved);
  const manualRef = useRef(false);
  const autoNoticeRef = useRef(seed.content ? isWorkspaceNoticeAuto(seed.content) : false);
  const previousModeRef = useRef(seed.content?.bookingMode ?? '');
  const busyRef = useRef(false);
  const uncertainRef = useRef(false);
  const submittingRef = useRef(false);
  const responsibleSeq = useRef(0);
  const peopleSeq = useRef(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const noticeRef = useRef<FieldHandle | null>(null);
  const nameRef = useRef<FieldHandle | null>(null);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const namesId = useId();

  const ownerId = initial.ownerId || seed.content?.projectOwnerId || '';
  const usesPeople = Boolean(ownerId);
  const canEdit = editable && !locked;
  // normalizeWorkspaceDraft has already validated the special's shape.
  const special = isScheduleSpecial(content.special) ? content.special as ScheduleDraft : null;
  // 徽章与预览/提交门禁同用 saved 基线（原生 :21/:44）：自动通知/名单回填虽不算
  // 手改（pristine 前进），但服务端尚未持有该内容，须先保存才能预览提交。
  const unsaved = JSON.stringify(content) !== saved;

  useEffect(() => {
    versionRef.current = version;
  }, [version]);
  useEffect(() => {
    idRef.current = draftId;
  }, [draftId]);
  useEffect(() => {
    savedRef.current = saved;
  }, [saved]);
  useEffect(() => {
    onDirtyChange?.(JSON.stringify(content) !== pristineRef.current);
  }, [content, onDirtyChange]);
  useEffect(() => {
    if (feedback) feedbackRef.current?.focus();
  }, [feedback]);
  useEffect(() => {
    onLockedChange?.(busy || uncertain || !canEdit);
    onPendingChange?.(busy || uncertain, busy);
  }, [busy, canEdit, onLockedChange, onPendingChange, uncertain]);

  /**
   * 原生 update(key)：自动通知跟随、pristine 基线、状态文案、预览失效。
   * `automatic` 的改动（人员名单回填）不算用户手改，不推进 pristine 之外的脏判定。
   */
  const commit = useCallback((next: WorkspaceDraft, options: { automatic?: boolean; key?: string } = {}) => {
    const { automatic = false, key } = options;
    if (!automatic) manualRef.current = true;
    let auto = autoNoticeRef.current;
    let value = next;
    if (key === 'notice') auto = false;
    else if (auto && (next.bookingMode || next.notice)) value = { ...next, notice: workspaceNoticeWhileEditing(next) };
    autoNoticeRef.current = auto;
    contentRef.current = value;
    setContent(value);
    if (automatic && !manualRef.current) {
      const snapshot = JSON.stringify(value);
      pristineRef.current = snapshot;
    }
    setPreviewStale(true);
    setBlocking(null);
  }, []);

  const patch = useCallback(
    (key: keyof WorkspaceDraft, value: string) => {
      commit({ ...contentRef.current, [key]: value }, { key });
    },
    [commit],
  );

  /** 原生 run()：busy 互斥 + 冲突文案 + 网络不确定锁定。 */
  const run = useCallback(
    async (action: () => Promise<void>, options: { readOnly?: boolean } = {}) => {
      const readOnly = options.readOnly ?? false;
      if ((!canEdit && !readOnly) || busyRef.current || uncertainRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        await action();
        setFeedback(null);
      } catch (error) {
        const message = errorText(error, '操作未完成');
        const status = errorStatus(error);
        const conflicted = status === 409 && !/重叠|岗位时段冲突/.test(message);
        const unknown = !readOnly && (!status || status >= 500 || status === 408);
        setFeedback(message);
        setPreview(null);
        if (unknown || conflicted) {
          uncertainRef.current = true;
          setUncertain(true);
          notify({ tone: 'warning', title: unknown ? '操作结果待核对' : '活动状态已变化', message: '请先核对最新版本，填写内容已保留。' });
        } else {
          notify({ tone: 'error', title: readOnly ? '信息加载失败，请重试' : '操作未完成，输入已保留', message });
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
        setPreviewStale(false);
      }
    },
    [canEdit, notify],
  );

  const recheck = useCallback(async () => {
    if (!onRecheck || busyRef.current || !uncertainRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const resume = await onRecheck(versionRef.current, contentRef.current, JSON.stringify(contentRef.current) !== pristineRef.current);
      if (resume) {
        uncertainRef.current = false;
        setUncertain(false);
        setFeedback(null);
      }
    } catch (error) {
      setFeedback(errorText(error, '核对失败，请稍后重试'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [onRecheck]);

  /* ---------------------------------------------------------------- 人员名单 */

  const refreshResponsible = useCallback(async () => {
    const sequence = ++responsibleSeq.current;
    const current = contentRef.current;
    const selected = workspaceResponsibleIds(current);
    setResponsibleRows([]);
    if (!current.region || !current.category) {
      setResponsibleLoading(false);
      setResponsibleMessage('请先选择活动地区和类别');
      return;
    }
    setResponsibleLoading(true);
    setResponsibleMessage('正在加载负责人名单…');
    try {
      const options = await loadResponsibleOptions({ region: current.region, category: current.category });
      if (sequence !== responsibleSeq.current) return;
      setResponsibleRows(options);
      setResponsibleLoading(false);
      setResponsibleMessage(
        selected.some((id) => !options.some((row) => row.id === id))
          ? '请取消已失效的负责人并重新选择'
          : options.length
            ? ''
            : '暂无符合条件的负责人，请联系平台总权限管理员配置活动角色',
      );
    } catch (error) {
      if (sequence !== responsibleSeq.current) return;
      setResponsibleLoading(false);
      setResponsibleMessage(
        errorStatus(error) === 503
          ? '活动权限名单暂不可用，请由超管在管理员中心的「活动权限与负责人配置」中核对'
          : errorText(error, '负责人名单加载失败，请稍后重试'),
      );
    }
  }, []);

  const refreshPeople = useCallback(
    async (reset = false) => {
      const sequence = ++peopleSeq.current;
      const current = contentRef.current;
      setPeople(null);
      setPeopleLoading(true);
      let base = current;
      if (reset) {
        base = { ...current, responsibleId: '', responsibleIds: [] };
        delete base.projectOwnerId;
        delete base.reviewerIds;
        contentRef.current = base;
        setContent(base);
      }
      if (!base.region || !base.category) {
        setPeopleLoading(false);
        setPeopleMessage('请选择活动地区和类别后配置协作负责人及审批人。');
        return;
      }
      setPeopleMessage('正在加载当前地区和中心的人员…');
      try {
        const result = await loadProjectPeopleOptions({ region: base.region, category: base.category });
        if (sequence !== peopleSeq.current) return;
        setPeople(result);
        setPeopleLoading(false);
        let next = contentRef.current;
        if (canEdit) {
          next = {
            ...next,
            projectOwnerId: ownerId,
            responsibleId: ownerId,
            responsibleIds: [ownerId, ...workspaceResponsibleIds(next).filter((id) => id !== ownerId)],
            reviewerIds: next.reviewerIds === undefined ? [...result.defaultReviewerIds] : next.reviewerIds,
          };
        }
        commit(next, { automatic: !reset });
        setPeopleMessage(
          result.unavailableDefaults.length
            ? `默认审批人中 ${result.unavailableDefaults.join('、')} 尚未配置有效审批角色，请核对人员配置；当前已选审批人任意一位通过即生效。`
            : '默认选中对应中心主席、金中宸和袁金雨的有效账号；任意一位通过即生效。',
        );
      } catch (error) {
        if (sequence !== peopleSeq.current) return;
        setPeopleLoading(false);
        setPeopleMessage(errorText(error, '人员名单加载失败，请稍后重试。'));
      }
    },
    [canEdit, commit, ownerId],
  );

  const resetPeople = useCallback(() => {
    if (usesPeople) {
      void refreshPeople(true);
      return;
    }
    commit({ ...contentRef.current, responsibleId: '', responsibleIds: [] });
    void refreshResponsible();
  }, [commit, refreshPeople, refreshResponsible, usesPeople]);

  useEffect(() => {
    if (usesPeople) void refreshPeople();
    else void refreshResponsible();
    // 只在挂载时取一次；地区/类别变化由 resetPeople 显式重取（原生 :153）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------------------------------------ 通知正文高度 */

  const sizeNotice = useCallback(() => {
    const node = noticeRef.current?.control;
    if (!(node instanceof HTMLTextAreaElement) || !node.isConnected) return;
    setCssVars(node, { 'notice-height': 'auto' });
    const style = getComputedStyle(node);
    const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    setCssVars(node, { 'notice-height': `${Math.ceil(Math.max(180, node.scrollHeight + border))}px` });
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    let width = -1;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? -1;
      if (next === width) return;
      width = next;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sizeNotice);
    });
    observer.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [sizeNotice]);

  useEffect(() => {
    sizeNotice();
  }, [content.notice, sizeNotice]);

  // Field 不转发 `list`，用 DOM 属性补上原生 :115 的排班专项名称建议（非样式，CSP 无关）。
  useEffect(() => {
    const control = nameRef.current?.control;
    if (!control) return;
    if (content.category === '排班专项') control.setAttribute('list', namesId);
    else control.removeAttribute('list');
  }, [content.category, namesId]);

  /* ------------------------------------------------------------------ 动作 */

  const save = useCallback(() => {
    void run(async () => {
      let normalized: WorkspaceDraft;
      try {
        normalized = normalizeWorkspaceDraft(contentRef.current);
      } catch (error) {
        // Tier A：连保存都硬阻断，单条错误显示在表单顶部（§4.3）。
        const message = errorText(error, '草稿字段无效');
        setBlocking(message);
        notify({ tone: 'error', title: '请先修正草稿内容', message });
        return;
      }
      const result = await endpoints.save({ id: idRef.current, expectedVersion: versionRef.current, content: normalized });
      const next = normalizeWorkspaceDraft(result.content);
      if (result.id) {
        idRef.current = result.id;
        setDraftId(result.id);
      }
      versionRef.current = result.version;
      setVersion(result.version);
      contentRef.current = next;
      setContent(next);
      const snapshot = JSON.stringify(next);
      savedRef.current = snapshot;
      setSaved(snapshot);
      pristineRef.current = snapshot;
      manualRef.current = false;
      if (result.access?.canEdit === false) {
        setLocked(true);
        notify({ tone: 'warning', title: '已保存，当前状态暂不能继续编辑', message: '请重新打开活动核对最新权限和状态。' });
      }
      setBlocking(null);
      onSaved?.(result);
    });
  }, [endpoints, notify, onSaved, run]);

  const openPreview = useCallback(
    (confirmable: boolean) => {
      void run(
        async () => {
          if (confirmable && JSON.stringify(contentRef.current) !== savedRef.current) {
            notify({ tone: 'warning', title: '请先保存草稿' });
            return;
          }
          const data = await endpoints.preview(idRef.current, versionRef.current);
          setPreview({ data, confirmable });
        },
        { readOnly: true },
      );
    },
    [endpoints, notify, run],
  );

  const submitPreview = useCallback(() => {
    const current = preview;
    if (!current) return;
    void run(async () => {
      if (JSON.stringify(contentRef.current) !== savedRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      try {
        const body = { expectedVersion: versionRef.current, digest: current.data.digest };
        await endpoints.confirmPreview(idRef.current, body);
        await endpoints.submit(idRef.current, body);
        const snapshot = JSON.stringify(contentRef.current);
        savedRef.current = snapshot;
        setSaved(snapshot);
        pristineRef.current = snapshot;
        setLocked(true);
        // The write is acknowledged. The outer approval drawer can now close.
        busyRef.current = false;
        submittingRef.current = false;
        setSubmitting(false);
        setPreview(null);
        await onSubmitted?.(idRef.current);
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    });
  }, [endpoints, onSubmitted, preview, run]);

  const changeScope = useCallback(
    async (region: string, category: string) => {
      const current = contentRef.current;
      const enteringSchedule = category === '排班专项' && !current.special;
      const leavingSchedule = category !== '排班专项' && current.special;
      if (leavingSchedule || (enteringSchedule && (current.positions.length || current.bookingMode === 'unified'))) {
        const ok = await confirmAction({
          title: '切换活动类别？',
          description: '切换后会清空当前岗位和排班安排。',
          confirmLabel: '切换',
        });
        if (!ok) return;
      }
      const next: WorkspaceDraft = { ...contentRef.current, region, category };
      if (enteringSchedule) {
        next.special = { v: 1, type: 'schedule', dates: [], places: [], cutoffMinutes: 1440 };
        next.bookingMode = 'grouped';
        next.positions = [];
        if (current.bookingMode === 'unified') {
          for (const key of MODE_CLEAR_KEYS) {
            if (key !== 'work') next[key] = '';
          }
        }
        previousModeRef.current = 'grouped';
      } else if (leavingSchedule) {
        delete next.special;
      }
      commit(next);
      resetPeople();
    },
    [commit, resetPeople],
  );

  const changeMode = useCallback(
    async (value: string) => {
      const previous = previousModeRef.current;
      if (previous && value !== previous) {
        const ok = await confirmAction({ title: '切换岗位数量？', description: '当前岗位安排将清空。', confirmLabel: '切换' });
        if (!ok) return;
      }
      const next: WorkspaceDraft = { ...contentRef.current };
      if (value !== previous) {
        next.positions = [];
        for (const key of MODE_CLEAR_KEYS) next[key] = '';
      }
      next.bookingMode = value;
      previousModeRef.current = value;
      commit(next);
    },
    [commit],
  );

  const patchPosition = useCallback(
    (id: string, key: PositionKey | 'flexibleCapacity', value: string) => {
      const positions = contentRef.current.positions.map((position) => (position.id === id ? { ...position, [key]: value } : position));
      commit({ ...contentRef.current, positions });
    },
    [commit],
  );

  const addPosition = useCallback(() => {
    const position: WorkspacePosition = {
      id: crypto.randomUUID(),
      name: '',
      date: contentRef.current.date,
      start: '',
      end: '',
      campus: '',
      location: '',
      capacity: '',
      serviceHours: '',
      trainingHours: '',
      travelHours: '',
      work: '',
    };
    commit({ ...contentRef.current, positions: [...contentRef.current.positions, position] });
  }, [commit]);

  const copyPosition = useCallback(
    (id: string) => {
      const source = contentRef.current.positions.find((position) => position.id === id);
      if (!source) return;
      commit({ ...contentRef.current, positions: [...contentRef.current.positions, { ...source, id: crypto.randomUUID() }] });
    },
    [commit],
  );

  const removePosition = useCallback(
    (id: string) => {
      commit({ ...contentRef.current, positions: contentRef.current.positions.filter((position) => position.id !== id) });
    },
    [commit],
  );

  const regenerateNotice = useCallback(async () => {
    const current = contentRef.current;
    if (current.notice) {
      const ok = await confirmAction({ title: '替换通知正文？', description: '根据当前活动和岗位安排重新生成。', confirmLabel: '替换' });
      if (!ok) return;
    }
    try {
      const notice = workspaceNotice(current);
      autoNoticeRef.current = true;
      commit({ ...current, notice });
    } catch (error) {
      const message = errorText(error, '请先检查草稿内容');
      setBlocking(message);
      notify({ tone: 'error', title: '通知暂时无法生成', message });
    }
  }, [commit, notify]);

  const toggleResponsible = useCallback(
    (id: string, checked: boolean) => {
      const ids = workspaceResponsibleIds(contentRef.current);
      const responsibleIds = checked ? [...ids, id] : ids.filter((row) => row !== id);
      commit({ ...contentRef.current, responsibleIds, responsibleId: responsibleIds[0] || '' });
    },
    [commit],
  );

  const toggleCollaborator = useCallback(
    (id: string, checked: boolean) => {
      const current = contentRef.current;
      const ids = workspaceResponsibleIds(current).filter((row) => row !== ownerId);
      const next = checked ? [...ids, id] : ids.filter((row) => row !== id);
      commit({ ...current, responsibleId: ownerId, responsibleIds: [ownerId, ...next] });
    },
    [commit, ownerId],
  );

  const toggleReviewer = useCallback(
    (id: string, checked: boolean) => {
      const current = contentRef.current;
      const ids = current.reviewerIds ?? [];
      commit({ ...current, reviewerIds: checked ? [...ids, id] : ids.filter((row) => row !== id) });
    },
    [commit],
  );

  useImperativeHandle(
    ref,
    () => ({
      hasUnsaved: () => JSON.stringify(contentRef.current) !== pristineRef.current,
      isSaving: () => busyRef.current,
      getId: () => idRef.current,
      focusName: () => nameRef.current?.focus(),
      save: () => save(),
      previewAndSubmit: () => openPreview(true),
    }),
    [openPreview, save],
  );

  /* ------------------------------------------------------------------ 渲染 */

  const regionOptions = useMemo(
    () => REGION_OPTIONS.map((option) => (option.value && creationScopes ? { ...option, disabled: !creationScopes.some((scope) => scope.region === option.value) } : option)),
    [creationScopes],
  );
  const categoryOptions = useMemo(() => ['', ...workspaceCategories(content.region)].map((value) => ({ value, label: value || '请选择' })), [content.region]);

  const selectedResponsible = workspaceResponsibleIds(content);
  const responsibleChoices = withMissing(responsibleRows, selectedResponsible, responsibleLoading);
  const peopleLocked = !canEdit || !people || peopleLoading;
  const session = getSessionState().user as { accountId?: string; username?: string; realName?: string; label?: string } | null;
  const selfId = session?.accountId || session?.username || '';
  const personName = useCallback(
    (id: string) => {
      const rows = [people?.self, ...(people?.collaborators ?? []), ...(people?.reviewers ?? [])].filter(Boolean) as ResponsibleOption[];
      const found = rows.find((person) => person.id === id);
      if (found) return found.name;
      return selfId === id ? session?.realName || session?.label || id : id;
    },
    [people, selfId, session?.label, session?.realName],
  );

  const previewContent = preview?.data.content;
  const previewNames = useMemo(() => {
    if (!previewContent) return {};
    const rows = withMissing(responsibleRows, workspaceResponsibleIds(previewContent), false);
    const responsibleName =
      workspaceResponsibleIds(previewContent)
        .map((id) => {
          const row = rows.find((option) => option.id === id);
          return row ? choiceLabel(rows, row) : id;
        })
        .join('、') || '未选择';
    if (!usesPeople) return { responsibleName };
    return {
      responsibleName,
      projectOwnerName: personName(ownerId),
      collaboratorNames: workspaceResponsibleIds(previewContent)
        .filter((id) => id !== ownerId)
        .map(personName),
      reviewerNames: (previewContent.reviewerIds ?? []).map(personName),
    };
  }, [ownerId, personName, previewContent, responsibleRows, usesPeople]);

  if (!seed.content) {
    return (
      <div className="activity-draft-workspace">
        <Notice tone="error" title="草稿内容无法解析">
          {seed.message}
        </Notice>
      </div>
    );
  }

  const conflict = feedback ? /重叠|岗位时段冲突/.test(feedback) : false;
  const confirmDisabled = !preview || preview.data.errors.length > 0 || !allowSubmit || !canEdit || uncertain || unsaved || previewStale || submitting;
  const toolbarDisabled = busy || uncertain;

  const arrange = (
    <div className="activity-draft-grid">
      <Field
        name="deadline"
        label="报名截止时间（北京时间）"
        type="datetime-local"
        className="activity-draft-field-wide"
        value={content.deadline}
        onInput={(event) => patch('deadline', event.target.value)}
      />
      <Field name="date" label="活动开始日期" type="date" value={content.date} onInput={(event) => patch('date', event.target.value)} />
      <Field name="endDate" label="活动结束日期" type="date" value={content.endDate} onInput={(event) => patch('endDate', event.target.value)} />
      {content.bookingMode === 'unified'
        ? UNIFIED_FIELDS.map(([key, label, type]) => (
            <div key={key} className="contents">
              <Field
                name={key}
                label={label}
                type={type}
                step={type === 'time' ? 60 : 'any'}
                value={String(content[key] ?? '')}
                onInput={(event) => patch(key, event.target.value)}
              />
              {key === 'capacity' ? (
                <Field
                  name="flexibleCapacity"
                  label="弹性名额"
                  type="number"
                  min={0}
                  max={10}
                  step={1}
                  inputMode="numeric"
                  hint={FLEXIBLE_HINT}
                  value={content.flexibleCapacity || '0'}
                  onInput={(event) => patch('flexibleCapacity', event.target.value)}
                />
              ) : null}
            </div>
          ))
        : null}
    </div>
  );

  return (
    <div className="activity-draft-workspace" ref={rootRef}>
      <div className="activity-draft-toolbar">
        <Button variant="ghost" disabled={toolbarDisabled} onClick={() => openPreview(false)}>
          活动信息查看
        </Button>
        {externalActions ? null : (
          <>
            <Button variant="ghost" disabled={!canEdit || toolbarDisabled} onClick={() => nameRef.current?.focus()}>
              活动信息修改
            </Button>
            <span className="activity-draft-toolbar__divider" aria-hidden />
            {showSubmissionActions ? (
              <Button variant="primary" disabled={!canEdit || toolbarDisabled} onClick={() => openPreview(true)}>
                预览并提交
              </Button>
            ) : null}
            <Button variant={saveVariant} disabled={!canEdit || toolbarDisabled} onClick={save}>
              {saveLabel}
            </Button>
          </>
        )}
        <span className="t-caption" role="status">
          {unsaved ? '有未保存的修改' : '已保存'}
        </span>
        {actionsNode}
      </div>

      {blocking ? (
        <div className="activity-draft-feedback">
          <Notice tone="error" title="草稿内容无效，保存已阻断">
            {blocking}
          </Notice>
        </div>
      ) : null}
      {feedback ? (
        <div className="activity-draft-feedback" role="alert" tabIndex={-1} ref={feedbackRef}>
          <Notice tone={uncertain ? 'warning' : 'error'} title={uncertain ? '请先核对最新版本' : conflict ? '岗位时段与已有报名重叠' : '操作未完成，填写内容已保留'}>
            {feedback}
            {uncertain && !onRecheck ? ' 请关闭后重新打开活动核对结果，避免重复提交。' : null}
          </Notice>
          {uncertain && onRecheck ? (
            <Button variant="secondary" disabled={busy} loading={busy} onClick={() => void recheck()}>核对最新版本</Button>
          ) : null}
        </div>
      ) : null}

      <div className="activity-draft-workspace__form">
        <fieldset className="activity-draft-workspace__fields" disabled={!canEdit || toolbarDisabled}>
          <Panel title="基本信息">
            <div className="activity-draft-grid">
              <Field ref={nameRef} name="name" label="活动名称" value={content.name} onInput={(event) => patch('name', event.target.value)} />
              <Field name="region" label="活动地区" options={regionOptions} value={content.region} onInput={({ target }) => void changeScope(target.value, workspaceCategories(target.value).includes(content.category) ? content.category : '')} />
              <Field name="category" label="活动类别" options={categoryOptions} value={content.category} onInput={({ target }) => void changeScope(content.region, target.value)} />
              {usesPeople ? (
                <div className="activity-draft-field-wide activity-project-people stack-2">
                  <ReadonlyField label="立项负责人（本人）" name="projectOwnerId" value={personName(ownerId)} />
                  <div className="activity-people-pair">
                    <PeopleChoices
                      label="协作负责人（可多选）"
                      empty="选择协作负责人"
                      rows={withMissing((people?.collaborators ?? []).filter((row) => row.id !== ownerId), selectedResponsible.filter((id) => id !== ownerId), peopleLoading)}
                      selected={selectedResponsible.filter((id) => id !== ownerId)}
                      disabled={peopleLocked}
                      onToggle={toggleCollaborator}
                    />
                    <PeopleChoices
                      label="审批人（可多选）"
                      empty="选择审批人"
                      rows={withMissing(people?.reviewers ?? [], content.reviewerIds ?? [], peopleLoading)}
                      selected={content.reviewerIds ?? []}
                      disabled={peopleLocked}
                      onToggle={toggleReviewer}
                    />
                  </div>
                  <p className="t-caption activity-responsible-message" aria-live="polite">
                    {peopleMessage}
                  </p>
                </div>
              ) : (
                <div className="stack-2">
                  <fieldset className="field activity-responsible-picker" disabled={responsibleLoading || !canEdit}>
                    <legend className="field__label">活动负责人（可多选）</legend>
                    <div className="activity-responsible-choices">
                      {responsibleChoices.length ? (
                        responsibleChoices.map((row) => (
                          <Checkbox
                            key={row.id}
                            label={choiceLabel(responsibleChoices, row)}
                            checked={selectedResponsible.includes(row.id)}
                            onCheckedChange={(checked) => toggleResponsible(row.id, checked === true)}
                          />
                        ))
                      ) : (
                        <span className="t-caption">{responsibleLoading ? '正在加载负责人名单…' : '请选择活动负责人'}</span>
                      )}
                    </div>
                  </fieldset>
                  <span className="t-caption activity-responsible-message" aria-live="polite">
                    {responsibleMessage}
                  </span>
                  {ownerNode}
                </div>
              )}
              <Field
                name="description"
                label="活动说明"
                multiline
                rows={3}
                className="activity-draft-field-wide"
                value={content.description}
                onInput={(event) => patch('description', event.target.value)}
              />
            </div>
          </Panel>

          {special ? null : (
            <Panel title="岗位数量">
              <Field name="bookingMode" label="岗位数量" labelHidden options={MODE_OPTIONS} value={content.bookingMode} onInput={(event) => void changeMode(event.target.value)} />
            </Panel>
          )}

          {content.bookingMode ? (
            <>
              {special ? (
                canEdit ? (
                  <ScheduleEditor content={content} schedule={special} onChange={commit} />
                ) : (
                  <Panel title="排班专项安排">
                    <SpecialSummary special={special} />
                    <p className="t-secondary">{content.work || '工作内容待填写'}</p>
                  </Panel>
                )
              ) : (
                <Panel title="活动安排">{arrange}</Panel>
              )}

              {content.bookingMode === 'grouped' && !special ? (
                <Panel title="岗位安排">
                  <div className="stack-3">
                    <div className="activity-draft-table activity-position-cards">
                      <div className="activity-position-columns" aria-hidden>
                        {POSITION_HEADINGS.map((text) => (
                          <span key={text}>{text}</span>
                        ))}
                      </div>
                      {content.positions.map((position, index) => (
                        <article className="activity-position-card" data-position="true" key={position.id}>
                          <header className="activity-position-card__head">
                            <div className="activity-position-card__title">
                              <strong className="activity-position-label">{positionLabel(index + 1)}</strong>
                              <span className="t-caption">{position.name || '未命名岗位'}</span>
                            </div>
                            <div className="activity-position-card__actions">
                              <Button size="sm" variant="secondary" onClick={() => copyPosition(position.id)}>
                                复制
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => removePosition(position.id)}>
                                删除
                              </Button>
                            </div>
                          </header>
                          <div className="activity-position-card__body">
                            {[0, 1, 2, 3].map((cell) => (
                              <div className="activity-position-cell" data-label={POSITION_HEADINGS[cell]} key={cell}>
                                {POSITION_FIELDS.filter(([key]) => POSITION_CELL[key] === cell).map(([key, label, type]) => (
                                  <Field
                                    key={key}
                                    name={`${position.id}-${key}`}
                                    label={label}
                                    type={type}
                                    step={type === 'time' ? 60 : 'any'}
                                    value={String(position[key] ?? '')}
                                    onInput={(event) => patchPosition(position.id, key, event.target.value)}
                                  />
                                ))}
                                {cell === 0 ? (
                                  <Field
                                    name={`${position.id}-flexibleCapacity`}
                                    label="弹性名额"
                                    type="number"
                                    min={0}
                                    max={10}
                                    step={1}
                                    inputMode="numeric"
                                    hint={FLEXIBLE_HINT}
                                    value={position.flexibleCapacity || '0'}
                                    onInput={(event) => patchPosition(position.id, 'flexibleCapacity', event.target.value)}
                                  />
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </article>
                      ))}
                    </div>
                    <Button variant="secondary" onClick={addPosition}>
                      添加岗位
                    </Button>
                  </div>
                </Panel>
              ) : null}

              <Panel title="通知信息编辑">
                <div className="activity-draft-grid">
                  <Field
                    name="qqGroup"
                    label="QQ群号"
                    required
                    maxLength={30}
                    hint="必填，预览提交前请填写5至30位数字；报名邮件使用此群号。"
                    value={content.qqGroup}
                    onInput={(event) => patch('qqGroup', event.target.value)}
                  />
                  <Field name="invitation" label="邀请链接" type="url" maxLength={500} value={content.invitation} onInput={(event) => patch('invitation', event.target.value)} />
                  <Field
                    name="notes"
                    label="注意事项"
                    multiline
                    rows={3}
                    maxLength={500}
                    value={content.notes}
                    onInput={(event) => patch('notes', event.target.value)}
                  />
                </div>
              </Panel>

              <Panel title="报名通知" actions={<Button variant="secondary" onClick={() => void regenerateNotice()}>根据安排生成通知</Button>}>
                <Field
                  ref={noticeRef}
                  name="notice"
                  label="通知正文"
                  multiline
                  rows={7}
                  className="activity-notice-field"
                  value={content.notice}
                  onInput={(event) => patch('notice', event.target.value)}
                />
              </Panel>
            </>
          ) : null}
        </fieldset>
      </div>

      {content.category === '排班专项' ? (
        <datalist id={namesId} className="special-activity-names">
          {SCHEDULE_ACTIVITY_NAMES.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      ) : null}

      <Drawer
        open={preview !== null}
        title={preview?.confirmable ? '完整活动预览' : '活动信息'}
        width={1100}
        beforeClose={() => !submittingRef.current}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
        footer={
          <>
            <Button variant="secondary" disabled={submitting} onClick={() => { if (!submittingRef.current) setPreview(null); }}>
              返回
            </Button>
            {preview?.confirmable && canEdit ? (
              <Button variant="primary" disabled={confirmDisabled} onClick={submitPreview}>
                提交审核
              </Button>
            ) : null}
          </>
        }
      >
        {previewContent ? (
          <div className="stack-4">
            <ActivityInformationPreview content={previewContent} {...previewNames} />
            {preview && preview.data.errors.length ? <Notice tone="warning">{preview.data.errors.join('；')}</Notice> : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
});

/** 原生 activityMultiSelect 的等价物：带边框的可滚动多选清单（无模块级状态）。 */
function PeopleChoices({
  label,
  empty,
  rows,
  selected,
  disabled,
  onToggle,
}: {
  label: string;
  empty: string;
  rows: ResponsibleOption[];
  selected: string[];
  disabled: boolean;
  onToggle: (id: string, checked: boolean) => void;
}): ReactElement {
  return (
    <fieldset className="field activity-people-picker" disabled={disabled}>
      <legend className="field__label">{label}</legend>
      <div className="activity-responsible-choices">
        {rows.length ? (
          rows.map((row) => <Checkbox key={row.id} label={choiceLabel(rows, row)} checked={selected.includes(row.id)} onCheckedChange={(checked) => onToggle(row.id, checked === true)} />)
        ) : (
          <span className="t-caption">{empty}</span>
        )}
      </div>
    </fieldset>
  );
}

/** 已提交或只读的排班活动只展示已保存的配置。 */
function SpecialSummary({ special }: { special: Record<string, unknown> }): ReactElement {
  const dates = (special?.dates as string[] | undefined) ?? [];
  const places = (special?.places as { location?: string; periods?: { start: string; end: string; capacity: string }[] }[] | undefined) ?? [];
  const cutoff = Math.max(1440, Number(special?.cutoffMinutes) || 0);
  return (
    <dl className="dl">
      <div>
        <dt>服务日期</dt>
        <dd>{dates.length ? dates.join('、') : '未配置'}</dd>
      </div>
      <div>
        <dt>报名截止</dt>
        <dd>开始前 {cutoff} 分钟</dd>
      </div>
      {places.map((place, index) => (
        <div key={`${place.location ?? 'place'}-${index}`}>
          <dt>{place.location || `地点${index + 1}`}</dt>
          <dd>
            {(place.periods ?? []).map((period) => `${period.start}–${period.end}（${period.capacity}人）`).join('、') || '未配置时段'}
          </dd>
        </div>
      ))}
    </dl>
  );
}