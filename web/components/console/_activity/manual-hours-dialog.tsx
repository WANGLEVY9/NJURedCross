'use client';

/**
 * 手动添加时长人员 —— 原生 `pages/manual-hours-dialog.js`（152 行）。
 *
 * 只实现 `hours-workspace.js:304` 实际走到的分支：没有 `searchPeople`（人员目录
 * 属于另一条链）、没有 `token` / `loadLatest`（时长表版本令牌由终审链持有）、
 * `integerTraining` 为 false。身份走手填降级：姓名 / 学号 / 院系 + 可选邮箱。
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
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { openDrawer, openSheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError, getSessionState } from '@/lib/api';
import { HoursFields, draftValues, hoursDraftError, makeHoursDraft, type HoursDraft } from './hours-fields';
import { entryValues, HOUR_VALUE_KEYS, text, type HoursValues, type ServiceEvent } from './service-state';
import type { HoursParticipantInput, ManualHoursDraft } from './registry-api';

type Notify = (flash: ConsoleFlash) => void;

export interface ManualHoursPosition {
  id: string;
  name: string;
  event: ServiceEvent;
}

export interface ManualHoursDialogOptions {
  key: string;
  resume?: ManualHoursDraft | null;
  positions: ManualHoursPosition[];
  submit: (body: HoursParticipantInput) => Promise<unknown>;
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

function presetDraft(position: ManualHoursPosition | undefined): HoursDraft | null {
  if (!position) return null;
  const event = position.event;
  return makeHoursDraft(entryValues(null, { _id: '', 报名日期: event['报名日期'], 报名时段: event['报名时段'] }, event));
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
  holder,
}: {
  options: ManualHoursDialogOptions;
  notify: Notify;
  holder: { current: OverlayController | null };
}): ReactElement {
  const { key, positions, resume, submit, onSaving, onSaved } = options;
  const user = getSessionState().user;
  const storageKey = `manual-hours:${text(user?.username || user?.accountId)}:${key}`;
  const multiplePositions = positions.length > 1;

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
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);

  const formRef = useRef(form);
  const busyRef = useRef(false);
  const dirtyRef = useRef(false);
  const submittedRef = useRef<HoursParticipantInput | null>(null);
  const requestIdRef = useRef('');
  const seeded = useRef(false);
  const handles = useRef(new Map<string, FieldHandle>());

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  const payloadOf = useCallback(
    (next: ManualForm): HoursParticipantInput => ({
      requestId: requestIdRef.current,
      eventId: next.positionId,
      name: next.name.trim(),
      studentId: next.studentId.trim(),
      department: next.department.trim(),
      email: next.email.trim(),
      details: next.draft ? detailsOf(draftValues(next.draft)) : {},
      reason: next.reason.trim(),
      evidenceChecked: next.checked,
    }),
    [],
  );

  const remember = useCallback(
    (next: ManualForm) => {
      try {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({ ...payloadOf(next), ...(submittedRef.current ? { submitted: submittedRef.current } : {}) }),
        );
      } catch {
        // 浏览器存储不可用时仍保留已打开的表单。
      }
    },
    [payloadOf, storageKey],
  );

  const update = useCallback(
    (patch: Partial<ManualForm>) => {
      const next = { ...formRef.current, ...patch };
      formRef.current = next;
      setForm(next);
      dirtyRef.current = true;
      remember(next);
    },
    [remember],
  );

  // 原生 :17-20、:89：草稿只在岗位仍存在时恢复；否则用 resume 重建一份待核对的
  // submitted。requestId 与 submitted 都只在这里落一次。
  useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    const stored = readStored(storageKey);
    const usable = stored && positions.some((row) => row.id === stored.eventId) ? stored : null;
    const seed: ManualHoursDraft | null = usable ?? (resume ? { ...resume, submitted: { ...resume } } : null);
    requestIdRef.current = text(seed?.requestId) || crypto.randomUUID();
    submittedRef.current = (seed?.submitted as HoursParticipantInput | undefined) ?? null;
    const positionId = text(seed?.eventId) || (multiplePositions ? '' : positions[0]?.id || '');
    const position = positions.find((row) => row.id === positionId);
    const storedDetails = seed?.details;
    const next: ManualForm = {
      name: text(seed?.name),
      studentId: text(seed?.studentId),
      department: text(seed?.department),
      email: text(seed?.email),
      positionId,
      reason: text(seed?.reason),
      checked: seed?.evidenceChecked === true,
      draft: storedDetails
        ? makeHoursDraft({ ...entryValues(null, null, position?.event), ...storedDetails } as HoursValues)
        : presetDraft(position),
    };
    formRef.current = next;
    setForm(next);
    dirtyRef.current = Boolean(seed);
    setUncertain(Boolean(submittedRef.current));
  }, [multiplePositions, positions, resume, storageKey]);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ form: formRef.current, dirty: dirtyRef.current }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const changePosition = useCallback(
    (value: string) => {
      // 原生 onInput → resetDetails()：换岗位即丢弃旧草稿，按新岗位预设重建。
      const position = positions.find((row) => row.id === value);
      setDetailsError(null);
      update({ positionId: value, draft: presetDraft(position) });
    },
    [positions, update],
  );

  const save = useCallback(async () => {
    if (busyRef.current) return;
    const current = formRef.current;
    if (!submittedRef.current) {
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
        setDetailsError(invalid);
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
      setDetailsError(null);
      submittedRef.current = payloadOf(current);
      remember(current);
    }
    setFeedback(null);
    busyRef.current = true;
    setBusy(true);
    onSaving?.(true);
    try {
      await submit(submittedRef.current as HoursParticipantInput);
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // 服务端已落库，存储清理失败不影响结果。
      }
      dirtyRef.current = false;
      submittedRef.current = null;
      guard?.markSaved();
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
      notify({ tone: 'success', title: SUCCESS_TITLE });
    } catch (caught) {
      const error = caught as ApiError;
      const closed = error?.code === 'manual_hours_closed';
      const reconcile = needsReconcile(caught);
      setUncertain(reconcile);
      if (!reconcile) {
        submittedRef.current = null;
        requestIdRef.current = crypto.randomUUID();
      }
      if (closed) {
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
  }, [close, guard, notify, onSaved, onSaving, payloadOf, positions, remember, storageKey, submit]);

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
    <div className="manual-hours-dialog stack-3">
      <Notice tone="neutral">{INTRO}</Notice>
      <div className="manual-hours-feedback" role="status">
        {feedback ? <Notice tone="warning">{feedback}</Notice> : null}
      </div>
      <div className="activity-draft-grid">
        <Field
          ref={(handle) => {
            if (handle) handles.current.set('name', handle);
            else handles.current.delete('name');
          }}
          name="manual-hours-name"
          label="姓名"
          required
          maxLength={80}
          disabled={locked}
          value={form.name}
          onInput={(event) => update({ name: event.target.value })}
        />
        <Field
          ref={(handle) => {
            if (handle) handles.current.set('studentId', handle);
            else handles.current.delete('studentId');
          }}
          name="manual-hours-student-id"
          label="学号"
          required
          maxLength={32}
          disabled={locked}
          value={form.studentId}
          onInput={(event) => update({ studentId: event.target.value })}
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
      <Field
        name="manual-hours-email"
        label="邮箱（可选）"
        type="email"
        maxLength={160}
        disabled={locked}
        value={form.email}
        onInput={(event) => update({ email: event.target.value })}
      />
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
          error={detailsError}
          namePrefix="manual-hours"
          onChange={(next) => {
            setDetailsError(null);
            update({ draft: next });
          }}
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
    </div>
  );
}

/** 与 `useContactDrawer` 同形：命令式打开，窄屏自动切 Sheet。 */
export function useManualHoursDialog(): { open: (options: ManualHoursDialogOptions) => void } {
  const { notify } = useFlash();
  const narrow = useMediaQuery('(max-width: 720px)');

  const open = useCallback(
    (options: ManualHoursDialogOptions) => {
      const holder: { current: OverlayController | null } = { current: null };
      const openSurface = narrow ? openSheet : openDrawer;
      const controller = openSurface({
        title: '手动添加时长人员',
        width: 850,
        className: 'manual-hours-dialog-surface',
        body: <Body options={options} notify={notify} holder={holder} />,
      });
      holder.current = controller;
    },
    [narrow, notify],
  );

  return { open };
}