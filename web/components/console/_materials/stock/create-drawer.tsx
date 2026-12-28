'use client';

/**
 * 新增物资抽屉（S1 独占，冻结入口在 stock-drawers.ts）—— materials-lifecycle.js:36-145
 *
 * 资产编码由系统生成；初始库存以首条入库流水登记（creation.stockInitialization）。
 * 幂等键用 ML:13 的 newLifecycleKey('NEW')（随机段 slice(2,10)，与 MP 的 TX 键不同）。
 * D8：非 local-demo 模式不得出现「（本地演示）」字样。
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { integerInput, inventoryLifecycleEnabled } from '@njuredcross/shared/materials-model';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle, type FieldOption } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { SkeletonRows } from '@/components/ui/skeleton';
import { createInventory, schema as fetchSchema, type CreateInventoryBody, type MaterialsSchema } from '../api';
import { Receipt } from '../bits';
import { newLifecycleKey, type Capabilities, type InventoryItem } from '../model';

const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;

const LABELS: { key: keyof CreateInventoryBody & string; label: string }[] = [
  { key: 'name', label: '物资名称' },
  { key: 'unit', label: '计量单位' },
  { key: 'center', label: '存放中心' },
  { key: 'cabinet', label: '柜号' },
  { key: 'level', label: '层数' },
  { key: 'initialQuantity', label: '初始库存数量' },
  { key: 'threshold', label: '预警阈值' },
  { key: 'thresholdEnabled', label: '启用库存预警' },
];

type FieldKey = (typeof LABELS)[number]['key'];

function optionList(meta: { options?: (string | { value?: string; name?: string; label?: string })[] } | undefined): FieldOption[] {
  return (meta?.options ?? []).map((option) =>
    typeof option === 'string'
      ? { value: option, label: option }
      : {
          value: String(option.value ?? option.name ?? option.label ?? ''),
          label: String(option.label ?? option.name ?? option.value ?? ''),
        },
  );
}

export interface CreateDrawerProps {
  open: boolean;
  capabilities: Capabilities | undefined;
  inbound?: boolean;
  onDone: (payload: { item: InventoryItem; duplicate?: boolean }) => void;
  onOpenChange: (open: boolean) => void;
}

export function CreateDrawer({ open, capabilities, inbound = false, onDone, onOpenChange }: CreateDrawerProps): ReactElement {
  const local = capabilities?.inventoryLifecycle?.mode === 'local-demo';
  const [schema, setSchema] = useState<MaterialsSchema | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [failure, setFailure] = useState<{ message: string; idempotency: boolean } | null>(null);
  const [receipt, setReceipt] = useState<{ title: string; item?: InventoryItem; body: CreateInventoryBody } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const refs = useRef<Record<string, FieldHandle | null>>({});
  const [idempotencyKey] = useState(() => newLifecycleKey('NEW'));

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ values, receipt: Boolean(receipt), inbound }),
    isBusy: () => busyRef.current,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setBlocked(null);
    setSchema(null);
    try {
      const payload = await fetchSchema();
      if (!inventoryLifecycleEnabled(payload, 'create') || !payload.creation?.fields) {
        setBlocked('当前环境尚未开放新增物资。');
        setSchema(payload);
        return;
      }
      const next: Record<string, string> = {};
      for (const { key } of LABELS) {
        next[key] =
          key === 'thresholdEnabled'
            ? 'false'
            : key === 'initialQuantity'
              ? inbound ? '1' : '0'
              : key === 'threshold'
                ? '0'
                : '';
      }
      setSchema(payload);
      setValues(next);
      setErrors({});
    } catch (error) {
      setLoadError((error as Error)?.message || '请重试加载字段配置。');
    } finally {
      setLoading(false);
    }
  }, [inbound]);

  useEffect(() => {
    void load();
  }, [load]);

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const creation = schema?.creation;
  const unsupported = Boolean(
    creation && LABELS.some(({ key }) => creation.fields?.[key as keyof NonNullable<typeof creation>['fields']]?.editable !== true),
  );
  const quantity = integerInput(values.initialQuantity, { allowZero: !inbound });
  const unit = (values.unit ?? '').trim() || '件';

  const submit = useCallback(async () => {
    if (!creation) return;
    const fields: Record<string, string | number | boolean> = {};
    const nextErrors: Record<string, string | null> = {};
    let firstError: FieldKey | null = null;

    for (const { key } of LABELS) {
      const meta = creation.fields?.[key as keyof NonNullable<typeof creation>['fields']];
      const raw = (values[key] ?? '').trim();
      let value: string | number | boolean = key === 'thresholdEnabled' ? raw === 'true' : raw;
      let error: string | null = null;
      if (meta?.editable !== true) error = '此字段暂时无法新增';
      else if (creation.required?.includes(key) && !raw) error = '请填写此项资料';
      if (meta?.type === 'number' || key === 'initialQuantity' || key === 'threshold') {
        const parsed = integerInput(raw, { allowZero: !(key === 'initialQuantity' && inbound) });
        if (parsed === null) error = key === 'initialQuantity' && inbound ? '请填写正整数首次入库数量' : '请填写非负整数';
        else value = parsed;
      } else if (key !== 'thresholdEnabled' && raw.length > 120) {
        error = '此项资料不能超过 120 个字符';
      }
      const options = optionList(meta);
      if (key !== 'thresholdEnabled' && options.length && !options.some((option) => String(typeof option === 'string' ? option : option.value) === raw)) {
        error = '请选择已有选项';
      }
      if (error) {
        nextErrors[key] = error;
        firstError = firstError ?? key;
      }
      fields[key] = value;
    }

    setErrors(nextErrors);
    if (firstError) {
      refs.current[firstError]?.focus();
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    const body: CreateInventoryBody = { idempotencyKey, ...fields };
    try {
      const confirmed = await confirmAction({
        title: inbound ? '确认新增物资并入库？' : local ? '确认新增本地演示物资？' : '确认新增物资？',
        description: `${body.name} · ${inbound ? '首次入库' : '初始数量'} ${body.initialQuantity} ${body.unit}；位置：${body.center} · ${body.cabinet} 柜 ${body.level} 层。类别码自动生成，确认后本次数量将计入库存，无需再次登记。`,
        confirmLabel: inbound ? '确认新增并入库' : local ? '确认新增（本地演示）' : '确认新增',
      });
      if (!confirmed) return;
      const payload = await createInventory(body);
      setReceipt({
        title: payload.duplicate
          ? '本次新增已有记录，当前资料如下'
          : inbound
            ? '新物资已入库'
            : local
              ? '本地演示物资已创建'
              : '物资资料已创建',
        item: payload.item,
        body,
      });
      guard?.markSaved();
      if (payload.item) onDone({ item: payload.item, duplicate: payload.duplicate });
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      setFailure({
        message: (error as Error)?.message || '填写内容已保留，请核对后重试。',
        idempotency: code.includes('idempotency'),
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [creation, guard, idempotencyKey, inbound, local, onDone, values]);

  const submitLabel = inbound ? '新增并入库' : local ? '预览并新增物资（本地演示）' : '新增物资';

  return (
    <Drawer
      open={open}
      eyebrow={inbound ? '首次入库' : local ? '本地演示 · 新增物资' : '新增物资'}
      title={inbound ? '新增物资并入库' : '新增物资资料'}
      width={540}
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
              variant="primary"
              icon={PlusIcon}
              loading={busy}
              disabled={loading || Boolean(loadError) || Boolean(blocked) || unsupported}
              onClick={() => void submit()}
            >
              {submitLabel}
            </Button>
          </>
        )
      }
    >
      {receipt ? (
        <Receipt
          title={receipt.title}
          rows={[
            ['物资', receipt.item?.name || String(receipt.body.name ?? '')],
            ['资产编码', receipt.item?.code || '请刷新台账核对'],
            [
              '初始 / 当前数量',
              `${receipt.item?.initial ?? receipt.body.initialQuantity} / ${receipt.item?.quantity ?? receipt.body.initialQuantity} ${receipt.item?.unit || receipt.body.unit}`,
            ],
            ['管理状态', receipt.item?.availability === 'disabled' ? '停用' : '启用'],
          ]}
        />
      ) : (
        <div className="stack-4">
          <Notice tone="neutral">
            {inbound
              ? '填写新物资资料和本次到货数量。系统自动生成类别码，并记录首次入库，无需再登记同一批数量。'
              : '资产编码由系统生成。创建后以首条入库记录登记初始库存并保留来源；初始数量为 0 时不生成空流水。'}
          </Notice>
          {loading ? <SkeletonRows count={5} /> : null}
          {loadError ? (
            <div className="stack-3">
              <Notice tone="error" title="新增表单无法加载">{loadError}</Notice>
              <Button variant="secondary" onClick={() => void load()}>重试加载</Button>
            </div>
          ) : null}
          {blocked ? <Notice tone="warning">{blocked}</Notice> : null}
          {creation && !blocked
            ? LABELS.map(({ key, label }) => {
                const meta = creation.fields?.[key as keyof NonNullable<typeof creation>['fields']];
                const editable = meta?.editable === true;
                const base = optionList(meta);
                const options: FieldOption[] | null =
                  key === 'thresholdEnabled'
                    ? [
                        { value: 'false', label: '关闭' },
                        { value: 'true', label: '启用' },
                      ]
                    : base.length
                      ? [{ value: '', label: `请选择${label}` }, ...base]
                      : null;
                return (
                  <Field
                    key={key}
                    ref={(node) => {
                      refs.current[key] = node;
                    }}
                    label={key === 'initialQuantity' && inbound ? '首次入库数量' : label}
                    name={key}
                    value={values[key] ?? ''}
                    options={options}
                    type={meta?.type === 'number' || key === 'initialQuantity' || key === 'threshold' ? 'number' : 'text'}
                    min={key === 'initialQuantity' && inbound ? 1 : 0}
                    step={1}
                    maxLength={120}
                    required={creation.required?.includes(key) || (key === 'initialQuantity' && inbound)}
                    disabled={!editable}
                    error={errors[key] ?? null}
                    hint={
                      !editable
                        ? '当前字段配置不支持新增，请核查字段配置。'
                        : key === 'threshold'
                          ? '非负整数；关闭预警时仍保存此设置。'
                          : undefined
                    }
                    onInput={(event) => setValues((previous) => ({ ...previous, [key]: event.target.value }))}
                  />
                );
              })
            : null}
          {unsupported ? <Notice tone="warning">字段配置尚不完整，暂时不能新增物资。</Notice> : null}
          {creation && !blocked && !loadError ? (
            <div aria-live="polite">
              <Notice tone={quantity === null ? 'warning' : 'neutral'} title="新增预览">
                {quantity === null
                  ? inbound
                    ? '请填写正整数首次入库数量后查看预览。'
                    : '请填写非负整数初始数量后查看预览。'
                  : `创建后在库数量为 ${quantity} ${unit}。${quantity ? '本次数量将登记为一条入库流水，无需再次入库。' : '只创建资料，不生成空入库流水。'}`}
              </Notice>
            </div>
          ) : null}
          {failure ? (
            <div className="stack-3" aria-live="polite">
              <Notice tone="error" title="物资新增未完成">{failure.message}</Notice>
              {failure.idempotency ? (
                <Notice tone="warning">
                  这次新增已有提交记录，不能改用另一份资料重试。请先核对台账；若确实需要新增另一项物资，关闭此面板后重新新增。
                </Notice>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </Drawer>
  );
}