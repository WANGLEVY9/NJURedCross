'use client';

/**
 * 手动添加时长人员 —— 原生 `pages/manual-hours-dialog.js`（152 行）。
 *
 * 普通活动与专项时长共用岗位选择、服务明细、核验和重试逻辑。普通活动可搜索
 * 平台成员，培训时长按整数填写。终审重新读取版本后仅替换 token，不修改原请求。
 *
 * 幂等身份逐字保留：`requestId` 只铸造一次；「写入可能已经发生」的失败
 * （无 status、408、5xx、manual_hours_version_conflict、manual_hours_closed）
 * 锁住表单并原样重放同一份 submitted，4xx 业务拒绝才换新的 requestId。
 * 冻结的 `useUncertainAction` 只认 `!status || status>=500`，会把 408 与版本冲突
 * 判成确定性拒绝并重铸 requestId，等于允许重复写入，所以这里保留原生判定。
 *
 * 覆盖层选型（§5.4）：原生用 `openModal` 承载可编辑表单，这里改 Drawer（窄屏
 * Sheet）。草稿仍写 sessionStorage，键与原生完全一致。
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { canResumeManualHoursDraft, manualHoursClosePrompt } from '@njuredcross/shared/activity-running';
import { finalTrainingHours } from '@njuredcross/shared/activity-final-hours';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { confirmAction, openDrawer, openSheet, type OverlayController } from '@/components/ui/overlay';
import { detachOverlay } from '@/components/ui/overlay/store';
import { ApiError, getSessionState } from '@/lib/api';
import { HoursFields, draftValues, hoursDraftError, makeHoursDraft, type HoursDraft } from './hours-fields';
import { entryValues, HOUR_VALUE_KEYS, text, type HoursValues, type ServiceEvent } from './service-state';
import type { HoursParticipantInput, ManualHoursDraft } from './registry-api';
import { readSupplementDirectory, type FinalHoursPayload, type ManualHoursInput, type SupplementDirectoryItem } from './roster-api';

type Notify = (flash: ConsoleFlash) => void;

export interface ManualHoursPosition {
  id: string;
  name: string;
  event?: ServiceEvent;
}

export interface ManualHoursDialogOptions {
  key: string;
  resume?: ManualHoursDraft | null;
  positions: ManualHoursPosition[];
  activity?:
    | { stage: 'running'; eventId: string; token?: string }
    | { stage: 'final'; eventId: string; token: string; loadLatest: () => Promise<FinalHoursPayload['result']> };
  submit: (body: HoursParticipantInput & ManualHoursInput) => Promise<unknown>;
  onSaving?: (value: boolean) => void;
  onSaved?: () => void | Promise<void>;
}

const INTRO = '补录人员会同步到活动报名总表，并保留人工核验依据；主席团确认后才计入导出表。';
const NO_POSITION = '先选择实际岗位，系统会带出该岗位的预设时长与工作内容。';
const PICK_POSITION = '请选择实际服务岗位后再提交';
const CHECK_EVIDENCE = '请先核对实际服务及补录依据';
const EVIDENCE_LABEL = '已核对实际服务及补录依据';
const RECONCILE_FEEDBACK = '填写内容已保留，请在此窗口核对并重试，避免重复添加。';
const SUCCESS_TITLE = '人员已添加，等待主席团确认后计入导出';
const REFRESH_FAILED = '人员已添加，列表刷新失败，请刷新核对';
const RECONCILE_CODES = ['manual_hours_version_conflict', 'manual_hours_closed'];

interface ManualForm {
  accountId?: string;
  name: string;
  studentId: string;
  department: string;
  email: string;
  positionId: string;
  reason: string;
  checked: boolean;
  draft: HoursDraft | null;
}

function detailsOf(values: HoursValues): Record<string, string> {
  const details: Record<string, string> = {};
  for (const key of HOUR_VALUE_KEYS) details[key] = values[key];
  return details;
}

/** `manual-hours-dialog.js:24`，逐字。 */
function needsReconcile(error: unknown): boolean {
  const status = error instanceof ApiError ? error.status : 0;
  const code = error instanceof ApiError ? error.code : '';
  return !status || status === 408 || status >= 500 || RECONCILE_CODES.includes(code);
}

function presetDraft(position: ManualHoursPosition | undefined, integerTraining: boolean): HoursDraft | null {
  if (!position) return null;
  const event = position.event;
  const values = entryValues(null, { _id: '', 报名日期: event?.['报名日期'], 报名时段: event?.['报名时段'] }, event);
  if (integerTraining && values.trainingHours && Number.isFinite(Number(values.trainingHours))) {
    values.trainingHours = String(finalTrainingHours(values.trainingHours));
  }
  return makeHoursDraft(values);
}

function completeRequest(body: HoursParticipantInput): body is HoursParticipantInput & ManualHoursInput {
  return body.evidenceChecked === true && !!body.details &&
    HOUR_VALUE_KEYS.every((key) => key === 'remark' || Object.hasOwn(body.details, key));
}

/** 与两个活动入口共用 E29。关键词变化后，旧响应不能成为下一次选择。 */
function MemberSearch({
  eventId,
  disabled,
  required,
  onPick,
  onSearch,
}: {
  eventId: string;
  disabled: boolean;
  required: boolean;
  onPick: (person: SupplementDirectoryItem) => void;
  onSearch: () => void;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<SupplementDirectoryItem[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'failed'>('idle');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const term = query.trim();
    if (disabled || term.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      readSupplementDirectory(eventId, term).then(
        (response) => {
          if (!active) return;
          setItems(response.items ?? []);
          setStatus('done');
        },
        () => {
          if (active) setStatus('failed');
        },
      );
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [disabled, eventId, query, retry]);

  const search = (value: string) => {
    setQuery(value);
    setItems([]);
    setStatus(value.trim().length < 2 ? 'idle' : 'loading');
  };

  return (
    <div className="stack-2 grid-cols-1">
      <Field
        label="搜索人员（姓名或学号，至少 2 个字）"
        name="manual-hours-search"
        type="search"
        autoComplete="off"
        hint={required ? '请从结果中选择参与者，院系可补填。' : '可选择已注册成员，也可在下方直接填写。'}
        value={query}
        disabled={disabled}
        onInput={(event) => {
          onSearch();
          search(event.target.value);
        }}
      />
      <div role="status" className="t-caption text-muted empty:hidden">
        {status === 'loading' ? '正在检索…' : null}
        {status === 'done' && !items.length ? '未找到匹配的已注册成员，请核对姓名或学号。' : null}
        {status === 'failed' ? (
          <Button size="sm" variant="ghost" disabled={disabled} onClick={() => {
            setStatus('loading');
            setRetry((value) => value + 1);
          }}>
            人员目录加载失败，点击重试
          </Button>
        ) : null}
      </div>
      {items.map((person) => (
        <Button
          key={person.accountId}
          size="sm"
          variant="ghost"
          className="h-auto min-h-8 w-full justify-start py-1 text-left whitespace-normal [overflow-wrap:anywhere]"
          disabled={disabled}
          onClick={() => {
            search('');
            onPick(person);
          }}
        >
          {`${person.name ?? ''} · ${person.studentId ?? ''} · ${person.department || '院系未填'}`}
        </Button>
      ))}
    </div>
  );
}

function readStored(storageKey: string): ManualHoursDraft | null {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey) || 'null') as ManualHoursDraft | null;
  } catch {
    return null;
  }
}

function Body({
  options,
  notify,
  getController,
}: {
  options: ManualHoursDialogOptions;
  notify: Notify;
  getController: () => OverlayController | null;
}): ReactElement {
  const { key, positions, resume, activity, submit, onSaving, onSaved } = options;
  const user = getSessionState().user;
  const storageKey = `manual-hours:${text(user?.username || user?.accountId)}:${key}`;
  const multiplePositions = positions.length > 1;
  const directoryRequired = activity?.stage === 'running';

  const [controller, setController] = useState<OverlayController | null>(null);
  const [form, setForm] = useState<ManualForm>(() => ({
    name: '',
    studentId: '',
    department: '',
    email: '',
    positionId: multiplePositions ? '' : positions[0]?.id || '',
    reason: '',
    checked: false,
    draft: null,
  }));
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);

  const formRef = useRef(form);
  const busyRef = useRef(false);
  const dirtyRef = useRef(false);
  const storedRef = useRef(false);
  const submittedRef = useRef<HoursParticipantInput | null>(null);
  const requestIdRef = useRef('');
  const seeded = useRef(false);
  const handles = useRef(new Map<string, FieldHandle>());
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedback) feedbackRef.current?.scrollIntoView({ block: 'nearest' });
  }, [feedback]);

  useEffect(() => {
    setController(getController());
  }, [getController]);

  const payloadOf = useCallback(
    (next: ManualForm): HoursParticipantInput => ({
      requestId: requestIdRef.current,
      eventId: next.positionId,
      ...(next.accountId ? { accountId: next.accountId } : {}),
      ...(activity?.token ? { token: activity.token } : {}),
      name: next.name.trim(),
      studentId: next.studentId.trim(),
      department: next.department.trim(),
      email: next.email.trim(),
      details: next.draft ? detailsOf(draftValues(next.draft)) : {},
      reason: next.reason.trim(),
      evidenceChecked: next.checked,
    }),
    [activity],
  );

  const remember = useCallback(
    (next: ManualForm) => {
      try {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({ ...payloadOf(next), ...(submittedRef.current ? { submitted: submittedRef.current } : {}) }),
        );
        storedRef.current = true;
      } catch {
        storedRef.current = false;
      }
    },
    [payloadOf, storageKey],
  );

  const update = useCallback(
    (patch: Partial<ManualForm>) => {
      const next = { ...formRef.current, ...patch };
      if (activity && !Object.hasOwn(patch, 'checked')) next.checked = false;
      setFeedback(null);
      formRef.current = next;
      setForm(next);
      dirtyRef.current = true;
      remember(next);
    },
    [activity, remember],
  );

  // 已提交的请求优先于尚未提交的草稿。未选岗时只恢复人员与依据。
  useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    const stored = readStored(storageKey);
    const usable = canResumeManualHoursDraft(positions, stored, Boolean(resume)) ? stored : null;
    const seed = usable ?? (resume ? { ...resume, submitted: { ...resume } } : null);
    storedRef.current = Boolean(usable);
    requestIdRef.current = text(seed?.requestId) || crypto.randomUUID();
    submittedRef.current = (seed?.submitted as HoursParticipantInput | undefined) ?? null;
    const positionId = text(seed?.eventId) || (multiplePositions ? '' : positions[0]?.id || '');
    const position = positions.find((row) => row.id === positionId);
    const storedDetails = position && seed?.details;
    const next: ManualForm = {
      accountId: activity ? seed?.accountId : undefined,
      name: text(seed?.name),
      studentId: text(seed?.studentId),
      department: text(seed?.department),
      email: text(seed?.email),
      positionId,
      reason: text(seed?.reason),
      checked: Boolean(position) && seed?.evidenceChecked === true,
      draft: storedDetails
        ? makeHoursDraft({ ...entryValues(null, null, position?.event), ...storedDetails } as HoursValues)
        : presetDraft(position, Boolean(activity)),
    };
    formRef.current = next;
    setForm(next);
    dirtyRef.current = Boolean(seed);
    setUncertain(Boolean(submittedRef.current));
  }, [activity, multiplePositions, positions, resume, storageKey]);

  // 补录会保留会话草稿，不能使用通用表单的“放弃修改”提示。
  useEffect(() => {
    if (!controller) return;
    controller.setCloseGuard(async () => {
      if (busyRef.current) return false;
      if (!dirtyRef.current) return true;
      const saved = storedRef.current && readStored(storageKey)?.requestId === requestIdRef.current;
      const confirmed = await confirmAction(manualHoursClosePrompt(saved));
      return confirmed && !busyRef.current && getController() === controller;
    });
    return () => controller.setCloseGuard(null);
  }, [controller, getController, storageKey]);

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const changePosition = useCallback(
    (value: string) => {
      // 原生 onInput → resetDetails()：换岗位即丢弃旧草稿，按新岗位预设重建。
      const position = positions.find((row) => row.id === value);
      update({ positionId: value, draft: presetDraft(position, Boolean(activity)) });
    },
    [activity, positions, update],
  );

  const save = useCallback(async () => {
    if (!controller || getController() !== controller || busyRef.current) return;
    const current = formRef.current;
    const restoring = Boolean(submittedRef.current);
    if (!submittedRef.current) {
      if (directoryRequired && (!current.accountId || !current.name.trim() || !current.studentId.trim())) {
        setFeedback('请从搜索结果中选择有姓名和学号的已注册成员');
        return;
      }
      for (const name of ['name', 'studentId', 'department']) {
        const handle = handles.current.get(name);
        if (handle?.control && !handle.control.reportValidity()) {
          handle.focus();
          return;
        }
      }
      if (!positions.some((row) => row.id === current.positionId)) {
        setFeedback(PICK_POSITION);
        return;
      }
      const reasonHandle = handles.current.get('reason');
      if (!current.draft) {
        setFeedback(NO_POSITION);
        return;
      }
      const invalid = hoursDraftError(current.draft);
      if (invalid) {
        setFeedback(invalid);
        return;
      }
      if (activity && !Number.isInteger(Number(current.draft.values.trainingHours))) {
        setFeedback('培训时长须按模板填写整数');
        return;
      }
      if (reasonHandle?.control && !reasonHandle.control.reportValidity()) {
        reasonHandle.focus();
        return;
      }
      if (!current.checked) {
        setFeedback(CHECK_EVIDENCE);
        return;
      }
      submittedRef.current = payloadOf(current);
      remember(current);
    }
    const submitted = submittedRef.current;
    if (!completeRequest(submitted) || submitted.eventId !== current.positionId || !positions.some((row) => row.id === submitted.eventId)) {
      setFeedback('补录草稿不完整或岗位已变化，请关闭窗口核对');
      return;
    }
    let request = submitted;
    setFeedback(null);
    busyRef.current = true;
    setBusy(true);
    onSaving?.(true);
    try {
      if (restoring && activity?.stage === 'final') {
        // 回源失败时保留原请求，不能把一次读取失败当作补录被拒而重发新编号。
        let latest: FinalHoursPayload['result'];
        try {
          latest = await activity.loadLatest();
        } catch {
          setFeedback('最新时长表读取失败，填写内容已保留，请稍后重试');
          return;
        }
        // 等待回源期间可能已返回目录，不能再向离开的活动发起写入。
        if (getController() !== controller) return;
        if (!latest?.canEdit || latest.status === 'exported') {
          setFeedback('当前时长表已不可补录，请关闭窗口核对最终名单');
          return;
        }
        if (!latest.positions?.some((row) => row.id === request.eventId)) {
          setFeedback('原服务岗位已变化，请关闭窗口核对');
          return;
        }
        if (!latest.token) {
          setFeedback('最新时长表版本未读取完整，请稍后重试');
          return;
        }
        request = { ...request, token: latest.token };
        submittedRef.current = request;
        remember(current);
      }
      await submit(request);
      // 离开详情后才收到成功响应时，只清理该请求的草稿，不刷新已离开的页面。
      if (getController() !== controller && readStored(storageKey)?.requestId !== request.requestId) return;
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // 服务端已落库，存储清理失败不影响结果。
      }
      if (getController() !== controller) return;
      dirtyRef.current = false;
      submittedRef.current = null;
      // 守卫在 busy 时拒绝关闭：必须先落 busy 再 close()。
      busyRef.current = false;
      setBusy(false);
      setUncertain(false);
      onSaving?.(false);
      close();
      try {
        await onSaved?.();
      } catch (refreshError) {
        notify({ tone: 'error', title: REFRESH_FAILED, message: (refreshError as Error)?.message });
      }
      notify({ tone: 'success', title: activity?.stage === 'final' ? '人员已补录到最终时长表' : SUCCESS_TITLE });
    } catch (caught) {
      if (getController() !== controller) return;
      const error = caught as ApiError;
      const closed = error?.code === 'manual_hours_closed';
      const reconcile = needsReconcile(caught);
      setUncertain(reconcile);
      if (!reconcile) {
        submittedRef.current = null;
        requestIdRef.current = crypto.randomUUID();
      }
      if (closed) {
        storedRef.current = false;
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // 存储可选。
        }
      } else {
        remember(formRef.current);
      }
      notify({ tone: 'error', title: '人员补录未完成', message: error?.message });
      setFeedback(
        reconcile ? RECONCILE_FEEDBACK : closed ? error?.message || '' : `${error?.message || ''}；填写内容仍可修改后重新提交。`,
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
      onSaving?.(false);
    }
  }, [activity, close, controller, directoryRequired, getController, notify, onSaved, onSaving, payloadOf, positions, remember, storageKey, submit]);

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button variant="ghost" disabled={busy} onClick={close}>
          关闭
        </Button>
        <span className="flex-1" />
        <Button variant="primary" loading={busy} disabled={busy} onClick={() => void save()}>
          {uncertain ? '核对并重试' : '添加人员'}
        </Button>
      </>,
    );
  }, [busy, close, controller, save, uncertain]);

  const locked = busy || uncertain;

  return (
    <div className="manual-hours-dialog stack-3 grid-cols-1">
      <Notice tone="neutral">
        {activity?.stage === 'final' ? '补录人员将写入最终时长表。请核对实际岗位和服务明细，培训时长按整数填写。' : INTRO}
      </Notice>
      {activity ? (
        <MemberSearch
          eventId={activity.eventId}
          disabled={locked}
          required={directoryRequired}
          onSearch={() => {
            if (form.accountId) update({ accountId: undefined, name: '', studentId: '', department: '' });
          }}
          onPick={(person) => update({
            accountId: person.accountId,
            name: person.name ?? '',
            studentId: person.studentId ?? '',
            department: person.department ?? '',
          })}
        />
      ) : null}
      <div className="activity-draft-grid">
        <Field
          ref={(handle) => {
            if (handle) handles.current.set('name', handle);
            else handles.current.delete('name');
          }}
          name="manual-hours-name"
          label="姓名"
          required
          readOnly={directoryRequired}
          maxLength={80}
          disabled={locked}
          value={form.name}
          onInput={(event) => update({ name: event.target.value, accountId: undefined })}
        />
        <Field
          ref={(handle) => {
            if (handle) handles.current.set('studentId', handle);
            else handles.current.delete('studentId');
          }}
          name="manual-hours-student-id"
          label="学号"
          required
          readOnly={directoryRequired}
          maxLength={32}
          disabled={locked}
          value={form.studentId}
          onInput={(event) => update({ studentId: event.target.value, accountId: undefined })}
        />
        <Field
          ref={(handle) => {
            if (handle) handles.current.set('department', handle);
            else handles.current.delete('department');
          }}
          name="manual-hours-department"
          label="院系"
          required
          maxLength={120}
          disabled={locked}
          value={form.department}
          onInput={(event) => update({ department: event.target.value })}
        />
      </div>
      {!activity ? (
        <Field
          name="manual-hours-email"
          label="邮箱（可选）"
          type="email"
          maxLength={160}
          disabled={locked}
          value={form.email}
          onInput={(event) => update({ email: event.target.value })}
        />
      ) : null}
      <Field
        name="manual-hours-position"
        label={multiplePositions ? '实际服务岗位' : '实际服务班次'}
        required
        disabled={locked}
        value={form.positionId}
        options={[
          ...(multiplePositions ? [{ value: '', label: '请选择实际岗位' }] : []),
          ...positions.map((row) => ({ value: row.id, label: row.name })),
        ]}
        onInput={(event) => changePosition(event.target.value)}
      />
      {form.draft ? (
        <HoursFields
          draft={form.draft}
          disabled={locked}
          integerTraining={Boolean(activity)}
          namePrefix="manual-hours"
          onChange={(draft) => update({ draft })}
        />
      ) : (
        <Notice tone="neutral">{NO_POSITION}</Notice>
      )}
      <Field
        ref={(handle) => {
          if (handle) handles.current.set('reason', handle);
          else handles.current.delete('reason');
        }}
        name="manual-hours-reason"
        label="补录依据"
        required
        multiline
        rows={4}
        maxLength={500}
        hint="说明实际服务情况及核对依据。"
        disabled={locked}
        value={form.reason}
        onInput={(event) => update({ reason: event.target.value })}
      />
      <Checkbox
        label={EVIDENCE_LABEL}
        aria-label={EVIDENCE_LABEL}
        checked={form.checked}
        disabled={locked}
        onCheckedChange={(next) => update({ checked: next === true })}
      />
      <div className="manual-hours-feedback empty:hidden" role="status" ref={feedbackRef}>
        {feedback ? <Notice tone="warning">{feedback}</Notice> : null}
      </div>
    </div>
  );
}

/** 与 `useContactDrawer` 同形：命令式打开，窄屏自动切 Sheet。 */
export function useManualHoursDialog(): { open: (options: ManualHoursDialogOptions) => void } {
  const { notify } = useFlash();
  const narrow = useMediaQuery('(max-width: 720px)');
  const holder = useRef<OverlayController | null>(null);

  // OverlayHost 在根布局中。详情卸载时直接移除它打开的表单，保留按活动保存的草稿。
  useEffect(() => () => {
    const controller = holder.current;
    holder.current = null;
    if (controller) detachOverlay(controller.id);
  }, []);

  const open = useCallback(
    (options: ManualHoursDialogOptions) => {
      if (holder.current) return;
      const openSurface = narrow ? openSheet : openDrawer;
      holder.current = openSurface({
        title: options.activity ? '手动添加人员' : '手动添加时长人员',
        width: 850,
        className: 'manual-hours-dialog-surface',
        body: <Body options={options} notify={notify} getController={() => holder.current} />,
        onClose: () => { holder.current = null; },
      });
    },
    [narrow, notify],
  );

  return { open };
}