'use client';

/**
 * 请假审批共享控件 —— 原生 `console/pages/activity-leave-review.js`（54 行）。
 * 报名（分支 4）与进行中（分支 5）两个工作区共用，历史名单（分支 7）经 props 复用。
 *
 * 相对原生的两处必修：
 *  - §5.4：原生用 `openModal` 承载**可编辑表单**（处理说明 / 批量选择），属覆盖层选型
 *    违规。这里改声明式 Drawer（窄屏 Sheet）并装 `useDrawerDraft`：原生
 *    `setCloseGuard(()=>!saving)` 只挡「正在保存」，不挡未保存编辑。
 *  - 成功后先 `markSaved()` 再落 busy 再 close()：守卫在 busy 时拒绝关闭
 *    （`ui/overlay/draft.ts:70`），顺序错了覆盖层会卡死。
 *
 * uncertain 语义逐字保留：批量请假**任何**失败都进入「待核对」并阻断后续写，
 * 只有关闭窗口 + 刷新名单才能恢复（原生 :42-43）。`useUncertainAction` 的 4xx 分支
 * 会清掉 payload 并允许立即重试，所以这里额外用 `failed` 把 4xx 也并入阻断集。
 */
import { useRef, useState, type ReactElement } from 'react';
import { CheckCheck } from 'lucide-react';
import { canReviewActivityLeave, type OwnedEvent, type ResponsibilityUser } from '@njuredcross/shared/activity-responsibility';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { getSessionState, type ApiError } from '@/lib/api';
import { batchRegistrations, REGISTRATION_BATCH_LIMIT, textOf, type RegistrationRow } from './roster-api';
import { useUncertainAction } from './uncertain-action';

const LEAVE_LABEL: Record<string, string> = { 待审批: '请假待审批', 已批准: '请假已批准', 已驳回: '请假已驳回' };
const LEAVE_ELIGIBLE = ['待筛选', '已确认'];
const FAILURE_HINT = '请稍后重试，或联系平台管理员。';
const UNCERTAIN_HINT = '处理结果待核对，请关闭窗口并刷新名单后重新操作。';

/** 原生 :50，逐字。 */
export function leaveStatus(row: RegistrationRow): string {
  const status = row['请假状态'];
  return status ? (LEAVE_LABEL[status] ?? status) : '未请假';
}

/** 原生 :52-54 —— 服务端下发的报名权限同样 governs 请假审核控件。 */
export function canReviewLeave(event: OwnedEvent | null | undefined, user: ResponsibilityUser = getSessionState().user ?? {}): boolean {
  return canReviewActivityLeave(event, user);
}

export function pendingLeave(row: RegistrationRow): boolean {
  return row['请假状态'] === '待审批' && LEAVE_ELIGIBLE.includes(row['报名状态'] ?? '');
}

function failureFlash(error: unknown, title: string) {
  return {
    tone: 'error' as const,
    title: (error as ApiError)?.isOffline ? '网络连接中断' : title,
    message: (error as Error)?.message || FAILURE_HINT,
  };
}

/* ------------------------------------------------------------------ *
 *  单条请假审批
 * ------------------------------------------------------------------ */

export interface LeaveReviewActionsProps {
  row: RegistrationRow;
  enabled: boolean;
  decide?: (id: string, approved: boolean, reason: string) => Promise<unknown>;
  refresh: () => void | Promise<void>;
}

export function LeaveReviewActions({ row, enabled, decide, refresh }: LeaveReviewActionsProps): ReactElement | null {
  const { notify } = useFlash();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  const [approved, setApproved] = useState<boolean | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [controller, setController] = useState<OverlayController | null>(null);
  const busyRef = useRef(false);
  const reasonRef = useRef<FieldHandle | null>(null);
  const guard = useDrawerDraft(controller, { readExtraState: () => reason, isBusy: () => busyRef.current });

  const open = (next: boolean) => {
    setReason('');
    setFailure(null);
    setApproved(next);
  };

  const confirm = async () => {
    if (busyRef.current || approved === null || !decide) return;
    const control = reasonRef.current?.control;
    if (control && !control.reportValidity()) {
      reasonRef.current?.focus();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await decide(row._id, approved, reason.trim());
      guard?.markSaved();
      busyRef.current = false;
      setBusy(false);
      setApproved(null);
      await refresh();
      notify({ tone: 'success', title: '请假处理结果已保存' });
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      setFailure((error as Error)?.message || FAILURE_HINT);
      notify(failureFlash(error, '处理结果请刷新核对'));
    }
  };

  if (row['请假状态'] !== '待审批' || !enabled || !decide) return null;

  return (
    <>
      <div className="row-2 row-wrap">
        <Button size="sm" onClick={() => open(true)}>
          审核通过
        </Button>
        <Button size="sm" onClick={() => open(false)}>
          不通过
        </Button>
      </div>
      <Surface
        open={approved !== null}
        title={approved ? '批准请假' : '驳回请假'}
        width={560}
        onOpenChange={(next) => {
          if (!next) setApproved(null);
        }}
        onController={setController}
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => void controller?.close()}>
              取消
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={busy} onClick={confirm}>
              {approved ? '确认批准请假' : '确认驳回请假'}
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <p className="t-secondary text-ink-secondary">{`${row['姓名'] ?? ''}：${row['请假原因'] || '未填写原因'}`}</p>
          {failure ? <Notice tone="error">{failure}</Notice> : null}
          <Field
            ref={reasonRef}
            label="处理说明（选填）"
            name="leaveReason"
            multiline
            rows={3}
            maxLength={500}
            disabled={busy}
            value={reason}
            onInput={(change) => setReason(change.target.value)}
          />
        </div>
      </Surface>
    </>
  );
}

/* ------------------------------------------------------------------ *
 *  批量请假审批 —— 独立选择，与录取选择互不影响（原生 :17）
 * ------------------------------------------------------------------ */

export interface BatchLeaveButtonProps {
  getRows: () => RegistrationRow[];
  refresh: () => void | Promise<void>;
  onBusy?: (busy: boolean) => void;
}

interface LeaveBatchPayload {
  groups: string[][];
  approved: boolean;
  reason: string;
}

/** 原生 :36 —— 按活动分组，保留「同一活动项目」的既有批量契约。 */
function leaveGroups(rows: readonly RegistrationRow[], selected: ReadonlySet<string>): string[][] {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    if (!selected.has(row._id)) continue;
    const key = textOf(row['活动ID']);
    const bucket = groups.get(key);
    if (bucket) bucket.push(row._id);
    else groups.set(key, [row._id]);
  }
  return [...groups.values()];
}

export function BatchLeaveButton({ getRows, refresh, onBusy = () => {} }: BatchLeaveButtonProps): ReactElement {
  const { notify } = useFlash();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  const action = useUncertainAction<LeaveBatchPayload>({
    confirmLabel: '审核通过',
    uncertainTitle: '请假审批结果待核对',
    uncertainMessage: UNCERTAIN_HINT,
  });
  const [rows, setRows] = useState<RegistrationRow[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [range, setRange] = useState({ start: '1', end: '1' });
  const [reason, setReason] = useState('');
  const [failed, setFailed] = useState(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const busyRef = useRef(false);
  const reasonRef = useRef<FieldHandle | null>(null);
  const startRef = useRef<FieldHandle | null>(null);
  const endRef = useRef<FieldHandle | null>(null);
  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ selected: [...selected], reason, range }),
    isBusy: () => busyRef.current,
  });

  const busy = action.busy;
  const blocked = action.uncertain || failed;

  const openDialog = () => {
    const eligible = getRows().filter(pendingLeave);
    if (!eligible.length) {
      notify({ tone: 'info', title: '暂无可审批的请假' });
      return;
    }
    action.reset();
    setFailed(false);
    setRows(eligible);
    setSelected(new Set());
    setRange({ start: '1', end: String(eligible.length) });
    setReason('');
    setOpen(true);
  };

  const close = () => {
    if (busyRef.current) return;
    setOpen(false);
    if (blocked) void refresh();
  };

  const selectRange = () => {
    const start = startRef.current?.control;
    const end = endRef.current?.control;
    if ((start && !start.reportValidity()) || (end && !end.reportValidity())) return;
    const from = Number(range.start);
    const to = Number(range.end);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) return;
    const picked = rows.slice(from - 1, to).map((row) => row._id);
    setSelected((previous) => new Set([...previous, ...picked]));
  };

  const submit = async (approved: boolean) => {
    if (busyRef.current || blocked || !selected.size) return;
    const control = reasonRef.current?.control;
    if (control && !control.reportValidity()) {
      reasonRef.current?.focus();
      return;
    }
    busyRef.current = true;
    onBusy(true);
    const saved = await action.run(
      () => ({ groups: leaveGroups(rows, selected), approved, reason: reason.trim() }),
      async (payload) => {
        for (const ids of payload.groups) {
          for (let index = 0; index < ids.length; index += REGISTRATION_BATCH_LIMIT) {
            const response = await batchRegistrations({
              ids: ids.slice(index, index + REGISTRATION_BATCH_LIMIT),
              action: payload.approved ? 'leave-approve' : 'leave-reject',
              reason: payload.reason,
            });
            // 服务端逐条校验并返回部分结果：任一条失败即整批待核对。
            if (response.results?.some((entry) => !entry.ok)) throw new Error('部分请假未处理，请关闭窗口并刷新核对');
          }
        }
      },
    );
    busyRef.current = false;
    onBusy(false);
    if (!saved) {
      setFailed(true);
      return;
    }
    guard?.markSaved();
    setOpen(false);
    await refresh();
    notify({ tone: 'success', title: '请假审批已保存' });
  };

  return (
    <>
      <Button size="sm" icon={CheckCheck} onClick={openDialog}>
        批量请假审批
      </Button>
      <Surface
        open={open}
        title="批量请假审批"
        width={720}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        onController={setController}
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => void controller?.close()}>
              关闭
            </Button>
            <span className="flex-1" />
            <Button disabled={busy || blocked || !selected.size} onClick={() => void submit(false)}>
              不通过
            </Button>
            <Button variant="primary" loading={busy} disabled={blocked || !selected.size} onClick={() => void submit(true)}>
              审核通过
            </Button>
          </>
        }
      >
        <div className="stack-3">
          <div className="row-2 row-wrap">
            <Button size="sm" disabled={busy || blocked} onClick={() => setSelected(new Set(rows.map((row) => row._id)))}>
              全选
            </Button>
            <Button size="sm" disabled={busy || blocked} onClick={() => setSelected(new Set())}>
              清空选择
            </Button>
          </div>
          <div className="row-2 row-wrap row-end">
            <Field
              ref={startRef}
              label="起始序号"
              name="leaveStart"
              type="number"
              min={1}
              max={rows.length}
              disabled={busy || blocked}
              value={range.start}
              onInput={(change) => setRange((previous) => ({ ...previous, start: change.target.value }))}
            />
            <Field
              ref={endRef}
              label="结束序号"
              name="leaveEnd"
              type="number"
              min={1}
              max={rows.length}
              disabled={busy || blocked}
              value={range.end}
              onInput={(change) => setRange((previous) => ({ ...previous, end: change.target.value }))}
            />
            <Button size="sm" disabled={busy || blocked} onClick={selectRange}>
              选择区间
            </Button>
          </div>
          <p className="t-secondary" role="status">{`已选择 ${selected.size} 条`}</p>
          {blocked ? <Notice tone="warning">{UNCERTAIN_HINT}</Notice> : null}
          <div className="stack-2">
            {rows.map((row, index) => (
              <Checkbox
                key={row._id}
                label={`${index + 1}. ${row['姓名'] ?? ''} · ${row['学号'] ?? ''} · ${row['请假原因'] || '未填写原因'}`}
                checked={selected.has(row._id)}
                disabled={busy || blocked}
                onCheckedChange={(checked) =>
                  setSelected((previous) => {
                    const next = new Set(previous);
                    if (checked) next.add(row._id);
                    else next.delete(row._id);
                    return next;
                  })
                }
              />
            ))}
          </div>
          <Field
            ref={reasonRef}
            label="处理说明（选填）"
            name="leaveBatchReason"
            multiline
            rows={3}
            maxLength={500}
            disabled={busy || blocked}
            value={reason}
            onInput={(change) => setReason(change.target.value)}
          />
        </div>
      </Surface>
    </>
  );
}