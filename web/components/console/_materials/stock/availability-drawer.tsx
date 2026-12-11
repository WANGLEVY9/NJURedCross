'use client';

/**
 * 停用 / 恢复物资抽屉（S1 独占）—— materials-lifecycle.js:147-189
 *
 * 停用保留库存与全部历史，只禁止入库与新增出库；原借出仍可归还（§2.5-15）。
 * 幂等键 newLifecycleKey('DISABLE' | 'RESTORE')，每次打开生成一次，重试复用。
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { updateAvailability } from '../api';
import { Receipt } from '../bits';
import { newLifecycleKey, type Capabilities, type InventoryItem } from '../model';

const CloseIcon = CONSOLE_ICONS.close ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;

export interface AvailabilityDrawerProps {
  open: boolean;
  item: InventoryItem;
  capabilities: Capabilities | undefined;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

export function AvailabilityDrawer({ open, item, capabilities, onDone, onOpenChange }: AvailabilityDrawerProps): ReactElement {
  const { notify } = useFlash();
  const local = capabilities?.inventoryLifecycle?.mode === 'local-demo';
  const availability = item.availability === 'disabled' ? 'active' : 'disabled';
  const action = availability === 'disabled' ? '停用' : '恢复';
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; idempotency: boolean } | null>(null);
  const [receipt, setReceipt] = useState<{ title: string; item?: InventoryItem; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const reasonRef = useRef<FieldHandle | null>(null);
  const [idempotencyKey] = useState(() => newLifecycleKey(availability === 'disabled' ? 'DISABLE' : 'RESTORE'));

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ receipt: Boolean(receipt), availability }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const submit = useCallback(async () => {
    setError(null);
    const value = reason.trim();
    if (!value || value.length > 1000) {
      setError('请填写 1 至 1000 字的原因');
      reasonRef.current?.focus();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const confirmed = await confirmAction({
        title: `确认${action}${local ? '本地演示' : ''}物资？`,
        description: `${item.name}（${item.code}）将${action}；在库数量仍为 ${item.quantity} ${item.unit}。原因：${value}`,
        confirmLabel: `确认${action}`,
        tone: availability === 'disabled' ? 'danger' : 'neutral',
      });
      if (!confirmed) return;
      const payload = await updateAvailability(item.id, { availability, reason: value, idempotencyKey });
      setReceipt({
        title: payload.duplicate ? '本次状态操作已有记录，当前资料如下' : `${local ? '本地演示' : ''}物资已${action}`,
        item: payload.item,
        reason: value,
      });
      guard?.markSaved();
      onDone();
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      setFailure({
        message: (error as Error)?.message || '填写原因已保留，请核对后重试。',
        idempotency: code.includes('idempotency'),
      });
      if (code.includes('idempotency')) {
        notify({ tone: 'warning', title: `${action}未完成`, message: '这次状态变更已有提交记录，请先核对台账。' });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [action, availability, guard, idempotencyKey, item, local, notify, onDone, reason]);

  return (
    <Drawer
      open={open}
      eyebrow={`${local ? '本地演示 · ' : ''}${action}物资`}
      title={item.name}
      description={item.code}
      width={500}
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
            <Button
              variant={availability === 'disabled' ? 'danger' : 'primary'}
              icon={availability === 'disabled' ? CloseIcon : CheckIcon}
              loading={busy}
              onClick={() => void submit()}
            >
              {`确认${action}${local ? '（本地演示）' : ''}`}
            </Button>
          </>
        )
      }
    >
      {receipt ? (
        <Receipt
          title={receipt.title}
          rows={[
            ['物资', `${receipt.item?.name || item.name}（${item.code}）`],
            ['管理状态', (receipt.item?.availability || availability) === 'disabled' ? '停用' : '启用'],
            ['当前状态原因', receipt.item ? receipt.item.availabilityReason || '未填写' : receipt.reason],
            ['在库数量', `${receipt.item?.quantity ?? item.quantity} ${receipt.item?.unit || item.unit}`],
          ]}
        />
      ) : (
        <div className="stack-4">
          <Notice tone={availability === 'disabled' ? 'warning' : 'info'}>
            {availability === 'disabled'
              ? '停用保留库存数量和全部历史；停止入库与新增出库，已借出的物资仍可归还，盘点和报损仍可核查。待同步记录须先恢复。'
              : '恢复后重新允许入库和新增出库；库存数量及原有停用历史保留。'}
          </Notice>
          <Field
            ref={reasonRef}
            label={`${action}原因`}
            name="availabilityReason"
            required
            multiline
            rows={3}
            maxLength={1000}
            placeholder={
              availability === 'disabled'
                ? '例如：设备故障，等待检修；暂停新增借出。'
                : '例如：检修完成，已确认可继续使用。'
            }
            value={reason}
            error={error}
            onInput={(event) => setReason(event.target.value)}
          />
          {failure ? (
            <div className="stack-3" aria-live="polite">
              <Notice tone="error" title={`${action}未完成`}>{failure.message}</Notice>
              {failure.idempotency ? (
                <Notice tone="warning">
                  这次状态变更已有提交记录，请先核对台账和状态历史，再关闭面板重新操作。
                </Notice>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </Drawer>
  );
}