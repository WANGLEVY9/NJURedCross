'use client';

/**
 * 库存操作抽屉（S1 独占）—— materials-preview.js:154-320
 *
 * 入库 / 出库 / 盘点增加 / 盘点减少 / 报损。
 * D3：useDrawerDraft + readExtraState（operation 由 Segmented 驱动，不是 input，
 *     fieldSnapshot 读不到）；成功后只 markSaved()，绝不 release()。
 * D14：脏草稿关闭走 confirmAction 询问放弃；receipt 态可直接关。
 * §6.2：唯一允许的客户端算术是 previewDelta()，写入后必须与服务端 flow.delta 对齐。
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { integerInput, inventoryOperationAllowed } from '@njuredcross/shared/materials-model';
import { DefinitionList } from '@/components/console/_activity/activity-bits';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { Segmented } from '@/components/ui/segmented';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { transaction } from '../api';
import { CopyableCode, ImpactPreview, Receipt } from '../bits';
import {
  OPERATIONS,
  newIdempotencyKey,
  previewDelta,
  thresholdText,
  type InventoryItem,
  type StockOperation,
} from '../model';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const NOTE_REQUIRED: StockOperation[] = ['盘点增加', '盘点减少', '报损'];

export interface TransactionDrawerProps {
  open: boolean;
  item: InventoryItem;
  defaultOperation?: StockOperation;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

interface Failure {
  tone: NoticeTone;
  title: string;
  message: string;
}

export function TransactionDrawer({
  open,
  item,
  defaultOperation = '入库',
  onDone,
  onOpenChange,
}: TransactionDrawerProps): ReactElement {
  const { notify } = useFlash();
  const allowedOperations = OPERATIONS.filter((entry) => inventoryOperationAllowed(item, entry.value));
  const [operation, setOperation] = useState<StockOperation>(() =>
    inventoryOperationAllowed(item, defaultOperation) ? defaultOperation : '盘点增加',
  );
  const [quantity, setQuantity] = useState('1');
  const [destination, setDestination] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ quantity?: string | null; destination?: string | null; note?: string | null }>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [receipt, setReceipt] = useState<{ operation: StockOperation; quantity: number; item?: InventoryItem } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  // 幂等键每次打开抽屉生成一次，重试复用（§2.5-6）。
  const [idempotencyKey] = useState(() => newIdempotencyKey('TX'));
  const quantityRef = useRef<FieldHandle | null>(null);
  const destinationRef = useRef<FieldHandle | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);
  const impactRef = useRef<HTMLDivElement | null>(null);

  const guard = useDrawerDraft(controller, {
    readFields: () => ({ quantity, destination, note }),
    readExtraState: () => operation,
    isBusy: () => busyRef.current,
  });

  const config = OPERATIONS.find((entry) => entry.value === operation);
  const needsDestination = Boolean(config?.needsDestination);
  const noteRequired = NOTE_REQUIRED.includes(operation);
  const parsed = integerInput(quantity);
  const delta = previewDelta(operation, parsed ?? 0);
  const after = item.quantity + delta;
  const thresholdWarning =
    parsed !== null && after >= 0 && item.thresholdEnabled !== false && item.threshold !== null && after <= item.threshold;

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const submit = useCallback(async () => {
    setErrors({});
    setFailure(null);
    if (!inventoryOperationAllowed(item, operation)) {
      setFailure({ tone: 'warning', title: '库存操作未完成', message: '此物资已停用，不能登记入库或新增出库。' });
      return;
    }
    const value = integerInput(quantity);
    if (value === null) {
      setErrors({ quantity: '数量必须是正整数' });
      quantityRef.current?.focus();
      shake(quantityRef.current?.control ?? null);
      return;
    }
    if (needsDestination && !destination.trim()) {
      setErrors({ destination: '出库必须填写流转去向' });
      destinationRef.current?.focus();
      shake(destinationRef.current?.control ?? null);
      return;
    }
    if (noteRequired && !note.trim()) {
      setErrors({ note: '请填写盘点差额或报损原因' });
      noteRef.current?.focus();
      return;
    }
    if (item.quantity + previewDelta(operation, value) < 0) {
      shake(impactRef.current);
      notify({ tone: 'warning', title: '库存不足', message: '请调整数量后再提交。' });
      return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      const confirmed = await confirmAction({
        title: `确认${operation} ${value} ${item.unit}？`,
        description: `${item.name}（${item.code}）的当前数量将从 ${item.quantity} 变为 ${item.quantity + previewDelta(operation, value)} ${item.unit}。`,
        confirmLabel: `确认${operation}`,
        tone: operation === '报损' || operation === '盘点减少' ? 'danger' : 'neutral',
      });
      if (!confirmed) return;

      const payload = await transaction({
        assetCode: item.code,
        operation,
        quantity: value,
        destination: destination.trim(),
        note: note.trim(),
        idempotencyKey,
      });
      if (payload.duplicate) notify({ tone: 'info', title: '这次操作已经记录过', message: '库存已更新。' });
      else notify({ tone: 'success', title: `${operation}已记录`, message: `${item.name} · ${value} ${item.unit}` });
      setReceipt({ operation, quantity: value, item: payload.item });
      guard?.markSaved();
      onDone();
    } catch (error) {
      const message = (error as Error)?.message || '请保留填写内容，核对后重试。';
      setFailure({ tone: 'error', title: '库存操作未完成', message });
      if (error instanceof ApiError && (error.isConflict || error.status === 400)) {
        notify({ tone: 'warning', title: '写入被拒绝', message });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [destination, guard, idempotencyKey, item, needsDestination, note, noteRequired, notify, onDone, operation, quantity]);

  const body = receipt ? (
    <div className="stack-4">
      <Receipt
        title={`${receipt.operation}已写入物资流水`}
        rows={[
          ['物资', `${item.name}（${item.code}）`],
          ['操作', `${receipt.operation} ${receipt.quantity} ${item.unit}`],
          ['操作后库存', receipt.item ? `${receipt.item.quantity} ${receipt.item.unit || item.unit}` : '请刷新台账核对实际数量'],
        ]}
      />
      <Notice tone="info">可以在「出入库流水」中核对这条记录。</Notice>
    </div>
  ) : (
    <div className="stack-4">
      {item.availability === 'disabled' ? (
        <Notice tone="warning">此物资已停用，仍可核查盘点或报损；禁止入库与新增出库。</Notice>
      ) : null}
      <DefinitionList
        items={[
          ['资产编码', <CopyableCode key="code" value={item.code} />],
          ['当前数量', `${item.quantity} ${item.unit}`],
          ['初始数量', `${item.initial} ${item.unit}`],
          ['预警阈值', thresholdText(item)],
        ]}
      />
      <hr className="mt-divider" />
      <div className="flex flex-col gap-1.5">
        <p className="t-label text-ink-secondary">操作类型</p>
        <Segmented
          items={allowedOperations.map((entry) => ({ value: entry.value, label: entry.label }))}
          value={operation}
          ariaLabel="操作类型"
          role="radiogroup"
          onChange={(value) => setOperation(value as StockOperation)}
        />
        <p className="t-caption t-muted">{config?.hint ?? ''}</p>
      </div>
      <Field
        ref={quantityRef}
        label="数量"
        name="quantity"
        type="number"
        min={1}
        step={1}
        required
        value={quantity}
        error={errors.quantity ?? null}
        onInput={(event) => setQuantity(event.target.value)}
      />
      <div hidden={!needsDestination}>
        <Field
          ref={destinationRef}
          label="流转去向"
          name="destination"
          placeholder="例如：仙林校区献血宣传日 · 张同学领用"
          hint="出库必须写明去向，便于后续追溯差额。"
          value={destination}
          error={errors.destination ?? null}
          onInput={(event) => setDestination(event.target.value)}
        />
      </div>
      <Field
        ref={noteRef}
        label="核查说明"
        name="note"
        multiline
        rows={2}
        maxLength={1000}
        required={noteRequired}
        placeholder={noteRequired ? '请说明盘点差额或报损原因（必填）' : '可选：记录交接或核查情况'}
        value={note}
        error={errors.note ?? null}
        onInput={(event) => setNote(event.target.value)}
      />
      <div ref={impactRef} className="stack-3" aria-live="polite">
        {parsed === null ? (
          <Notice tone="neutral">请填写正整数数量后查看库存变化。</Notice>
        ) : (
          <>
            <ImpactPreview label={`${item.name} 当前数量`} from={item.quantity} to={after} unit={` ${item.unit}`} />
            {after < 0 ? (
              <Notice tone="error" title="无法提交">
                {`库存不足：当前只有 ${item.quantity} ${item.unit}，无法扣减 ${Math.abs(delta)} ${item.unit}。服务端也会拒绝这次写入。`}
              </Notice>
            ) : thresholdWarning ? (
              <Notice tone="warning" title="将触发低库存预警">
                {`提交后将低于预警阈值 ${item.threshold} ${item.unit}，建议同时安排补充。`}
              </Notice>
            ) : null}
          </>
        )}
      </div>
      {failure ? (
        <Notice tone={failure.tone} title={failure.title}>
          {failure.message}
        </Notice>
      ) : null}
    </div>
  );

  return (
    <Drawer
      open={open}
      eyebrow="库存操作"
      title={item.name}
      description={`${item.code} · ${item.center} · ${item.cabinet} 柜 ${item.level} 层`}
      width={520}
      onController={setController}
      onOpenChange={onOpenChange}
      className="mt-stock-drawer"
      footer={
        receipt ? (
          <>
            <span className="flex-1" />
            <Button variant="primary" onClick={close}>完成</Button>
          </>
        ) : (
          <>
            <span className="flex-1" />
            <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
            <Button variant="primary" icon={CheckIcon} loading={busy} onClick={() => void submit()}>
              预览并确认写入
            </Button>
          </>
        )
      }
    >
      {body}
    </Drawer>
  );
}