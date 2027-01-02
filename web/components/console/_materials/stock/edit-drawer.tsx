'use client';

/**
 * 编辑物资资料抽屉（S1 独占）—— materials-preview.js:69-149
 *
 * 只维护名称/单位/位置/预警设置，**没有数量输入**（§2.5-1：基线数量与实时数量不可混）。
 * W6：material_metadata_partial 是部分成功，必须提示刷新核对并 reload()，
 *     既不当整体失败回滚，也不当成功。
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { integerInput } from '@njuredcross/shared/materials-model';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle, type FieldOption } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { schema as fetchSchema, updateInventory, type MaterialsSchema, type UpdateInventoryBody } from '../api';
import type { InventoryItem } from '../model';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;

const LABELS: { key: keyof UpdateInventoryBody & string; label: string }[] = [
  { key: 'name', label: '物资名称' },
  { key: 'unit', label: '计量单位' },
  { key: 'center', label: '存放中心' },
  { key: 'cabinet', label: '柜号' },
  { key: 'level', label: '层数' },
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

export interface EditDrawerProps {
  open: boolean;
  item: InventoryItem;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

export function EditDrawer({ open, item, onDone, onOpenChange }: EditDrawerProps): ReactElement {
  const { notify } = useFlash();
  const [schema, setSchema] = useState<MaterialsSchema | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [initial, setInitial] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const refs = useRef<Record<string, FieldHandle | null>>({});

  const guard = useDrawerDraft(controller, {
    // 字段配置返回后加载的库存原值不属于用户修改。
    readFields: () => Object.entries(values).filter(([key, value]) => value !== initial[key]),
    isBusy: () => busyRef.current,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setSchema(null);
    try {
      const payload = await fetchSchema();
      const next: Record<string, string> = {};
      for (const { key } of LABELS) {
        next[key] =
          key === 'thresholdEnabled'
            ? String(item.thresholdEnabled ?? item.threshold !== null)
            : String((item as unknown as Record<string, unknown>)[key] ?? '');
      }
      setSchema(payload);
      setValues(next);
      setInitial(next);
      setErrors({});
    } catch (error) {
      setLoadError((error as Error)?.message || '物资字段无法加载。');
    } finally {
      setLoading(false);
    }
  }, [item]);

  useEffect(() => {
    void load();
  }, [load]);

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const anyEditable = Object.values(schema?.fields ?? {}).some((meta) => meta?.editable === true);
  const thresholdEnabled = values.thresholdEnabled !== 'false';

  const submit = useCallback(async () => {
    if (!schema) return;
    const body: Record<string, string | number | boolean> = {};
    const nextErrors: Record<string, string | null> = {};
    let firstError: FieldKey | null = null;
    const enabled = values.thresholdEnabled !== 'false';
    const enabling = enabled && initial.thresholdEnabled === 'false';

    for (const { key } of LABELS) {
      const meta = schema.fields?.[key as keyof MaterialsSchema['fields']];
      if (meta?.editable !== true) continue;
      if (key === 'threshold' && !enabled) continue;
      const raw = (values[key] ?? '').trim();
      if (raw === initial[key] && !(key === 'threshold' && enabling)) continue;
      let value: string | number | boolean = key === 'thresholdEnabled' ? raw === 'true' : raw;
      let error: string | null = null;
      if (key !== 'thresholdEnabled' && !raw) error = '请填写此项资料';
      if (key === 'threshold' || meta.type === 'number') {
        const parsed = integerInput(raw, { allowZero: true });
        if (parsed === null) error = '请填写非负整数';
        else value = parsed;
      }
      const options = meta.options ?? [];
      if (
        key !== 'thresholdEnabled'
        && options.length
        && !options.some((option) => String(typeof option === 'string' ? option : option.value ?? option.name ?? option.label) === raw)
      ) {
        error = '请选择数据表中已有的选项';
      }
      if (error) {
        nextErrors[key] = error;
        firstError = firstError ?? key;
      }
      body[key] = value;
    }

    setErrors(nextErrors);
    if (firstError) {
      refs.current[firstError]?.focus();
      return;
    }
    if (!Object.keys(body).length) {
      notify({ tone: 'info', title: '没有需要保存的改动', message: '修改资料后再保存。' });
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const payload = await updateInventory(item.id, body as UpdateInventoryBody);
      notify({ tone: 'success', title: '物资资料已保存', message: payload.item?.name || item.name });
      guard?.markSaved();
      // 守卫在 isBusy() 为真时直接拒绝关闭（overlay/draft.ts:70），所以必须先落 busy
      // 再 close()，否则写入已成功、浮层却永远留在屏幕上。
      busyRef.current = false;
      setBusy(false);
      close();
      onDone();
    } catch (error) {
      const partial = error instanceof ApiError && error.code === 'material_metadata_partial';
      const message = (error as Error)?.message || '请检查填写内容后重试。';
      setFailure({
        title: partial ? '部分资料已保存，请刷新核对' : '资料未保存',
        message: partial
          ? `${message} 资料已写入、库存未变更，勿重复登记；请刷新核对后重新保存预警设置。`
          : message,
      });
      // W6：部分成功也要刷新台账，让服务端已落地的基本资料回到界面。
      if (partial) onDone();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [close, guard, initial, item, notify, onDone, schema, values]);

  return (
    <Drawer
      open={open}
      eyebrow="物资资料维护"
      title={item.name}
      description={item.code}
      width={520}
      onController={setController}
      onOpenChange={onOpenChange}
      className="mt-stock-drawer"
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button
            variant="primary"
            icon={CheckIcon}
            loading={busy}
            disabled={!anyEditable || loading}
            onClick={() => void submit()}
          >
            保存物资资料
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <Notice tone="info">库存数量通过出入库、盘点和报损调整。这里只维护名称、单位、存放位置和预警设置。</Notice>
        {loading ? <SkeletonRows count={4} /> : null}
        {loadError ? (
          <div className="stack-3">
            <Notice tone="error" title="资料配置加载失败">{loadError}</Notice>
            <Button variant="secondary" onClick={() => void load()}>重试加载</Button>
          </div>
        ) : null}
        {schema
          ? LABELS.map(({ key, label }) => {
              const meta = schema.fields?.[key as keyof MaterialsSchema['fields']];
              const editable = meta?.editable === true;
              const base = optionList(meta);
              const options: FieldOption[] | null =
                key === 'thresholdEnabled'
                  ? [
                      { value: 'true', label: '启用' },
                      { value: 'false', label: '关闭' },
                    ]
                  : base.length
                    ? base.some((option) => String(typeof option === 'string' ? option : option.value) === initial[key])
                      ? base
                      : [{ value: initial[key] ?? '', label: `${initial[key] || '未设置'}（当前值）` }, ...base]
                    : null;
              return (
                <Field
                  key={key}
                  ref={(node) => {
                    refs.current[key] = node;
                  }}
                  label={label}
                  name={key}
                  value={values[key] ?? ''}
                  options={options}
                  disabled={!editable || (key === 'threshold' && !thresholdEnabled)}
                  type={meta?.type === 'number' || key === 'threshold' ? 'number' : 'text'}
                  min={0}
                  step={1}
                  maxLength={120}
                  required={key === 'name'}
                  error={errors[key] ?? null}
                  hint={
                    !editable
                      ? '数据表中没有可编辑的对应列。'
                      : key === 'threshold'
                        ? '低于或等于该数量时预警。'
                        : undefined
                  }
                  onInput={(event) => setValues((previous) => ({ ...previous, [key]: event.target.value }))}
                />
              );
            })
          : null}
        {failure ? (
          <div aria-live="polite">
            <Notice tone="warning" title={failure.title}>{failure.message}</Notice>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}