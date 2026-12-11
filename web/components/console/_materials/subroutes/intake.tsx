'use client';

/**
 * 出入库登记（S3 独占）—— public/app/console/pages/materials-intake.js（MI）
 *
 * 逐条保留的原生语义：
 * - MI:239-243 schema() 与 overview() 并发；只有 local-only+remoteWrites:false 或
 *   production+remoteWrites:true 才开放登记，否则 warning 且全部控件禁用。
 * - MI:88-112 方向 / 类型切换会清空定位结果与幂等键，重建借用记录候选、
 *   备用物资下拉、损耗 / 照片 / 新增物资入口的可见性与数量下限。
 * - MI:120-127 编号输入 250ms 防抖，只有目录里存在完全相同的类别码才自动定位。
 * - MI:161-180 定位：停用判定 → 与原借用记录一致性判定 → 新幂等键（D12：
 *   每次成功定位换键，提交失败后重试沿用原键，不重复扣库存）。
 * - MI:181-224 提交：七条校验顺序与文案逐字保留；confirmAction（D1）；
 *   成功后清空编号、重读 overview，回执落在左栏 status；overview 重读失败
 *   不等于登记失败，只追加 warning（MI:221）。
 * - MI:247-256 ?applicationId= 只是选择提示，必须在最新候选里重新找到才生效。
 *
 * 冻结层缺口（不改 field.tsx）：
 * - Field 没有 file/accept 入口 → 复用 S2 的 PhotoField（只 import，不修改）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactElement } from 'react';
import {
  integerInput,
  inventoryLifecycleEnabled,
  inventoryOperationAllowed,
  movementApplications,
  returnProgress,
} from '@njuredcross/shared/materials-model';
import { cn } from '@/lib/cn';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { DefinitionList } from '@/components/console/_activity/activity-bits';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { confirmAction } from '@/components/ui/overlay';
import { useAsyncRegion } from '@/components/ui/async-region';
import { movement, overview as fetchOverview, scan, schema as fetchSchema, type MaterialsSchema } from '../api';
import type { InventoryItem, MaterialsSnapshot } from '../model';
import { Receipt } from '../bits';
import { PhotoField } from '../applications/photo-field';
import { ServicesNav } from '../services-nav';
import { StockDrawerHost, openInventoryCreateDrawer } from '../stock/stock-drawers';
import {
  DIRECTION_OPTIONS,
  applicationOptions,
  assetOptions,
  balanceLine,
  createdReceipt,
  initialQuantity,
  locatedRows,
  movementCandidates,
  movementReceipt,
  reasonLabel,
  reasonOptions,
  reasonValues,
  referencePlaceholder,
  unavailableReturns,
  type Direction,
  type ReceiptData,
} from './intake-model';

const ScanIcon = CONSOLE_ICONS.scan ?? FALLBACK_ICON;
const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;
const InboxIcon = CONSOLE_ICONS.inbox ?? FALLBACK_ICON;
const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;

interface IntakeBoot {
  schema: MaterialsSchema;
  overview: MaterialsSnapshot;
}

interface NoticeData {
  tone: NoticeTone;
  title?: string;
  message: string;
}

interface StatusState {
  receipt: ReceiptData | null;
  notice: NoticeData | null;
}

type TargetState = { kind: 'item'; item: InventoryItem } | { kind: 'receipt'; receipt: ReceiptData } | null;

interface FieldErrors {
  quantity?: string;
  loss?: string;
  application?: string;
  reference?: string;
  photo?: string;
}

const EMPTY_STATUS: StatusState = { receipt: null, notice: null };
const EMPTY_ERRORS: FieldErrors = {};
const PHOTO_PATTERN = /^image\/(jpeg|png|webp)$/;
const PHOTO_MAX_BYTES = 8 * 1024 * 1024;

function messageOf(caught: unknown): string {
  return (caught as Error | null)?.message || '操作未完成，请稍后重试。';
}

function StepHead({ step, title, description }: { step: string; title: string; description: string }): ReactElement {
  return (
    <div className="mt-intake__step">
      <span className="mt-intake__step-no" aria-hidden>
        {step}
      </span>
      <div className="mt-intake__step-text">
        <h2 className="t-h3 text-ink">{title}</h2>
        <p className="t-secondary t-muted">{description}</p>
      </div>
    </div>
  );
}

export function IntakeConsole({ linkedApplicationId }: { linkedApplicationId: string | null }): ReactElement {
  const loadBoot = useCallback(async (): Promise<IntakeBoot> => {
    const [schemaPayload, overviewPayload] = await Promise.all([fetchSchema(), fetchOverview()]);
    return { schema: schemaPayload, overview: overviewPayload };
  }, []);
  const boot = useAsyncRegion<IntakeBoot>({ load: loadBoot });
  const bootData = boot.data;
  const schemaPayload = bootData?.schema;

  /* ---- 表单状态（MI:34 的闭包变量） ---- */
  const [snapshot, setSnapshot] = useState<MaterialsSnapshot | null>(null);
  const [direction, setDirection] = useState<Direction>(() => (linkedApplicationId ? 'out' : 'in'));
  const [reason, setReason] = useState<string>(() => reasonValues(linkedApplicationId ? 'out' : 'in')[0]);
  const [code, setCode] = useState('');
  const [assetCode, setAssetCode] = useState('');
  const [applicationId, setApplicationId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [loss, setLoss] = useState('0');
  const [reference, setReference] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [idemKey, setIdemKey] = useState<string | null>(null);
  const [target, setTarget] = useState<TargetState>(null);
  const [status, setStatus] = useState<StatusState>(EMPTY_STATUS);
  const [errors, setErrors] = useState<FieldErrors>(EMPTY_ERRORS);
  const [busy, setBusy] = useState(false);
  const [autoCode, setAutoCode] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(() => Boolean(linkedApplicationId));
  const [manualOpen, setManualOpen] = useState(() => !linkedApplicationId);

  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const deepLinkRef = useRef(false);
  const focusCodeRef = useRef(false);
  const codeRef = useRef<FieldHandle | null>(null);
  const quantityRef = useRef<FieldHandle | null>(null);
  const lossRef = useRef<FieldHandle | null>(null);
  const applicationRef = useRef<FieldHandle | null>(null);
  const referenceRef = useRef<FieldHandle | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  /* ---- 派生（MI:35-37、:97-111、:233） ---- */
  const applications = useMemo(() => snapshot?.applications ?? [], [snapshot]);
  const inventory = useMemo(() => snapshot?.inventory ?? [], [snapshot]);
  const returning = reason === '借用归还';
  const borrowing = reason === '借用备货';
  const candidates = useMemo(() => movementCandidates(applications, reason), [applications, reason]);
  const unavailable = useMemo(
    () => unavailableReturns(applications, candidates, returning),
    [applications, candidates, returning],
  );
  const selected = candidates.find((candidate) => candidate.id === applicationId) ?? null;
  const reasonChoices = useMemo(() => reasonOptions(direction), [direction]);
  const assetChoices = useMemo(() => assetOptions(inventory, direction), [inventory, direction]);
  const applicationChoices = useMemo(
    () => applicationOptions(candidates, unavailable, returning),
    [candidates, unavailable, returning],
  );
  const balance = balanceLine(item, quantity, direction, returning);

  const movements = schemaPayload?.capabilities?.stockMovements;
  const enabled = Boolean(
    movements &&
      ((movements.mode === 'local-only' && movements.remoteWrites === false) ||
        (movements.mode === 'production' && movements.remoteWrites === true)),
  );
  const production = movements?.mode === 'production';
  const canCreate = inventoryLifecycleEnabled({ capabilities: schemaPayload?.capabilities }, 'create');
  const locked = busy || !enabled;
  const loanVisible = returning || borrowing;
  const assetHidden = loanVisible ? !selected || Boolean(selected.assetCode || selected.requestedAssetCode) : false;
  const showCreate = direction === 'in' && !returning && canCreate;
  const quantityReadOnly = borrowing && Boolean(selected?.requestedAssetCode);
  const noCandidates = loanVisible && candidates.length === 0;

  const applicationHint = selected
    ? item
      ? `${selected.code} · ${selected.applicant} · ${selected.items} · ${selected.purpose}${
          returning ? ` · 待归还 ${returnProgress(selected).outstanding} 件` : ''
        }`
      : `${selected.applicant} · ${selected.items} · ${selected.purpose}`
    : unavailable.length
      ? `${unavailable.length} 条借出记录需先在借用台账核查，暂不能直接归还入账。`
      : '';

  /* ---- 清空与重置（MI:81-87 invalidate、:88-112 updateReason） ---- */
  const invalidate = useCallback(() => {
    setAutoCode(null);
    setAssetCode('');
    setItem(null);
    setIdemKey(null);
    setTarget(null);
    setStatus(EMPTY_STATUS);
    setErrors(EMPTY_ERRORS);
    setPhoto(null);
  }, []);

  const resetSelection = useCallback(() => {
    invalidate();
    setApplicationId('');
    setCode('');
  }, [invalidate]);

  const clearError = useCallback((name: keyof FieldErrors) => {
    setErrors((previous) => {
      if (!previous[name]) return previous;
      const next = { ...previous };
      delete next[name];
      return next;
    });
  }, []);

  // MI:232-236 updateReasonAfterLoad —— 每次拿到新快照都重建下拉并清空定位。
  useEffect(() => {
    if (!bootData) return;
    setSnapshot(bootData.overview);
    resetSelection();
  }, [bootData, resetSelection]);

  // MI:105-106 —— 类型 / 重新载入后恢复两个折叠区的默认开合。
  useEffect(() => {
    setScannerOpen(direction === 'out');
    setManualOpen(direction === 'in');
  }, [direction, reason, bootData]);

  /* ---- 定位（MI:161-180） ---- */
  const locate = useCallback(
    async (rawCode: string, applicationOverride?: string) => {
      const value = rawCode.trim();
      if (busyRef.current || !enabled || !value) return;
      invalidate();
      busyRef.current = true;
      setBusy(true);
      try {
        const scanned = await scan(value);
        if (!aliveRef.current) return;
        const found = scanned.item;
        const operation = returning ? '归还' : direction === 'in' ? '入库' : '出库';
        if (!inventoryOperationAllowed(found, operation)) throw new Error('该物资已停用，仍可处理原借用归还。');
        const currentId = applicationOverride ?? applicationId;
        const matched = candidates.find((candidate) => candidate.id === currentId) ?? null;
        if (matched && !movementApplications([matched], found, reason).length) {
          throw new Error('所选物资与原借用记录不一致，请核对类别码。');
        }
        setItem(found);
        setIdemKey(crypto.randomUUID());
        setCode(found.code);
        setAssetCode(found.code);
        setTarget({ kind: 'item', item: found });
        setQuantity(initialQuantity(matched, returning));
        setLoss('0');
        setReference('');
        quantityRef.current?.focus();
      } catch (caught) {
        if (!aliveRef.current) return;
        setItem(null);
        setTarget(null);
        setStatus({
          receipt: null,
          notice: { tone: 'error', title: '物资未定位或暂不能登记', message: messageOf(caught) },
        });
      } finally {
        busyRef.current = false;
        if (aliveRef.current) setBusy(false);
      }
    },
    [applicationId, candidates, direction, enabled, invalidate, reason, returning],
  );

  // MI:124-126 —— 250ms 防抖；编号变化即取消上一次计时。
  useEffect(() => {
    if (autoCode === null) return;
    const timer = setTimeout(() => void locate(autoCode), 250);
    return () => clearTimeout(timer);
  }, [autoCode, locate]);

  // MI:117 —— 切到出库后把焦点送进扫码输入框（折叠区已在同一次提交里展开）。
  useEffect(() => {
    if (!focusCodeRef.current || !scannerOpen || !enabled) return;
    focusCodeRef.current = false;
    codeRef.current?.focus();
  }, [enabled, scannerOpen]);

  /* ---- 选择借用记录（MI:140-152） ---- */
  const selectApplication = useCallback(
    async (nextId: string) => {
      if (busyRef.current) return;
      const matchedCode = item?.code || code.trim();
      invalidate();
      const matched = candidates.find((candidate) => candidate.id === nextId) ?? null;
      const nextCode = matched?.assetCode || matched?.requestedAssetCode || (matched ? matchedCode : '');
      setApplicationId(nextId);
      setCode(nextCode);
      setAssetCode(nextCode);
      if (nextCode) await locate(nextCode, nextId);
      else if (matched) {
        setStatus({
          receipt: null,
          notice: {
            tone: 'warning',
            message: '此历史申请未关联类别码，请扫描或输入实际出库物资的编号，并核对申请件数。',
          },
        });
      }
    },
    [candidates, code, invalidate, item, locate],
  );

  // MI:247-256 —— 深链只是提示，必须在最新候选里重新命中。
  useEffect(() => {
    if (deepLinkRef.current || !linkedApplicationId || !enabled || !bootData) return;
    deepLinkRef.current = true;
    const matched = candidates.find((candidate) => candidate.id === linkedApplicationId);
    if (!matched) {
      setStatus({
        receipt: null,
        notice: { tone: 'warning', message: '该借用记录不存在或已不处于待出库状态，请刷新借用台账后核对。' },
      });
      return;
    }
    void selectApplication(matched.id);
  }, [bootData, candidates, enabled, linkedApplicationId, selectApplication]);

  /* ---- 提交（MI:181-224） ---- */
  const submit = useCallback(async () => {
    if (busyRef.current || !enabled || !item) return;
    setErrors(EMPTY_ERRORS);
    const count = integerInput(quantity, { allowZero: returning });
    const missing = returning ? integerInput(loss, { allowZero: true }) : 0;
    if (count === null) {
      setErrors({ quantity: returning ? '请填写非负整数数量' : '请填写正整数数量' });
      quantityRef.current?.focus();
      return;
    }
    if (missing === null || (returning && count + missing === 0)) {
      setErrors({ loss: '归还与损耗须为非负整数，且不能同时为零' });
      lossRef.current?.focus();
      return;
    }
    const matched = candidates.find((candidate) => candidate.id === applicationId) ?? null;
    if (loanVisible && !matched) {
      setErrors({ application: '请选择原借用申请' });
      applicationRef.current?.focus();
      return;
    }
    if (borrowing && matched?.requestedAssetCode && count !== matched.quantity) {
      setErrors({ quantity: '出库数量须与申请件数一致' });
      return;
    }
    if (returning && matched && count + missing > returnProgress(matched).outstanding) {
      setErrors({ quantity: '归还与损耗总数超过待核销件数' });
      return;
    }
    if (direction === 'out' && count > item.quantity) {
      setErrors({ quantity: '出库数量不能超过当前库存' });
      return;
    }
    if (!reference.trim()) {
      setErrors({ reference: '请填写来源、去向或核对说明' });
      referenceRef.current?.focus();
      return;
    }
    const isReturn = returning;
    const file = borrowing ? photo : null;
    if (borrowing && (!file?.size || file.size > PHOTO_MAX_BYTES || !PHOTO_PATTERN.test(file.type))) {
      setErrors({ photo: '请上传不超过 8 MB 的 JPG、PNG 或 WebP 出库照片' });
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setStatus(EMPTY_STATUS);
    try {
      const label = reasonLabel(reason);
      const confirmed = await confirmAction({
        title: `确认${label}登记？`,
        description: `${item.name} · ${balance.text}${matched ? ` · ${matched.code} · ${matched.items}` : ''}${
          returning ? ` · 损耗 ${missing} 件` : ''
        }。${production ? '确认后将保存流水并更新库存，请核对实物。' : '仅保存在本地，不修改远端库。'}`,
        confirmLabel: '确认登记',
      });
      if (!confirmed || !aliveRef.current) return;

      const form = new FormData();
      form.append('direction', direction);
      form.append('reason', reason);
      form.append('assetCode', item.code);
      form.append('quantity', String(count));
      form.append('lossQuantity', String(missing));
      form.append('reference', reference.trim());
      form.append('idempotencyKey', idemKey ?? '');
      form.append('applicationId', matched?.id || '');
      if (file) form.append('photo', file);
      const result = await movement(form);
      if (!aliveRef.current) return;

      const name = item.name;
      const unit = item.unit;
      setCode('');
      invalidate();
      let next: MaterialsSnapshot | null = null;
      let reloadError: unknown = null;
      try {
        next = await fetchOverview();
      } catch (caught) {
        reloadError = caught;
      }
      if (!aliveRef.current) return;
      if (next) setSnapshot(next);
      resetSelection();
      setStatus({
        receipt: movementReceipt({
          result,
          reason,
          name,
          unit,
          count,
          loss: missing,
          returning: isReturn,
          selected: matched,
          production,
        }),
        notice: reloadError
          ? { tone: 'warning', message: '登记已完成，但记录列表刷新失败，请点击“刷新记录”，勿重复登记。' }
          : null,
      });
    } catch (caught) {
      if (!aliveRef.current) return;
      setStatus({
        receipt: null,
        notice: { tone: 'error', title: '登记未完成，填写内容已保留', message: messageOf(caught) },
      });
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  }, [
    applicationId,
    balance.text,
    borrowing,
    candidates,
    direction,
    enabled,
    idemKey,
    invalidate,
    item,
    loanVisible,
    loss,
    photo,
    production,
    quantity,
    reason,
    reference,
    resetSelection,
    returning,
  ]);

  /* ---- 刷新记录（MI:225-231） ---- */
  const refresh = useCallback(async () => {
    if (busyRef.current || !enabled) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const next = await fetchOverview();
      if (!aliveRef.current) return;
      setSnapshot(next);
      resetSelection();
    } catch (caught) {
      if (!aliveRef.current) return;
      setStatus({ receipt: null, notice: { tone: 'error', message: messageOf(caught) } });
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  }, [enabled, resetSelection]);

  /* ---- 新增物资并入库（MI:48-65） ---- */
  const createMaterial = useCallback(() => {
    if (busyRef.current || !enabled) return;
    invalidate();
    try {
      openInventoryCreateDrawer({
        capabilities: schemaPayload?.capabilities,
        inbound: true,
        onDone: (payload) => {
          void (async () => {
            try {
              const next = await fetchOverview();
              if (!aliveRef.current) return;
              setSnapshot(next);
              resetSelection();
              setTarget({ kind: 'receipt', receipt: createdReceipt(payload.item) });
            } catch (caught) {
              if (!aliveRef.current) return;
              setStatus({
                receipt: null,
                notice: {
                  tone: 'warning',
                  message: `新物资已入库，但目录刷新失败：${messageOf(caught)}。请刷新记录，勿重复登记。`,
                },
              });
            }
          })();
        },
      });
    } catch (caught) {
      setStatus({ receipt: null, notice: { tone: 'error', message: messageOf(caught) } });
    }
  }, [enabled, invalidate, resetSelection, schemaPayload]);

  /* ---- 输入事件 ---- */
  const onDirectionChange = useCallback(
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const next = event.target.value === 'out' ? 'out' : 'in';
      setDirection(next);
      setReason(reasonValues(next)[0]);
      setScannerOpen(next === 'out');
      setManualOpen(next === 'in');
      resetSelection();
      if (next === 'out' && enabled) focusCodeRef.current = true;
    },
    [enabled, resetSelection],
  );

  const onReasonChange = useCallback(
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setReason(event.target.value);
      resetSelection();
    },
    [resetSelection],
  );

  const onCodeInput = useCallback(
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = event.target.value;
      setCode(value);
      if (busyRef.current) return;
      invalidate();
      const trimmed = value.trim();
      setAutoCode(inventory.some((entry) => entry.code === trimmed) ? trimmed : null);
    },
    [invalidate, inventory],
  );

  const onAssetChange = useCallback(
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      if (busyRef.current) return;
      const value = event.target.value;
      invalidate();
      setCode(value);
      setAssetCode(value);
      void locate(value);
    },
    [invalidate, locate],
  );

  const onApplicationChange = useCallback(
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      clearError('application');
      void selectApplication(event.target.value);
    },
    [clearError, selectApplication],
  );

  return (
    <div className="wspad mt-intake">
      <ServicesNav active="intake" />
      <PageHead
        label="物资服务"
        title="出入库登记"
        description="选择入库或出库，关联借用记录，核对实物后更新库存与借用状态。"
        actions={
          <>
            <ButtonLink variant="secondary" href="/console/materials/returns">
              核对用户归还
            </ButtonLink>
            <Button variant="ghost" icon={RefreshIcon} disabled={locked} onClick={() => void refresh()}>
              刷新记录
            </Button>
            <ButtonLink variant="ghost" href="/console/materials">
              查看共用台账
            </ButtonLink>
          </>
        }
      />
      {boot.error ? <ErrorState title="出入库登记无法加载" error={boot.error} onRetry={boot.reload} /> : null}
      {bootData && !enabled ? (
        <Notice tone="warning">当前环境尚未开放出入库登记，请联系物资负责人。</Notice>
      ) : null}
      <div className="mt-intake__layout" aria-busy={boot.loading || busy || undefined}>
        <Panel className="mt-intake__form">
          <div className="stack-5">
            <StepHead step="01" title="选择登记业务" description="先选择入库或出库，关联借用记录后核对物资。" />
            <div className="mt-intake__grid">
              <Field
                label="登记方向"
                name="movementDirection"
                value={direction}
                options={DIRECTION_OPTIONS}
                disabled={locked}
                onInput={onDirectionChange}
              />
              <Field
                label={direction === 'in' ? '入库类型' : '出库类型'}
                name="movementReason"
                value={reason}
                options={reasonChoices}
                disabled={locked}
                onInput={onReasonChange}
              />
            </div>
            {loanVisible ? (
              <div className="stack-3">
                <Field
                  ref={applicationRef}
                  label={returning ? '选择借出中的记录' : '选择待出库记录'}
                  name="movementApplication"
                  value={applicationId}
                  options={applicationChoices}
                  required
                  disabled={locked}
                  error={errors.application ?? null}
                  onInput={onApplicationChange}
                />
                <p className="t-caption t-muted" aria-live="polite">
                  {applicationHint}
                </p>
              </div>
            ) : null}
            <details
              className="mt-intake__details"
              open={scannerOpen}
              onToggle={(event) => setScannerOpen(event.currentTarget.open)}
            >
              <summary>使用扫码枪 / 手动输入编号</summary>
              <form
                className="stack-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void locate(code);
                }}
              >
                <Field
                  ref={codeRef}
                  label="物资编号 / 类别码"
                  name="intakeCode"
                  value={code}
                  placeholder="使用扫码枪，或手动输入物资编号"
                  hint="输入完整编号后自动匹配物资，也可按回车定位。"
                  autoComplete="off"
                  disabled={locked}
                  onInput={onCodeInput}
                />
                <Button type="submit" variant="secondary" icon={ScanIcon} loading={busy && !item} disabled={locked}>
                  定位物资
                </Button>
              </form>
            </details>
            <details
              className="mt-intake__details"
              hidden={assetHidden}
              open={manualOpen}
              onToggle={(event) => setManualOpen(event.currentTarget.open)}
            >
              <summary>按名称选择物资（备用）</summary>
              <Field
                label="选择物资"
                name="movementAsset"
                searchable
                value={assetCode}
                options={[{ value: '', label: '请选择物资' }, ...assetChoices]}
                disabled={locked}
                onInput={onAssetChange}
              />
            </details>
            {showCreate ? (
              <div className="stack-2">
                <Button variant="secondary" icon={PlusIcon} disabled={locked} onClick={createMaterial}>
                  新增物资并入库
                </Button>
                <p className="t-caption t-muted">
                  目录中没有这类物资？新增资料与首次入库一次完成。已有同类物资请直接补充库存。
                </p>
              </div>
            ) : null}
            <div className="stack-3" aria-live="polite">
              {status.receipt ? <Receipt title={status.receipt.title} rows={status.receipt.rows} /> : null}
              {status.notice ? (
                <Notice tone={status.notice.tone} title={status.notice.title}>
                  {status.notice.message}
                </Notice>
              ) : null}
              {noCandidates ? (
                <Notice tone="neutral">
                  {returning
                    ? '暂无可登记归还的借出记录。历史记录缺少原物资或出库数量时，需先在借用台账核查。'
                    : '暂无待出库记录，请先完成借用审批。'}
                </Notice>
              ) : null}
            </div>
            <div className="mt-intake__tip">
              <b className="t-secondary text-ink">借用备货与归还</b>
              <p className="t-caption t-muted">
                借用出库：待出库 → 借出中，扣减库存。借用归还：实物入库后恢复库存；全部归还后结清原借用单。
              </p>
            </div>
          </div>
        </Panel>
        <Panel className="mt-intake__registration">
          <div className="stack-5">
            <StepHead step="02" title="核对与登记" description="核对物资、数量和来源 / 去向后确认。" />
            {target ? null : (
              <EmptyState
                icon={InboxIcon}
                title="选择要登记的记录"
                description="入库归还请选择借出中的记录；借用出库请选择待出库记录。"
              />
            )}
            <div className="mt-intake__target" aria-live="polite">
              {target?.kind === 'item' ? <DefinitionList items={locatedRows(target.item)} /> : null}
              {target?.kind === 'receipt' ? (
                <Receipt title={target.receipt.title} rows={target.receipt.rows} />
              ) : null}
            </div>
            {item ? (
              <div className="stack-4">
                <div className="mt-intake__grid">
                  <Field
                    ref={quantityRef}
                    label="登记数量"
                    name="intakeQuantity"
                    type="number"
                    min={returning ? 0 : 1}
                    step={1}
                    value={quantity}
                    required
                    readOnly={quantityReadOnly}
                    disabled={locked}
                    error={errors.quantity ?? null}
                    onInput={(event) => {
                      setQuantity(event.target.value);
                      clearError('quantity');
                    }}
                  />
                  {returning ? (
                    <Field
                      ref={lossRef}
                      label="损耗数量"
                      name="movementLoss"
                      type="number"
                      min={0}
                      step={1}
                      value={loss}
                      hint="只结算借用责任，不增加库存。"
                      disabled={locked}
                      error={errors.loss ?? null}
                      onInput={(event) => {
                        setLoss(event.target.value);
                        clearError('loss');
                      }}
                    />
                  ) : null}
                </div>
                <Field
                  ref={referenceRef}
                  label="来源 / 去向 / 核对说明"
                  name="intakeReference"
                  required
                  maxLength={500}
                  value={reference}
                  placeholder={referencePlaceholder(direction, returning, borrowing)}
                  disabled={locked}
                  error={errors.reference ?? null}
                  onInput={(event) => {
                    setReference(event.target.value);
                    clearError('reference');
                  }}
                />
                {borrowing ? (
                  <PhotoField
                    name="movementPhoto"
                    label="出库照片"
                    required
                    hint="上传 JPG、PNG 或 WebP，单张不超过 8 MB。"
                    file={photo}
                    error={errors.photo ?? null}
                    disabled={locked}
                    onFile={(file) => {
                      setPhoto(file);
                      clearError('photo');
                    }}
                  />
                ) : null}
                <div className="stack-3 mt-intake__foot">
                  <p
                    className={cn('mt-intake__balance', balance.error && 'mt-intake__balance--error')}
                    aria-live="polite"
                  >
                    {balance.text}
                  </p>
                  <Button
                    variant="primary"
                    loading={busy && Boolean(item)}
                    disabled={locked}
                    onClick={() => void submit()}
                  >
                    确认登记
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </Panel>
      </div>
      {boot.refreshError ? (
        <ErrorState title="出入库登记无法加载" error={boot.refreshError} onRetry={boot.reload} />
      ) : null}
      <StockDrawerHost />
    </div>
  );
}