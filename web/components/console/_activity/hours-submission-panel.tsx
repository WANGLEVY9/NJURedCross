'use client';

/**
 * 整份时长表提交面板 —— 原生 `console/pages/hours-submission-panel.js`（44 行）。
 * D1-aux 独占；契约冻结在 `workspace-legacy-model.ts:143`（HoursSubmissionPanelProps）。
 *
 * 逐字保留的原生语义：
 *  - `:11` `!supportsHoursSubmission(event)` ⇒ 返回 null，**守卫由本组件自己拥有**，宿主不预筛。
 *  - `:12` state 缺省 `{revision:0,phase:'draft',absences:{}}`；`ended = 状态==='已结束'`。
 *  - `:18-25` save 的判定顺序：busy → `hasUnsaved()`（宿主 service workspace 的守卫，
 *    命中时 warning「请先保存页面中正在编辑的时长」并**返回 false**）→ 锁控件 → POST → `onSaved()`。
 *    整份时长表状态与逐条台账审批互相独立。
 *  - `:22` 三个 action 共用 `{revision: state.revision, ...body}`；端点一律走冻结的 `legacy-api.ts`。
 *  - `:26-34` 说明抽屉 width 560、required、maxlength 500，`beforeClose` 的放弃确认文案是
 *    「放弃未保存的说明？」/「放弃修改」——原生**已经**挡未保存编辑（不是 §5.4 的只挡 busy 违规），
 *    所以这里保留原生守卫与文案，不换成 useDrawerDraft 的通用「放弃未保存的修改？」。
 *  - `:35-41` 缺席候选过滤式、提交按钮禁用条件、确认文案逐字。
 *  - `:42` 退回按钮只在 `locked && !ended && canReview` 时出现。
 *
 * 原生 `setFormControlsLocked(node,true)`（ui/form-lock.js）是 DOM 手术：这里用 busy state
 * 禁用同一批控件表达，失败后恢复各自的权限/阶段禁用条件。
 *
 * 本组件挂在页面树里（legacy-detail 的 service workspace 之上），可以直接 useFlash；
 * 说明抽屉的 body 由 OverlayHost 投影（ConsoleShell 之外），所以 body **不调用 useFlash**，
 * 失败反馈一律经页面树捕获的 `save` 闭包发出。
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { hoursLocked, hoursReadiness, supportsHoursSubmission } from '@njuredcross/shared/hours-submission';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { confirmAction, openDrawer, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { markHoursAbsence, returnHoursSheet, submitHoursSheet, type HoursSheetState } from './legacy-api';
import type { HoursSubmissionPanelProps } from './workspace-legacy-model';

type Notify = (flash: ConsoleFlash) => void;

/** openDrawer 同步返回 controller，但 body 元素先构造，所以用持有器回填。 */
interface Holder {
  current: OverlayController | null;
}

/** 原生 `save(action, body)` 的三种调用（:37 取消缺席 / :37 标记缺席 / :39 提交 / :42 退回）。 */
type SheetWrite =
  | { action: 'hours-absence'; registrationId: string; reason: string | null }
  | { action: 'submit-hours' }
  | { action: 'return-hours'; reason: string };

/** 原生 `reasonDrawer({title, action, extra})`；extra 只可能是 `{registrationId}`。 */
interface ReasonRequest {
  title: string;
  action: 'hours-absence' | 'return-hours';
  registrationId?: string;
}

const FAILURE_HINT = '请稍后重试，或联系平台管理员。';

/** core/toast.js:141-147 的 reportError：AbortError 静默，离线换标题。 */
function reportFailure(notify: Notify, error: unknown, fallbackTitle: string): void {
  const failure = error as ApiError;
  if (failure?.name === 'AbortError') return;
  notify({
    tone: 'error',
    title: failure?.isOffline ? '网络连接中断' : fallbackTitle,
    message: (error as Error)?.message || FAILURE_HINT,
  });
}

interface ReasonBodyProps {
  request: ReasonRequest;
  save: (write: SheetWrite) => Promise<boolean>;
  holder: Holder;
}

/**
 * 原生 :26-34 的说明抽屉。textarea 保持**非受控**（原生 field 也是），
 * 守卫与提交都读 DOM 值，避免闭包读到上一次 commit 的内容。
 */
function ReasonDrawerBody({ request, save, holder }: ReasonBodyProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const doneRef = useRef(false);
  const handle = useRef<FieldHandle | null>(null);

  // 抽屉 body 由 OverlayHost 投影，controller 只能在 effect 里取（渲染期不得读 ref）。
  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  // 原生 beforeClose：!saving && (done || !value || confirmAction('放弃未保存的说明？'))。
  // 在 effect 中安装（NOTES §11.13：StrictMode 下不得放 useMemo / 渲染期）。
  useEffect(() => {
    if (!controller) return;
    controller.setCloseGuard(async () => {
      if (savingRef.current) return false;
      if (doneRef.current || !handle.current?.value) return true;
      return confirmAction({ title: '放弃未保存的说明？', confirmLabel: '放弃修改' });
    });
    return () => controller.setCloseGuard(null);
  }, [controller]);

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const confirm = useCallback(async () => {
    const control = handle.current?.control;
    if (savingRef.current || (control && !control.reportValidity())) return;
    const reason = handle.current?.value ?? '';
    savingRef.current = true;
    setSaving(true);
    try {
      const write: SheetWrite =
        request.action === 'return-hours'
          ? { action: 'return-hours', reason }
          : { action: 'hours-absence', registrationId: request.registrationId ?? '', reason };
      if (await save(write)) {
        doneRef.current = true;
        // 守卫在 saving 为真时直接拒绝关闭，所以必须先落 saving 再 close()。
        savingRef.current = false;
        setSaving(false);
        await controller?.close();
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [controller, request, save]);

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button variant="ghost" disabled={saving} onClick={close}>
          取消
        </Button>
        <span className="flex-1" />
        <Button variant="primary" loading={saving} disabled={saving} onClick={() => void confirm()}>
          确认
        </Button>
      </>,
    );
  }, [close, confirm, controller, saving]);

  return (
    <Field
      ref={(node) => {
        handle.current = node;
      }}
      name="hours-sheet-reason"
      label={request.title === '退回时长表' ? '退回原因' : '缺席说明'}
      multiline
      required
      maxLength={500}
      defaultValue=""
      disabled={saving}
    />
  );
}

export function HoursSubmissionPanel({
  event,
  registrations,
  ledger,
  canReview,
  onSaved,
  hasUnsaved,
}: HoursSubmissionPanelProps): ReactElement | null {
  const { notify } = useFlash();
  const eventId = event._id;
  // service-state.ts 的 HoursSubmissionState 只声明 phase/absences；revision 与 returnReason
  // 用冻结端点层的 HoursSheetState 读（legacy-api.ts:94），不改别人的类型。
  const state: HoursSheetState =
    (event.hoursSubmission as HoursSheetState | undefined) ?? { revision: 0, phase: 'draft', absences: {} };
  const revision = state.revision;
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);

  const save = useCallback(
    async (write: SheetWrite): Promise<boolean> => {
      if (busyRef.current) return false;
      if (hasUnsaved?.()) {
        notify({ tone: 'warning', title: '请先保存页面中正在编辑的时长' });
        return false;
      }
      busyRef.current = true;
      setBusy(true);
      try {
        if (write.action === 'hours-absence') {
          await markHoursAbsence(eventId, { revision, registrationId: write.registrationId, reason: write.reason });
        } else if (write.action === 'submit-hours') {
          await submitHoursSheet(eventId, { revision });
        } else {
          await returnHoursSheet(eventId, { revision, reason: write.reason });
        }
        await onSaved();
        return true;
      } catch (error) {
        reportFailure(notify, error, '操作未完成，请刷新核对时长表状态');
        return false;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [eventId, hasUnsaved, notify, onSaved, revision],
  );

  // holder 的回填必须留在 useCallback 里：普通函数体被编译器并入渲染作用域后，
  // 「JSX 用过的值再被改写」会触发 react-hooks/immutability（先例 admin-information-drawer.tsx:287）。
  const openReason = useCallback(
    (request: ReasonRequest) => {
      const holder: Holder = { current: null };
      const drawer = openDrawer({
        title: request.title,
        width: 560,
        body: <ReasonDrawerBody request={request} save={save} holder={holder} />,
      });
      holder.current = drawer;
    },
    [save],
  );

  // 原生 :11 的守卫在组件内部；hooks 必须无条件先跑，所以放在这里。
  if (!supportsHoursSubmission(event)) return null;

  const locked = hoursLocked(event);
  const ended = event['状态'] === '已结束';
  // 传副本：hoursReadiness 只读 submission.absences（shared/hours-submission.js:8），
  // 但把 state 本身交给外部函数会让编译器判定 revision「可能后续被改写」，
  // 从而拒绝 save 的手写 memo（react-hooks/preserve-manual-memoization）。
  const ready = hoursReadiness([...registrations], [...ledger], { ...state });
  const absences = state.absences ?? {};
  // 原生 :36，逐字：未签到、请假不在待审批、且台账里还没有这个报名行的记录。
  const choices = ready.required.filter(
    (row) =>
      row['报名状态'] !== '已签到' &&
      row['请假状态'] !== '待审批' &&
      !ledger.some((entry) => entry['报名行ID'] === row._id),
  );
  const submitDisabled = ready.pending.length > 0 || !['进行中', '停点'].includes(event['状态'] ?? '');

  return (
    <section className="hours-submission-panel panel stack-3" aria-label="整份时长表">
      <h3 className="t-h3 text-ink">时长表提交</h3>
      <p className="t-secondary">
        {ended
          ? '活动已结束，时长表只读。'
          : locked
            ? '已提交审核，负责人暂时不能修改。'
            : `还有 ${ready.pending.length} 人未处理 · 已处理 ${ready.complete} 人（含缺席 ${ready.absent.length} 人）`}
      </p>
      {state.phase === 'returned' ? <Notice tone="warning">{`审核人已退回：${state.returnReason}`}</Notice> : null}
      {!ended && !locked ? (
        <>
          {choices.length ? (
            <details>
              <summary>登记或取消缺席</summary>
              <div className="stack-2">
                {choices.map((row) => {
                  const absence = absences[row._id];
                  return (
                    <div className="row-between row-wrap" key={row._id}>
                      <span>{`${row['姓名']} · ${row['学号']}${absence ? ` · 缺席：${absence.reason}` : ''}`}</span>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          if (absence) void save({ action: 'hours-absence', registrationId: row._id, reason: null });
                          else openReason({ title: `标记 ${row['姓名']} 缺席`, action: 'hours-absence', registrationId: row._id });
                        }}
                      >
                        {absence ? '取消缺席' : '标记缺席'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </details>
          ) : null}
          <Button
            variant="primary"
            disabled={busy || submitDisabled}
            onClick={async () => {
              const ok = await confirmAction({
                title: '提交整份时长表？',
                description: `本次处理 ${ready.required.length} 人，其中缺席 ${ready.absent.length} 人。提交后由指定审核人审核，退回后才能修改。`,
                confirmLabel: '提交时长表',
              });
              if (ok) await save({ action: 'submit-hours' });
            }}
          >
            提交整份时长表
          </Button>
        </>
      ) : null}
      {locked && !ended && canReview ? (
        <Button disabled={busy} onClick={() => openReason({ title: '退回时长表', action: 'return-hours' })}>
          退回时长表
        </Button>
      ) : null}
    </section>
  );
}