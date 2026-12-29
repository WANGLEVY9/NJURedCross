'use client';

/**
 * 物资借用 (`/materials/borrow`) — port of public/app/portal/pages/materials-borrow.js.
 *
 * No route guard: main.js:148 registers a plain portalPage loader — not even
 * wrapped in `materialsRoute`, which is itself the identity function
 * (main.js:82). There is no materials feature flag.
 * The page is a full-width inline form (native `.formpage`), NOT a drawer: no
 * overlay, no draft guard and no URL query state are introduced, because native
 * takes no `context`, reads no query parameter and never calls patchQuery.
 *
 * Boot order is load-bearing and preserved:
 *   loadCatalog()  — public, runs even for an anonymous visitor (:241)
 *     → empty catalog short-circuits with 暂无可用物资 (:225)
 *     → buildForm() — anonymous gets loginRequiredPanel and issues NO eligibility
 *       request (:75-78); a signed-in visitor gets 正在核验借用资格 → eligibility
 *       → ineligible panel (:89-95) or the form (:105-143).
 *
 * Deliberate deviations, all with an accepted in-repo precedent:
 *  - a 401 mid-page does not `leaveTo('/login')`. `request()` already clears the
 *    session and `onSessionChange` flips this page to its signed-out face, exactly
 *    as tasks-view.tsx:18-21 documents. Same outcome, no full document load.
 *  - native's inline error notices + 重试 / 重新核验 buttons become the frozen
 *    ErrorState, whose retry label is the frozen 重新加载.
 *  - the empty catalog uses the frozen EmptyState instead of an info notice; the
 *    copy is split verbatim across its title and description.
 *  - `shake` targets the field wrapper (`[data-slot="field"]`), the React
 *    equivalent of native shaking the whole field node.
 */
import { Letterhead } from '@/components/portal/service-letterhead';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { usePathname } from 'next/navigation';
import { todayISO } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { shellIcon } from '@/components/shell/icons';
import { announceMaterialChange } from '@/components/console/_reimbursements/queue/sync';
import { PortalLoginPanel, usePortalSession } from '@/components/portal/session-gate';
import { ApiError, type ErrorLike } from '@/lib/api';
import { shake, useReducedMotion } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import { BackToPlaza, CopyCode, FormSection, LoadingNotice, MaterialFeedbackRegion, MaterialReceipt, type MaterialFeedback } from './bits';
import { MaterialServiceNav } from './service-nav';
import { EMPTY_CATALOG, loadCatalog, loadEligibility, submitBorrow, type BorrowEligibility, type BorrowRequest, type CatalogItem } from './borrow-data';
import {
  EMPTY_BORROW_VALUES,
  borrowCycle,
  catalogOptions,
  firstInvalid,
  liveQuantityError,
  profileText,
  stockHintText,
  validateBorrow,
  type BorrowErrors,
  type BorrowFieldName,
  type BorrowValues,
} from './borrow-model';

const ShieldIcon = shellIcon('shield');
const CheckIcon = shellIcon('check');
const PlusIcon = shellIcon('plus');
const RefreshIcon = shellIcon('refresh');
const UserIcon = shellIcon('user');
const FileIcon = shellIcon('file');
const MailIcon = shellIcon('mail');
const BoxIcon = shellIcon('box');

const INTRO = '先查库存，再选借还日期。马甲可自动审批，其他物资由管理员审核。';
const CONSENT_LABEL = '我已阅读并承担借用与归还责任';
const CONSENT_DESCRIPTION =
  '借出时需现场拍照留痕，归还时需核对数量与完好情况。若出现缺失或损坏，需说明情况并配合后续处理。请按约定时间归还。';
const ELIGIBILITY_RULE = '资格依据个人主页的“部门”：红会成员均可申请，普通志愿者（含苏州志愿者）除外。';
const LOGIN_HINT = '借用与归还责任需要绑定到明确的申请人，审批结果也会回到你的账号。';

type FieldInput = ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>;

export function BorrowView() {
  const pathname = usePathname();
  const route = pathname || '/materials/borrow';
  const reduced = useReducedMotion();
  const { session, authenticated, ready } = usePortalSession();
  // Lazy initializer: the clock is read once per mount, never during a re-render
  // (same shape as service-records.tsx:884).
  const [today] = useState(todayISO);

  const [feedback, setFeedback] = useState<MaterialFeedback | null>(null);
  const push = useCallback((next: MaterialFeedback) => setFeedback(next), []);
  const dismiss = useCallback(() => setFeedback(null), []);

  const [values, setValues] = useState<BorrowValues>(() => ({
    ...EMPTY_BORROW_VALUES,
    plannedBorrowDate: today,
    plannedReturnDate: today,
  }));
  const [errors, setErrors] = useState<BorrowErrors>({});
  const [consent, setConsent] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<BorrowRequest | null>(null);
  const [operationKey, setOperationKey] = useState(() => crypto.randomUUID());

  const materialRef = useRef<FieldHandle>(null);
  const quantityRef = useRef<FieldHandle>(null);
  const purposeRef = useRef<FieldHandle>(null);
  const nameRef = useRef<FieldHandle>(null);
  const studentIdRef = useRef<FieldHandle>(null);
  const emailRef = useRef<FieldHandle>(null);
  const borrowDateRef = useRef<FieldHandle>(null);
  const returnDateRef = useRef<FieldHandle>(null);
  const consentBoxRef = useRef<HTMLDivElement | null>(null);
  const receiptRef = useRef<HTMLDivElement>(null);
  const submitErrorRef = useRef<HTMLDivElement | null>(null);

  const catalog = useAsyncRegion<CatalogItem[]>({ load: loadCatalog });
  const eligibility = useAsyncRegion<BorrowEligibility>({ load: loadEligibility, lazy: true });
  const reloadCatalog = catalog.reload;
  const reloadEligibility = eligibility.reload;
  const catalogData = catalog.data;
  const items = catalogData ?? EMPTY_CATALOG;
  const qualification = eligibility.data;
  const eligible = qualification?.eligible === true && qualification.status === 'eligible';
  const selected = items.find((item) => item.id === values.materialId) ?? null;
  const quantity = Number(values.quantity);
  const validQuantity = selected && Number.isSafeInteger(quantity) && quantity > 0 && quantity <= selected.remaining;
  const earliestReturn = values.plannedBorrowDate > today ? values.plannedBorrowDate : today;
  const datesValid = values.plannedBorrowDate >= today && values.plannedReturnDate >= earliestReturn;
  const user = session.user;
  const identityReadOnly = user?.localPreview !== true;

  // buildForm() runs after every successful catalog load, and only for a signed-in
  // visitor with a non-empty catalog (:71-79, :226).
  useEffect(() => {
    if (!authenticated || !catalogData?.length) return;
    void reloadEligibility();
  }, [authenticated, catalogData, reloadEligibility]);

  // :99-103 — prefill only into empty inputs, so a local-preview edit survives.
  useEffect(() => {
    if (!eligible || !user) return;
    setValues((previous) => ({
      ...previous,
      name: previous.name || profileText(user.realName),
      studentId: previous.studentId || profileText(user.studentId),
      email: previous.email || profileText(user.email),
    }));
  }, [eligible, user]);

  useEffect(() => {
    if (!receipt) return;
    receiptRef.current?.focus({ preventScroll: true });
    receiptRef.current?.scrollIntoView({ block: 'nearest' });
  }, [receipt]);

  useEffect(() => {
    if (!submitError) return;
    submitErrorRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  }, [submitError, reduced]);

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);

  const setField = useCallback((name: keyof BorrowValues, value: string) => {
    setValues((previous) => ({
      ...previous,
      [name]: value,
      ...(name === 'plannedBorrowDate' && previous.plannedReturnDate < value
        ? { plannedReturnDate: value }
        : {}),
    }));
    setErrors((previous) => ({
      ...previous, [name]: undefined,
      ...(name === 'plannedBorrowDate' ? { plannedReturnDate: undefined } : {}),
    }));
  }, []);

  const onMaterialChange = useCallback(
    (event: FieldInput) => {
      const next = event.target.value;
      const item = items.find((entry) => entry.id === next) ?? null;
      setValues((previous) => ({ ...previous, materialId: next }));
      setErrors((previous) => ({
        ...previous,
        materialId: undefined,
        quantity: liveQuantityError(item, values.quantity) ?? undefined,
      }));
    },
    [items, values.quantity],
  );

  const onQuantityInput = useCallback(
    (event: FieldInput) => {
      const next = event.target.value;
      setValues((previous) => ({ ...previous, quantity: next }));
      setErrors((previous) => ({ ...previous, quantity: liveQuantityError(selected, next) ?? undefined }));
    },
    [selected],
  );

  const borrowAgain = useCallback(() => {
    setReceipt(null);
    setSubmitError(null);
    setErrors({});
    // :105-113 rebuilds the material and quantity controls; the identity, purpose
    // and date controls are module-level and keep their values.
    setValues((previous) => ({ ...previous, materialId: '', quantity: '1' }));
    void reloadCatalog();
  }, [reloadCatalog]);

  const submit = useCallback(async () => {
    // :147 — only eligibility and the busy button gate the handler. An empty
    // material selection must reach validateBorrow so 请选择要借用的物资 is shown
    // and shaken, exactly as native does.
    if (!eligible) return;
    setSubmitError(null);
    const nextErrors = validateBorrow(values, selected, today);
    setErrors(nextErrors);
    const invalid = firstInvalid(nextErrors);
    if (invalid) {
      const handles: Record<BorrowFieldName, FieldHandle | null> = {
        materialId: materialRef.current,
        quantity: quantityRef.current,
        purpose: purposeRef.current,
        name: nameRef.current,
        studentId: studentIdRef.current,
        email: emailRef.current,
        plannedBorrowDate: borrowDateRef.current,
        plannedReturnDate: returnDateRef.current,
      };
      const handle = handles[invalid];
      shake(handle?.control?.closest<HTMLElement>('[data-slot="field"]') ?? handle?.control ?? null);
      handle?.focus();
      return;
    }
    if (!consent) {
      consentBoxRef.current?.querySelector<HTMLElement>('[role=checkbox],input[type=checkbox]')?.focus();
      shake(consentBoxRef.current);
      push({ tone: 'warning', title: '需要你的确认', message: '请先确认借用与归还责任条款。' });
      return;
    }
    // Past validation a selection always exists; this only narrows the type.
    if (!selected) return;
    const quantity = Number(values.quantity);
    try {
      const payload = await submitBorrow({
        name: values.name.trim(),
        studentId: values.studentId.trim(),
        email: values.email.trim(),
        items: `${selected.name} ${quantity} ${selected.unit}`,
        materialId: selected.id,
        assetCode: selected.assetCode,
        idempotencyKey: operationKey,
        quantity,
        purpose: values.purpose.trim(),
        plannedBorrowDate: values.plannedBorrowDate,
        plannedReturnDate: values.plannedReturnDate,
        consent: true,
      });
      push({ tone: 'success', title: '申请已提交', message: payload.message || '' });
      announceMaterialChange();
      setOperationKey(crypto.randomUUID());
      setReceipt(payload.request);
    } catch (error) {
      const failure = error as ErrorLike;
      // redirectIfAuthError: the session flip already swaps in the signed-out face.
      if (failure?.isAuth) return;
      if (error instanceof ApiError && error.status === 403) {
        push({ tone: 'warning', title: '申请未提交', message: error.message });
        await reloadEligibility();
        return;
      }
      setSubmitError(failure?.message || '申请未完成，请保留原内容后重试。');
      if (error instanceof ApiError && (error.status === 400 || error.isRateLimited)) {
        push({ tone: 'warning', title: '申请未提交', message: failure?.message || '' });
        return;
      }
      // reportError(error, '申请未提交') — core/toast.js:141-147.
      push({
        tone: 'error',
        title: failure?.isOffline ? '网络连接中断' : '申请未提交',
        message: failure?.message || '请稍后重试，或联系平台管理员。',
      });
    }
  }, [eligible, selected, values, today, consent, operationKey, push, reloadEligibility]);

  const catalogFailure = catalog.refreshError ?? catalog.error;
  const eligibilityFailure = eligibility.refreshError ?? eligibility.error;
  const automatic = receipt?.approvalMode === 'automatic';

  return (
    <div className="view msub-page shell-container" data-reduced={reduced ? 'true' : undefined}>
      <div className="msub-formpage">
        <MaterialServiceNav active="loan" />
        <header className="msub-head stack-3 letter-title">
          <Letterhead service="/materials/borrow" />
          <BackToPlaza />
          <div className="msub-head__eyebrow">
            <p className="t-label msub-head__label">物资广场 · 借用</p>
            <Badge tone="accent" icon={ShieldIcon}>
              借用登记
            </Badge>
          </div>
          <h1 className="t-h1 msub-head__title">申请借用红十字会物资</h1>
          <p className="msub-prose">{INTRO}</p>
        </header>

        <div className="stack-6 msub-slot">
          {catalog.loading && !catalog.loaded ? <LoadingNotice text="正在加载物资目录，请稍候。" label="正在加载物资目录" /> : null}

          {catalogFailure ? (
            <ErrorState
              title={catalog.loaded ? '物资目录更新暂未完成，正在显示此前目录' : '物资目录未加载'}
              error={catalogFailure}
              onRetry={() => void reloadCatalog()}
            />
          ) : null}

          {catalog.loaded && !items.length && !catalog.loading ? (
            <EmptyState icon={BoxIcon} title="暂无可用物资" description="请联系物资管理员。" />
          ) : null}

          {catalog.loaded && items.length ? (
            !ready ? (
              <div className="stack-4" role="status" aria-label="正在校验登录状态">
                <SkeletonBlock className="msub-skeleton" />
              </div>
            ) : !authenticated ? (
              <PortalLoginPanel what="物资借用申请" hint={LOGIN_HINT} />
            ) : receipt ? (
              <div className="stack-6 borrow-receipt" role="region" aria-label="借用申请结果" ref={receiptRef} tabIndex={-1}>
                <MaterialReceipt
                  title={automatic ? '马甲借用已自动通过' : '借用申请已进入审批队列'}
                  rows={[
                    ['申请编号', receipt.code],
                    ['借用物资', receipt.items],
                    ['当前状态', receipt.statusLabel || receipt.status],
                    ['借用周期', borrowCycle(receipt)],
                  ]}
                />
                <div className="msub-actions msub-actions--wrap">
                  <CopyCode value={receipt.code} label="复制申请编号" onFeedback={push} />
                  <span className="t-caption">
                    {automatic ? '无需等待人工审批，请联系物资管理员安排备货与领取。' : '请等待物资管理员审核，并核对领取安排。'}
                  </span>
                </div>
                <Notice tone="neutral">出库会拍照留痕，归还照片可选填，管理员核对实物后入账。请按约定时间归还。</Notice>
                <div className="msub-actions">
                  <ButtonLink href="/materials" variant="secondary">
                    返回物资广场
                  </ButtonLink>
                  <Button variant="ghost" icon={PlusIcon} onClick={borrowAgain}>
                    再借一批
                  </Button>
                </div>
              </div>
            ) : (
              <div className="stack-6">
                {eligibility.loading && !eligibility.loaded ? (
                  <LoadingNotice text="正在核验借用资格，请稍候。" label="正在核验借用资格" />
                ) : null}

                {eligibilityFailure ? (
                  <ErrorState
                    title={eligibility.loaded ? '借用资格更新暂未完成' : '借用资格核验失败'}
                    error={eligibilityFailure}
                    onRetry={() => void reloadEligibility()}
                  />
                ) : null}

                {qualification && !eligible && !eligibility.loading ? (
                  <Panel>
                    <div className="stack-4">
                      <Notice tone="warning" title="暂不能申请借用">
                        {qualification.message || '尚未核验借用资格，请联系管理员核对。'}
                      </Notice>
                      <p className="t-caption t-muted">{ELIGIBILITY_RULE}</p>
                      {qualification.department ? <p className="t-caption t-muted">{`当前部门：${qualification.department}`}</p> : null}
                      <div>
                        <Button variant="secondary" icon={RefreshIcon} onClick={() => void reloadEligibility()}>
                          重新核验
                        </Button>
                      </div>
                    </div>
                  </Panel>
                ) : null}

                {eligible ? (
                  <div className="stack-6">
                    <FormSection title="借什么">
                      <Field
                        ref={materialRef}
                        label="物资种类"
                        name="materialId"
                        required
                        searchable
                        options={catalogOptions(items)}
                        value={values.materialId}
                        onInput={onMaterialChange}
                        error={errors.materialId ?? null}
                      />
                      <Field
                        ref={quantityRef}
                        label="借用数量"
                        name="quantity"
                        type="number"
                        required
                        min={1}
                        step={1}
                        max={selected ? selected.remaining : null}
                        value={values.quantity}
                        onInput={onQuantityInput}
                        error={errors.quantity ?? null}
                      />
                      <p className="borrow-stock t-caption" data-stock={selected ? (selected.remaining > 0 ? 'available' : 'empty') : undefined} role="status">
                        {stockHintText(selected)}
                      </p>
                    </FormSection>

                    <FormSection title="借用信息">
                      <div className="msub-formgrid">
                        <Field
                          ref={borrowDateRef}
                          label="拟借用日期"
                          name="plannedBorrowDate"
                          type="date"
                          required
                          min={today}
                          value={values.plannedBorrowDate}
                          onInput={(event) => setField('plannedBorrowDate', event.target.value)}
                          error={errors.plannedBorrowDate ?? null}
                        />
                        <Field
                          ref={returnDateRef}
                          label="拟归还日期"
                          name="plannedReturnDate"
                          type="date"
                          required
                          min={earliestReturn}
                          value={values.plannedReturnDate}
                          onInput={(event) => setField('plannedReturnDate', event.target.value)}
                          error={errors.plannedReturnDate ?? null}
                        />
                      </div>
                      <Field
                        ref={purposeRef}
                        label="借用用途"
                        name="purpose"
                        required
                        placeholder="例如：仙林校区无偿献血宣传日现场服务"
                        value={values.purpose}
                        onInput={(event) => setField('purpose', event.target.value)}
                        error={errors.purpose ?? null}
                      />
                    </FormSection>

                    <FormSection title="谁来借用" description="联系方式仅用于审批与提醒，不会公开展示。">
                      <div className="msub-formgrid">
                        <Field
                          ref={nameRef}
                          label="姓名"
                          name="name"
                          required
                          icon={UserIcon}
                          placeholder="与校园卡一致"
                          readOnly={identityReadOnly}
                          value={values.name}
                          onInput={(event) => setField('name', event.target.value)}
                          error={errors.name ?? null}
                        />
                        <Field
                          ref={studentIdRef}
                          label="学号"
                          name="studentId"
                          required
                          icon={FileIcon}
                          placeholder="用于核对借用责任人"
                          readOnly={identityReadOnly}
                          value={values.studentId}
                          onInput={(event) => setField('studentId', event.target.value)}
                          error={errors.studentId ?? null}
                        />
                      </div>
                      <Field
                        ref={emailRef}
                        label="校内邮箱"
                        name="email"
                        type="email"
                        required
                        icon={MailIcon}
                        placeholder="your_id@smail.nju.edu.cn"
                        hint="填写可联系到你的邮箱。"
                        readOnly={identityReadOnly}
                        value={values.email}
                        onInput={(event) => setField('email', event.target.value)}
                        error={errors.email ?? null}
                      />
                    </FormSection>

                    <FormSection title="责任确认">
                      {selected ? (
                        <div className="borrow-summary" aria-label="本次借用" role="group">
                          <strong>{selected.name} · {validQuantity ? quantity + ' ' + selected.unit : '请核对数量'}</strong>
                          <span>{datesValid ? values.plannedBorrowDate + ' 至 ' + values.plannedReturnDate : '请核对借还日期'}</span>
                          <span>{[selected.location, selected.approvalMode === 'automatic' ? '自动审批' : '管理员审批'].filter(Boolean).join(' · ')}</span>
                        </div>
                      ) : null}
                      <div ref={consentBoxRef}>
                        <Checkbox
                          label={CONSENT_LABEL}
                          description={CONSENT_DESCRIPTION}
                          checked={consent}
                          onCheckedChange={(next) => setConsent(next === true)}
                        />
                      </div>
                    </FormSection>

                    <div role="alert" ref={submitErrorRef}>
                      {submitError ? <Notice tone="error">{submitError}</Notice> : null}
                    </div>
                    <div className="msub-actions">
                      <span className="spacer" />
                      <Button variant="primary" icon={CheckIcon} onClick={submit}>
                        提交借用申请
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            )
          ) : null}
        </div>
      </div>
      <MaterialFeedbackRegion feedback={feedback} onDismiss={dismiss} />
    </div>
  );
}
