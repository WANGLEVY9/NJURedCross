'use client';

/**
 * 借还登记抽屉（S2 独占）—— materials-preview.js:364-615 `openFulfilmentDrawer`
 *
 * mode='checkout' → W3 POST applications/<id>/checkout（照片必填）
 * mode='return'   → W4 POST applications/<id>/return（资产锁定原出库物资）
 *
 * 必须保留的语义：
 * - §2.5-6 幂等键每次打开抽屉生成一次（MP:366），提交失败重试复用同一个键。
 * - §2.5-3 损耗抵减待核销但不回库存；after 只按 quantity 计算（MP:451）。
 * - §2.5-7 syncPending 不是失败：库存已变，只能去流水重试同步，绝不重新提交。
 * - §2.5-15 停用物资只挡新增出库，不挡归还（选项过滤只在 checkout 分支）。
 * - D3 草稿守卫覆盖 React state 里的照片 File / 选中资产 / 数量 / 损耗；成功只 markSaved()。
 * - D13 前置守卫在打开前（drawers.tsx），这里不再重复开抽屉。
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { integerInput, inventoryOperationAllowed, returnPreview, returnProgress } from '@njuredcross/shared/materials-model';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle, type FieldOption } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { checkout, returnItems, type ApplicationPayload } from '../api';
import { ImpactPreview, Receipt } from '../bits';
import { newIdempotencyKey, type InventoryItem, type MaterialApplication } from '../model';
import { PhotoField, validatePhoto } from './photo-field';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;

export type FulfilmentMode = 'checkout' | 'return';

/** 冻结的 ApplicationPayload 没有 message 字段（api.ts:146），原生 MP:584/602 要读它。 */
type FulfilmentPayload = ApplicationPayload & { message?: string };

export interface FulfilmentDrawerProps {
  open: boolean;
  mode: FulfilmentMode;
  application: MaterialApplication;
  inventory: InventoryItem[];
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

interface Errors {
  assetCode?: string | null;
  quantity?: string | null;
  loss?: string | null;
  note?: string | null;
  photo?: string | null;
}

interface ReceiptState {
  quantity: number;
  loss: number;
  item?: InventoryItem;
  application?: MaterialApplication;
  syncPending: boolean;
  message?: string;
}

export function FulfilmentDrawer({
  open,
  mode,
  application,
  inventory,
  onDone,
  onOpenChange,
}: FulfilmentDrawerProps): ReactElement {
  const isCheckout = mode === 'checkout';
  const { notify } = useFlash();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  const previous = returnProgress(application);

  const [assetCode, setAssetCode] = useState(isCheckout ? '' : application.assetCode);
  const [quantity, setQuantity] = useState(String(isCheckout ? application.quantity || 1 : previous.outstanding));
  const [loss, setLoss] = useState('0');
  const [destination, setDestination] = useState(`${application.applicant} · ${application.purpose}`);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  // MP:366 —— 打开即固定，重试复用（§2.5-6）。
  const [idempotencyKey] = useState(() => newIdempotencyKey(isCheckout ? 'OUT' : 'RET'));
  const assetRef = useRef<FieldHandle | null>(null);
  const quantityRef = useRef<FieldHandle | null>(null);
  const lossRef = useRef<FieldHandle | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);
  const photoRef = useRef<HTMLDivElement | null>(null);

  const guard = useDrawerDraft(controller, {
    // 回执会替换整个表单。只比较实际编辑值，避免把 DOM 切换误认成新修改。
    readFields: () => ({ quantity, loss, destination, note }),
    readExtraState: () => ({ assetCode, photo: photo && [photo.name, photo.size, photo.lastModified] }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const options: FieldOption[] = [
    { value: '', label: '请选择库存物资' },
    ...inventory
      .filter((item) => !isCheckout || inventoryOperationAllowed(item, '出库'))
      .map((item) => ({
        value: item.code,
        label: `${item.name} · ${item.code} · 现有 ${item.quantity} ${item.unit}${item.availability === 'disabled' ? ' · 停用（允许归还）' : ''}`,
      })),
  ];
  const item = inventory.find((entry) => entry.code === assetCode) ?? null;
  const parsedQuantity = integerInput(quantity, { allowZero: !isCheckout });
  const parsedLoss = isCheckout ? 0 : integerInput(loss, { allowZero: true });
  const after = item && parsedQuantity !== null ? item.quantity + (isCheckout ? -parsedQuantity : parsedQuantity) : null;
  const progress = parsedQuantity !== null && parsedLoss !== null ? returnPreview(application, parsedQuantity, parsedLoss) : null;

  const submit = useCallback(async () => {
    setErrors({});
    setFailure(null);
    const fail = (next: Errors, focus?: FieldHandle | null) => {
      setErrors(next);
      focus?.focus();
      shake(focus?.control ?? null);
    };
    if (!item) {
      fail({ assetCode: '请选择资产编码' }, assetRef.current);
      return;
    }
    if (isCheckout && !inventoryOperationAllowed(item, '出库')) {
      fail({ assetCode: '停用物资不能用于新增借出' }, assetRef.current);
      return;
    }
    const count = integerInput(quantity, { allowZero: !isCheckout });
    if (count === null) {
      fail({ quantity: isCheckout ? '数量必须是正整数' : '归还数量必须是非负整数' }, quantityRef.current);
      return;
    }
    const damage = isCheckout ? 0 : integerInput(loss, { allowZero: true });
    if (damage === null) {
      fail({ loss: '损耗数量必须是非负整数' }, lossRef.current);
      return;
    }
    if (!isCheckout && count + damage === 0) {
      fail({ quantity: '请填写实际归还或损耗数量' }, quantityRef.current);
      return;
    }
    if (!isCheckout && count + damage > previous.outstanding) {
      fail({ quantity: `归还与损耗之和不能超过 ${previous.outstanding} ${item.unit}` }, quantityRef.current);
      return;
    }
    if (isCheckout && count > item.quantity) {
      fail({ quantity: `当前库存只有 ${item.quantity} ${item.unit}` }, quantityRef.current);
      return;
    }
    if (damage > 0 && !note.trim()) {
      fail({ note: '请说明损坏、丢失或无法归还的情况' }, noteRef.current);
      return;
    }
    const photoMessage = validatePhoto(photo, { requirePhoto: isCheckout });
    if (photoMessage) {
      setErrors({ photo: photoMessage });
      photoRef.current?.querySelector('input')?.focus();
      shake(photoRef.current);
      return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      const confirmed = await confirmAction({
        title: isCheckout ? '确认登记出库？' : '确认登记归还？',
        description: isCheckout
          ? `${item.name}（${item.code}）出库 ${count} ${item.unit}，库存预览 ${item.quantity} → ${item.quantity - count}。`
          : `${item.name}（${item.code}）实际归还 ${count}、损耗 ${damage} ${item.unit}，登记后剩余待核销 ${previous.outstanding - count - damage} ${item.unit}。`,
        confirmLabel: isCheckout ? '确认出库' : '确认归还',
        tone: damage > 0 ? 'danger' : 'neutral',
      });
      if (!confirmed) return;

      const form = new FormData();
      form.set('assetCode', item.code);
      form.set('quantity', String(count));
      form.set('note', note.trim());
      form.set('idempotencyKey', idempotencyKey);
      if (isCheckout) form.set('destination', destination.trim());
      else form.set('lossQuantity', String(damage));
      if (photo) form.set('photo', photo);

      const payload = (isCheckout
        ? await checkout(application.id, form)
        : await returnItems(application.id, form)) as FulfilmentPayload;
      if (payload.syncPending) {
        notify({
          tone: 'warning',
          title: '流水已记录，状态待同步',
          message: payload.message || '请在出入库流水中重试同步，勿重复登记。',
        });
      } else if (payload.duplicate) {
        notify({ tone: 'info', title: '这次操作已经记录过', message: '请查看最新记录。' });
      } else {
        notify({
          tone: 'success',
          title: isCheckout ? '出库已登记' : '归还已登记',
          message: `${item.name} · ${count} ${item.unit}`,
        });
      }
      setReceipt({
        quantity: count,
        loss: damage,
        item: payload.item,
        application: payload.application,
        syncPending: Boolean(payload.syncPending),
        message: payload.message,
      });
      guard?.markSaved();
      onDone();
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : '';
      const title = code === 'material_sync_pending' ? '请先恢复状态同步' : isCheckout ? '出库未完成' : '归还未完成';
      const message = (caught as Error)?.message || '请保留填写内容和照片，核对后重试。';
      setFailure({ title, message });
      if (caught instanceof ApiError && (caught.isConflict || caught.status === 400 || caught.status === 502)) {
        notify({ tone: 'warning', title, message });
      } else {
        notify({ tone: 'error', title, message });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [application.id, destination, guard, idempotencyKey, isCheckout, item, loss, note, notify, onDone, photo, previous.outstanding, quantity]);

  const body = receipt ? (
    <div className="stack-4">
      <Receipt
        title={isCheckout ? '出库已写入流水' : '归还已写入流水'}
        rows={[
          ['申请单', application.code],
          ['物资', item ? `${item.name}（${item.code}）` : application.assetCode],
          ['数量', `${receipt.quantity} ${item?.unit ?? '件'}`],
          ...(isCheckout ? [] : ([['本次损耗', `${receipt.loss} ${item?.unit ?? '件'}`]] as [string, string][])),
          ['操作后库存', receipt.item ? `${receipt.item.quantity} ${receipt.item.unit || item?.unit || '件'}` : '请刷新台账核对'],
          ...(receipt.application && !isCheckout
            ? ([
                ['累计归还 / 损耗', `${receipt.application.returnedQuantity ?? '—'} / ${receipt.application.lossQuantity ?? '—'} ${item?.unit ?? '件'}`],
                ['剩余待核销', `${receipt.application.outstandingQuantity ?? '—'} ${item?.unit ?? '件'}`],
              ] as [string, string][])
            : []),
        ]}
      />
      {receipt.syncPending ? (
        <Notice tone="warning" title="申请状态待同步">
          {receipt.message || '流水已保存，请在出入库流水中恢复同步。勿重新登记相同数量。'}
        </Notice>
      ) : null}
    </div>
  ) : (
    <div className="stack-4">
      <Field
        ref={assetRef}
        label="资产编码"
        name="assetCode"
        required
        value={assetCode}
        options={options}
        disabled={!isCheckout}
        hint={isCheckout ? undefined : '归还固定关联原出库资产，不能改为其他物资。'}
        error={errors.assetCode ?? null}
        onInput={(event) => setAssetCode(event.target.value)}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          ref={quantityRef}
          label={isCheckout ? '出库数量' : '实际归还数量'}
          name="quantity"
          type="number"
          inputMode="numeric"
          min={isCheckout ? 1 : 0}
          step={1}
          required
          value={quantity}
          error={errors.quantity ?? null}
          onInput={(event) => setQuantity(event.target.value)}
        />
        {isCheckout ? null : (
          <Field
            ref={lossRef}
            label="损耗数量"
            name="lossQuantity"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={loss}
            hint="无法归还、损坏或丢失的件数。填写后申请会标记为归还异常。"
            error={errors.loss ?? null}
            onInput={(event) => setLoss(event.target.value)}
          />
        )}
      </div>
      {isCheckout ? (
        <Field
          label="流转去向"
          name="destination"
          value={destination}
          hint="默认使用申请人与借用用途，可按实际情况调整。"
          onInput={(event) => setDestination(event.target.value)}
        />
      ) : null}
      <div ref={photoRef}>
        <PhotoField
          id={`material-photo-${idempotencyKey}`}
          name="photo"
          label={isCheckout ? '现场照片' : '归还照片'}
          required={isCheckout}
          file={photo}
          error={errors.photo ?? null}
          disabled={busy}
          onFile={(file) => {
            setPhoto(file);
            setErrors((previousErrors) => ({ ...previousErrors, photo: validatePhoto(file) }));
          }}
        />
      </div>
      <Field
        ref={noteRef}
        label={isCheckout ? '出库备注' : '归还核查说明'}
        name="note"
        multiline
        rows={2}
        maxLength={1000}
        placeholder={isCheckout ? '现场交接情况' : '外观、配件与功能核查结果'}
        value={note}
        error={errors.note ?? null}
        onInput={(event) => setNote(event.target.value)}
      />
      {/* MP:434-467 renderImpact */}
      <div className="stack-3" aria-live="polite">
        {!item ? (
          <Notice tone="neutral">请先选择本次实际使用的库存物资，出入库会绑定到这个资产编码。</Notice>
        ) : isCheckout && !inventoryOperationAllowed(item, '出库') ? (
          <Notice tone="error">此物资已停用，不能用于新增借出。请选择启用的物资。</Notice>
        ) : parsedQuantity === null || parsedLoss === null || after === null ? (
          <Notice tone="neutral">请填写整数数量后查看库存与结算预览。</Notice>
        ) : (
          <>
            <ImpactPreview label={`${item.name} 当前数量`} from={item.quantity} to={after} unit={` ${item.unit}`} />
            {after < 0 ? (
              <Notice tone="error" title="无法提交">{`库存不足：当前 ${item.quantity} ${item.unit}。`}</Notice>
            ) : null}
            {!isCheckout && progress ? (
              <Notice
                tone={progress.exceeds ? 'error' : progress.outstanding === 0 && progress.loss === 0 ? 'success' : 'warning'}
                title="累计归还结算预览"
              >
                {progress.exceeds
                  ? `实际归还与损耗之和不能超过剩余待核销的 ${previous.outstanding} ${item.unit}。`
                  : `已归还 ${previous.returned}、已登记损耗 ${previous.loss}；本次后累计归还 ${progress.returned}、损耗 ${progress.loss}，剩余待核销 ${progress.outstanding} / ${progress.borrowed} ${item.unit}。${progress.loss ? '损耗将保留在异常核查记录中。' : ''}`}
              </Notice>
            ) : null}
          </>
        )}
      </div>
      {failure ? (
        <div aria-live="polite">
          <Notice tone="error" title={failure.title}>{failure.message}</Notice>
        </div>
      ) : null}
    </div>
  );

  return (
    <Surface
      open={open}
      eyebrow={isCheckout ? '登记出库' : '登记归还'}
      title={application.purpose}
      description={`${application.applicant} · ${application.items} · ${application.quantity} 件`}
      width={540}
      onController={setController}
      onOpenChange={onOpenChange}
      className="mt-app-drawer"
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
              {isCheckout ? '确认出库' : '确认归还'}
            </Button>
          </>
        )
      }
    >
      {body}
    </Surface>
  );
}