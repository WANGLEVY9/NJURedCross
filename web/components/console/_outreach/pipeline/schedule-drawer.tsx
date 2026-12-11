'use client';

/**
 * 创建排期抽屉 —— outreach.js:859-946。
 *
 * D3：`publishForm` 是中文必填枚举，`plannedAt` 必须是 ISO instant，不能把
 * datetime-local 的本地串直接发出去。
 * D7：入口按钮的 disabled 判据改成 `chain.schedulable`，但链可能在抽屉打开后
 * 变化，所以 400/409 仍要落在日期字段的 inline 报错上。
 * D11 / NOTES §11.13：成功后只 `markSaved()`，绝不 `release()`。
 * NOTES §11.30：成功分支必须先 `markSaved()` + 清 busy，再关抽屉，否则
 * `draft.ts:70` 的 `isBusy()` 会把关闭请求直接拒掉。
 *
 * 与原生的一处必要差异：原生 checkbox 是 <input>，会被 fieldSnapshot 采到；
 * web 的 `Checkbox` 是 Radix button，快照采不到，所以「人工确认」勾选状态必须
 * 进 readExtraState，否则勾了也不脏、关掉不提示。
 */
import { useCallback, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Segmented } from '@/components/ui/segmented';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { outreachApi } from '../api';
import { notifyOutreach, reportWriteFailure } from '../bits';
import { CHANNELS, PUBLISH_FORMS, type OutreachCampaign, type PublishForm } from '../model';

function formHint(value: string): string {
  return value === '小绿书'
    ? '小绿书走「对接人初审 → 审核人终审」两级审核，篇幅短、以图文卡片为主。'
    : '大推文走常规两级审核，正文与排版完整。发布形式会写入任务，便于统计。';
}

export function ScheduleDrawer({
  item,
  onClosed,
  onDone,
}: {
  item: OutreachCampaign;
  /** overlay 真正关闭后回调，父级此时才卸载本组件（否则会留下无人认领的浮层）。 */
  onClosed: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [publishForm, setPublishForm] = useState<PublishForm>((item.publishForm as PublishForm) || '大推文');
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const doneRef = useRef(false);
  const manualRef = useRef<HTMLDivElement | null>(null);

  const channelRef = useRef<FieldHandle | null>(null);
  const plannedRef = useRef<FieldHandle | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ publishForm, manual }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => setOpen(false), []);

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    plannedRef.current?.setError(null);
    const planned = plannedRef.current?.control?.value ?? '';
    if (!planned) {
      plannedRef.current?.setError('请选择计划发布时间');
      shake(plannedRef.current?.control ?? null);
      return;
    }
    if (!manual) {
      shake(manualRef.current);
      notifyOutreach({ tone: 'warning', title: '需要确认发布方式', message: '请确认外部渠道仍由人工发布。' });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await outreachApi.schedule(item.id, {
        channel: channelRef.current?.control?.value ?? 'site',
        publishForm,
        plannedAt: new Date(planned).toISOString(),
        note: (noteRef.current?.control?.value ?? '').trim(),
      });
      guard?.markSaved();
      busyRef.current = false;
      setBusy(false);
      notifyOutreach({ tone: 'success', title: '排期任务已创建', message: payload.message });
      doneRef.current = true;
      close();
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      if (error instanceof ApiError && (error.status === 400 || error.isConflict)) {
        plannedRef.current?.setError(error.message);
        shake(plannedRef.current?.control ?? null);
        return;
      }
      reportWriteFailure(notifyOutreach, error, '排期未创建');
    }
  }, [close, guard, item.id, manual, publishForm]);

  return (
    <Drawer
      open={open}
      eyebrow="发布排期"
      title={item.title}
      description={`${item.type} · ${item.source}`}
      width={480}
      onController={setController}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          onClosed();
          if (doneRef.current) void onDone();
        }
      }}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close}>
            取消
          </Button>
          <Button variant="primary" icon={Clock} loading={busy} onClick={() => void submit()}>
            创建排期任务
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="flex flex-col gap-1.5" data-slot="field">
          <p className="t-label text-ink-secondary">发布形式（必选）</p>
          <Segmented
            items={[...PUBLISH_FORMS]}
            value={publishForm}
            role="radiogroup"
            ariaLabel="发布形式"
            onChange={(value) => setPublishForm(value as PublishForm)}
          />
          <p className="t-caption">{formHint(publishForm)}</p>
        </div>
        <div className="outreach-formgrid">
          <Field ref={channelRef} label="发布渠道" name="channel" options={[...CHANNELS]} defaultValue="site" />
          <Field ref={plannedRef} label="计划发布时间" name="plannedAt" type="datetime-local" required />
        </div>
        <Field ref={noteRef} label="发布备注" name="note" multiline rows={2} placeholder="需要配图、需要负责人确认文案等" />
        <div ref={manualRef}>
          <Checkbox
            name="manual"
            label="我理解平台不会自动向外部渠道发送"
            description="排期只会创建一条「待人工发布」任务。实际发布仍由运营同学在对应渠道完成，并回到平台登记结果。"
            checked={manual}
            onCheckedChange={(value) => setManual(value === true)}
          />
        </div>
      </div>
    </Drawer>
  );
}