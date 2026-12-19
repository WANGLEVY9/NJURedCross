'use client';

/**
 * 停点范围抽屉：停点按班次（日期×点位×时段）生效，只通知所选班次的已报名者。
 * 列表来自本周排班的全部班次；已结束/已归档班次不可选。恢复模式只列平台停点的班次。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { cn } from '@/lib/cn';

export interface StopPointTarget {
  id: string;
  date: string;
  location: string;
  slot: string;
  window: string;
  status: string;
  /** 平台停点决策（区别于底表整班停点），恢复模式只认它。 */
  platformStopped: boolean;
  /** 底表岗位行停点（含周次模板继承），恢复时写回可报名。 */
  sourceStopped: boolean;
  registrants: number;
  notifyCount: number;
}

export interface StopPointRequest {
  mode: 'stop' | 'resume';
  targets: readonly StopPointTarget[];
  preselected: readonly string[];
  submit: (reason: string, ids: string[]) => Promise<{ notified?: { sent: number; failed: number; total: number } | null; count?: number; restoredSourceRows?: number }>;
  onDone: () => Promise<void> | void;
}

interface Holder {
  current: OverlayController | null;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function weekdayOf(date: string): string {
  const parsed = new Date(`${date}T00:00:00+08:00`);
  return Number.isNaN(parsed.getTime()) ? '' : WEEKDAYS[parsed.getDay()];
}

function eligible(target: StopPointTarget, mode: 'stop' | 'resume'): boolean {
  if (mode === 'resume') return target.platformStopped || target.sourceStopped;
  return !['已结束', '已归档', '已删除'].includes(target.status);
}

interface BodyProps {
  holder: Holder;
  request: StopPointRequest;
  notify: (flash: ConsoleFlash) => void;
}

function StopPointBody({ holder, request, notify }: BodyProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(request.preselected));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const guardRef = useRef<ReturnType<typeof useDrawerDraft> | null>(null);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  const guard = useDrawerDraft(controller, { isBusy: () => savingRef.current });
  useEffect(() => {
    guardRef.current = guard;
  }, [guard]);

  const rows = useMemo(
    () =>
      [...request.targets].sort(
        (a, b) => a.date.localeCompare(b.date) || a.location.localeCompare(b.location) || a.slot.localeCompare(b.slot),
      ),
    [request.targets],
  );
  const selectable = useMemo(() => rows.filter((row) => eligible(row, request.mode)), [rows, request.mode]);
  const chosen = selectable.filter((row) => selected.has(row.id));
  const notifyTotal = chosen.reduce((sum, row) => sum + row.notifyCount, 0);

  const toggle = useCallback((id: string, checked: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const submit = useCallback(async () => {
    if (savingRef.current || !chosen.length) return;
    if (request.mode === 'stop' && !reason.trim()) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await request.submit(reason.trim(), chosen.map((row) => row.id));
      guardRef.current?.markSaved();
      const notified = result?.notified;
      const restored = result?.restoredSourceRows;
      notify({
        tone: 'success',
        title: request.mode === 'stop' ? `已停点 ${result?.count ?? chosen.length} 个班次` : `已恢复 ${result?.count ?? chosen.length} 个班次`,
        message:
          request.mode === 'stop' && notified
            ? `已通知 ${notified.sent}/${notified.total} 位已报名者${notified.failed ? `，${notified.failed} 位发送失败` : ''}`
            : request.mode === 'resume' && restored
              ? `底表停点岗位已恢复可报名 ${restored} 个`
              : undefined,
      });
      try {
        await request.onDone();
      } catch {
        /* 刷新失败不撤销已完成的停点 */
      }
      await controller?.close();
    } catch (error) {
      notify({
        tone: 'error',
        title: request.mode === 'stop' ? '停点未完成' : '恢复未完成',
        message: (error as Error)?.message || '请稍后重试，或联系平台管理员。',
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [chosen, controller, notify, reason, request]);

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button onClick={close}>取消</Button>
        <Button
          variant="primary"
          disabled={saving || !chosen.length || (request.mode === 'stop' && !reason.trim())}
          loading={saving}
          onClick={() => void submit()}
        >
          {request.mode === 'stop' ? `确认停点并通知${notifyTotal ? ` ${notifyTotal} 人` : ''}` : `恢复所选 ${chosen.length} 个班次`}
        </Button>
      </>,
    );
  }, [chosen.length, close, controller, notifyTotal, reason, request.mode, saving, submit]);

  return (
    <div className="stack-4">
      <Notice tone={request.mode === 'stop' ? 'warning' : 'info'}>
        {request.mode === 'stop'
          ? '停点只作用于勾选的班次（日期×点位×时段）：这些班次停止报名与签到，并自动邮件通知其已报名者；其余班次照常。'
          : '恢复后所选班次重新开放报名与签到，停点说明清除，底表停点岗位恢复为可报名；已发出的停点通知不会撤回。'}
      </Notice>
      <div className="row-2 row-wrap">
        <Button size="sm" disabled={!selectable.length} onClick={() => setSelected(new Set(selectable.map((row) => row.id)))}>
          全选{request.mode === 'stop' ? '可停班次' : '已停班次'}
        </Button>
        <Button size="sm" variant="ghost" disabled={!selected.size} onClick={() => setSelected(new Set())}>
          清空选择
        </Button>
        <span className="t-secondary ml-auto tabular-nums" role="status">
          {`已选 ${chosen.length} / ${selectable.length} 个班次`}
        </span>
      </div>
      <div className="stack-2" role="group" aria-label="停点班次范围">
        {rows.map((row) => {
          const usable = eligible(row, request.mode);
          return (
            <div
              key={row.id}
              className={cn('source-registration-card', !usable && 'opacity-60')}
            >
              <Checkbox
                className="source-registration-card__content"
                checked={selected.has(row.id)}
                disabled={!usable || saving}
                onCheckedChange={(checked) => toggle(row.id, checked === true)}
                label={
                  <span className="t-strong">
                    {`${row.date.slice(5).replace('-', '/')} ${weekdayOf(row.date)} · ${row.location} · ${row.slot}${row.window ? ` ${row.window}` : ''}`}
                  </span>
                }
                description={`${row.status}${row.platformStopped ? '（平台停点）' : row.sourceStopped ? '（底表停点）' : ''} · 已报名 ${row.registrants} 人${request.mode === 'stop' && usable ? ` · 将通知 ${row.notifyCount} 人` : ''}`}
              />
            </div>
          );
        })}
        {!rows.length ? <Notice>本周还没有排班班次。</Notice> : null}
      </div>
      {request.mode === 'stop' ? (
        <Field
          label="停点原因（随通知邮件发送）"
          name="stop-reason"
          multiline
          rows={3}
          value={reason}
          onInput={(event) => setReason(event.target.value)}
          placeholder="例如：献血车临时调度，本时段点位取消"
        />
      ) : null}
    </div>
  );
}

export function useStopPointDrawer(): { open: (request: StopPointRequest) => void } {
  const { notify } = useFlash();
  const open = useCallback(
    (request: StopPointRequest) => {
      const holder: Holder = { current: null };
      const drawer = openDrawer({
        title: request.mode === 'stop' ? '停点并通知已报名者' : '恢复停点班次',
        width: 720,
        body: <StopPointBody holder={holder} request={request} notify={notify} />,
      });
      holder.current = drawer;
    },
    [notify],
  );
  return { open };
}