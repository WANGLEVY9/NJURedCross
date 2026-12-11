'use client';

/**
 * 展示条目编辑抽屉 —— `showcase.js:300-358`。
 *
 * D12（静默数据损坏，本域最高优先级回归）：`showcaseFromRow`
 * （`lib/attachment/store.js:985-998`）**不返回 hidden/visible**，原生
 * `checked: !item.hidden` 恒为 true 且无条件提交 `visible:true`，于是
 * 「改一下排序」就把已下架条目重新上架。这里：
 *   · 初值 `item.visible ?? (item.hidden === undefined ? null : !item.hidden)`；
 *   · 拿不到真值 → 三态不可知（不勾 + caption 说明保存不会改动它）；
 *   · PATCH body **只在用户真的拨动过开关时**才带 `visible`（touched 标记，
 *     不用「值 !== 初始值」推断：拨回去也算拨动过）。
 *
 * D11：原生这个抽屉完全没有草稿守卫 → `useDrawerDraft`（装在 effect 里）。
 * NOTES §11.13：成功后只 `markSaved()`，**绝不 `release()`**。
 * NOTES §11.30：`canLeave` 在 busy 时返回 false，所以成功分支必须先
 * `markSaved()` → 清 busyRef/setBusy → 再 `close()`，否则抽屉永久卡住。
 *
 * 抽屉 body 由 OverlayHost 渲染在 ConsoleShell 之外，拿不到 FlashProvider，
 * 所以走 `notifyOutreach` 中继而不是 `useFlash()`。
 */
import { useCallback, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import { Button } from '@/components/ui/button';
import { Checkbox, Separator } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { showcaseApi } from '../api';
import { CopyableId, DefinitionList, notifyOutreach, reportWriteFailure } from '../bits';
import type { ShowcaseItem, ShowcasePatch } from '../model';

/** null = 服务端没给真值，上架状态不可知（D12）。 */
export function initialVisibility(item: ShowcaseItem): boolean | null {
  return item.visible ?? (item.hidden === undefined ? null : !item.hidden);
}

export function EditDrawer({
  item,
  categories,
  onClosed,
  onDone,
}: {
  item: ShowcaseItem;
  categories: readonly string[];
  /** overlay 真正关闭后回调，父级此时才卸载本组件。 */
  onClosed: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  const [controller, setController] = useState<OverlayController | null>(null);
  const known = initialVisibility(item);
  const [visible, setVisible] = useState(known ?? false);
  const [visibleTouched, setVisibleTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const doneRef = useRef(false);
  const groupRef = useRef<FieldHandle | null>(null);
  const orderRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readFields: () => [{ showGroup: groupRef.current?.value ?? '' }, { order: orderRef.current?.value ?? '' }],
    readExtraState: () => ({ visible, visibleTouched }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => setOpen(false), []);

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    orderRef.current?.setError(null);
    const orderControl = orderRef.current?.control ?? null;
    const order = Number(orderControl?.value ?? '');
    if (!Number.isFinite(order)) {
      orderRef.current?.setError('排序必须是数字');
      shake(orderControl);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const patch: ShowcasePatch = { showGroup: groupRef.current?.value ?? '', order };
      if (visibleTouched) patch.visible = visible;
      await showcaseApi.update(item.id, patch);
      guard?.markSaved();
      busyRef.current = false;
      setBusy(false);
      notifyOutreach({ tone: 'success', title: '已保存', message: item.title });
      doneRef.current = true;
      close();
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      if (error instanceof ApiError && error.status === 400) {
        orderRef.current?.setError(error.message);
        shake(orderRef.current?.control ?? null);
        return;
      }
      reportWriteFailure(notifyOutreach, error, '保存失败');
    }
  }, [close, guard, item.id, item.title, visible, visibleTouched]);

  return (
    <Drawer
      open={open}
      eyebrow="展示条目"
      title={item.title}
      description={item.group || '未分类'}
      width={460}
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
          <Button variant="primary" icon={Check} loading={busy} onClick={() => void submit()}>
            保存
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <DefinitionList
          items={[
            ['条目编号', <CopyableId key="id" value={item.id} />],
            ['来源', item.source || '手动导入'],
            ['链接', item.link ? <CopyableId key="link" value={item.link} /> : '（无）'],
            ['封面', item.coverPath ? '已上传' : '无封面'],
            ['创建时间', item.createdAt ? fullDateTime(item.createdAt) : '—'],
          ]}
        />
        <Separator />
        <Field
          ref={groupRef}
          label="展示分类"
          name="showGroup"
          options={[...categories]}
          defaultValue={item.showGroup || categories[0] || '活动总结'}
        />
        <Field ref={orderRef} label="排序（越小越靠前）" name="order" type="number" defaultValue={String(item.order ?? 0)} />
        <div className="flex flex-col gap-1.5">
          <Checkbox
            name="visible"
            label="在展示墙上显示"
            checked={visible}
            onCheckedChange={(value) => {
              setVisible(value === true);
              setVisibleTouched(true);
            }}
          />
          {known === null ? <p className="t-caption t-muted">当前上架状态未知，保存不会改动它</p> : null}
        </div>
      </div>
    </Drawer>
  );
}