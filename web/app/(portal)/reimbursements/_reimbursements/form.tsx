'use client';

/**
 * 财务报销申请表单 — the write half of
 * public/app/portal/pages/reimbursements.js (REIMBURSEMENTS_SPEC §6).
 *
 * Mounted by view.tsx inside `.rb-form-region`; the frozen props contract is
 * `ReimbursementFormProps` (../model.ts). Everything in-panel — validation,
 * upload limits, submit progress and the uncertain-outcome read-back — is owned
 * here. The page-level live region, the receipt, the supplement state and every
 * navigation stay with the view.
 *
 * State lives in one reducer (form/model.ts) so the campus → category → activity
 * cascade resolves atomically, exactly like native's chained render functions.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Edit, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SectionHead } from '@/components/ui/panel';
import { getSessionState, onSessionChange } from '@/lib/api';
import { useReducedMotion } from '@/lib/motion';
import { deriveBoot, supplementHint, type ReimbursementFormProps } from './model';
import { loadMine } from './data';
import { Expenses, type FieldRegister } from './form/expenses';
import { Materials } from './form/materials';
import { runSubmit } from './form/submit';
import {
  FIELD,
  REQUIREMENTS_FOOTER,
  UPLOAD_INTRO,
  UPLOAD_INTRO_LEGACY,
  blankForm,
  cascade,
  formReducer,
  hasSharedBill,
  originalActivityOf,
  requirementHint,
  requirementTypes,
  rulesOf,
  totalAmount,
} from './form/model';

const CAMPUS_OPTIONS = [
  { value: '', label: '请选择活动校区' },
  { value: '南京', label: '南京' },
  { value: '苏州', label: '苏州' },
];
const MEETING_OPTIONS = [
  { value: 'no', label: '否' },
  { value: 'yes', label: '是，需附会议邀请函' },
];
const SINGLE_ORDER_LABEL = '本申请只对应一笔订单（可包含多项物品）；多笔订单将分次提交';
const EXPENSE_INTRO = '一笔申请对应一笔订单，可包含多项物品；合计按明细自动计算。';

/** Extra hook the frozen contract lacks: the view's own 我的报销 refresh. */
export interface ReimbursementFormExtra {
  onUncertainSubmit?: () => void;
}

export function ReimbursementForm({
  config,
  activities,
  supplement,
  onSubmitted,
  onCancelSupplement,
  onUncertainSubmit,
}: ReimbursementFormProps & ReimbursementFormExtra) {
  const pathname = usePathname();
  // Mounted at both /reimbursements and /materials/reimburse; submit and upload
  // telemetry must name the route the user is actually on.
  const route = pathname || '/reimbursements';
  const boot = useMemo(() => deriveBoot(config, activities), [config, activities]);
  const { typedUploads, retainOnServer, supportingFormats, activityGrouping: grouping } = boot;
  const reduced = useReducedMotion();
  const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';

  const [session, setSession] = useState(() => getSessionState());
  useEffect(() => onSessionChange(setSession), []);
  const realName = session.user?.realName;
  const sessionName = typeof realName === 'string' ? realName : '';
  // 本地预览不提供 localPreview，所以本地是只读（spec §6.1）。
  // 只读的前提是会话真的给出了姓名：预览会话没有 realName（生产 server.js:4340 有），
  // 锁住一个空的必填项会让整份申请永远无法提交。
  const nameReadOnly = session.user?.localPreview !== true && Boolean(sessionName);

  const [state, dispatch] = useReducer(formReducer, sessionName, blankForm);
  const fields = useRef(new Map<string, FieldHandle>());
  const nameTouched = useRef(false);
  const appliedSupplement = useRef<string | null | undefined>(undefined);
  const feedbackRef = useRef<HTMLDivElement | null>(null);

  const register = useCallback<FieldRegister>(
    (name) => (handle) => {
      if (handle) fields.current.set(name, handle);
      else fields.current.delete(name);
    },
    [],
  );
  const focusField = useCallback((name: string) => {
    fields.current.get(name)?.focus();
  }, []);

  /* Supplement prefill / cancel (native :340-357, :258-265). Keyed on the claim
     identity so a session refresh never wipes a half-filled form. */
  useEffect(() => {
    const key = supplement ? `${supplement.id}:${supplement.revision}` : null;
    if (appliedSupplement.current === key) return;
    appliedSupplement.current = key;
    nameTouched.current = false;
    if (supplement) dispatch({ type: 'supplement', request: supplement, activities, grouping, name: sessionName });
    else dispatch({ type: 'reset', name: sessionName });
  }, [supplement, activities, grouping, sessionName]);

  useEffect(() => {
    if (nameTouched.current || supplement || !sessionName) return;
    dispatch({ type: 'field', name: FIELD.name, value: sessionName });
  }, [sessionName, supplement]);

  useEffect(() => {
    if (!state.scrollFeedback) return;
    feedbackRef.current?.scrollIntoView({ behavior, block: 'nearest' });
    dispatch({ type: 'scrolled' });
  }, [state.scrollFeedback, behavior]);

  const view = useMemo(() => cascade(state, activities, grouping), [state, activities, grouping]);
  const original = originalActivityOf(supplement, activities);
  const rules = rulesOf(state, typedUploads);
  const rulesActive = Boolean(rules.materialRulesVersion);
  const requirements = requirementTypes(state.expenses, state.meeting === 'yes');
  const sharedVisible = typedUploads && hasSharedBill(state.files);
  const amount = totalAmount(state.expenses);
  const submitDisabled = state.busy || !state.files.length || !activities.length;

  const submit = useCallback(async () => {
    await runSubmit({
      state,
      typedUploads,
      retainOnServer,
      grouping,
      route,
      sessionName,
      dispatch,
      focusField,
      onSubmitted,
      onUncertain: onUncertainSubmit,
      readMine: loadMine,
    });
  }, [state, typedUploads, retainOnServer, grouping, route, sessionName, focusField, onSubmitted, onUncertainSubmit]);

  const textField = (name: string) => (event: { target: { value: string } }) => {
    if (name === FIELD.name) nameTouched.current = true;
    dispatch({ type: 'field', name, value: event.target.value });
  };

  return (
    <div className="rb-form" data-reimbursement-form-ready="true" data-rules-version={state.rulesVersion}>
      {supplement ? (
        <div className="rb-form__supplement" data-slot="supplement-banner">
          <Notice tone="info" icon={Edit}>
            {supplementHint(supplement)}
          </Notice>
        </div>
      ) : null}

      <section className="rb-form__section">
        <SectionHead label="01" title="申请信息" description="填写申请人与本次报销事由。" />
        {grouping ? (
          <div className="rb-form__grid">
            <Field
              ref={register(FIELD.campus)}
              label="活动校区"
              name={FIELD.campus}
              required
              value={state.campus}
              options={CAMPUS_OPTIONS}
              searchable={false}
              disabled={state.busy}
              error={state.errors[FIELD.campus] ?? null}
              onInput={(event) => dispatch({ type: 'campus', value: event.target.value, activities, grouping })}
            />
            <Field
              ref={register(FIELD.category)}
              label="活动类别"
              name={FIELD.category}
              required
              value={state.activityCategory}
              options={view.categoryOptions}
              searchable={false}
              disabled={state.busy || !state.campus}
              error={state.errors[FIELD.category] ?? null}
              onInput={(event) => dispatch({ type: 'category', value: event.target.value, activities, grouping })}
            />
          </div>
        ) : null}
        <Field
          ref={register(FIELD.activity)}
          label="关联活动"
          name={FIELD.activity}
          required
          searchable
          value={state.activityId}
          options={view.activityOptions}
          disabled={state.busy || !view.visible.length}
          error={state.errors[FIELD.activity] ?? null}
          onInput={(event) => dispatch({ type: 'activity', value: event.target.value, activities, grouping })}
        />
        <p className="t-caption t-muted" aria-live="polite" data-slot="activity-extras">
          {original
            ? '仅可新选近 30 天内的活动；补充材料时可保留原申请活动。'
            : '仅可选择近 30 天内的活动，超过期限的活动不显示，也无法搜索。'}
        </p>
        <div className="rb-form__grid">
          <Field
            ref={register(FIELD.name)}
            label="申请人姓名"
            name={FIELD.name}
            required
            maxLength={50}
            value={state.name}
            readOnly={nameReadOnly}
            disabled={state.busy}
            error={state.errors[FIELD.name] ?? null}
            onInput={textField(FIELD.name)}
          />
          <Field
            ref={register(FIELD.date)}
            label="活动日期"
            name={FIELD.date}
            type="date"
            required
            value={state.expenseDate}
            hint="选择活动后默认带出活动日期，可按实际活动日期调整。"
            disabled={state.busy}
            error={state.errors[FIELD.date] ?? null}
            onInput={(event) => dispatch({ type: 'date', value: event.target.value })}
          />
        </div>
        <Field
          ref={register(FIELD.purpose)}
          label="报销事由"
          name={FIELD.purpose}
          multiline
          rows={2}
          required
          maxLength={500}
          value={state.purpose}
          disabled={state.busy}
          error={state.errors[FIELD.purpose] ?? null}
          onInput={textField(FIELD.purpose)}
        />

        <SectionHead title="支出明细" description={EXPENSE_INTRO} />
        <Expenses state={state} typedUploads={typedUploads} dispatch={dispatch} register={register} />
        <Field
          ref={register(FIELD.amount)}
          label="报销金额（元）"
          name={FIELD.amount}
          required
          readOnly
          inputMode="decimal"
          value={amount}
          placeholder="例如 128.50"
          disabled={state.busy}
          error={state.errors[FIELD.amount] ?? null}
        />
        {rulesActive ? (
          <>
            <Field
              ref={register(FIELD.meeting)}
              label="是否参加会议"
              name={FIELD.meeting}
              value={state.meeting}
              options={MEETING_OPTIONS}
              searchable={false}
              disabled={state.busy}
              onInput={(event) => dispatch({ type: 'meeting', value: event.target.value })}
            />
            <Checkbox
              name="reimbursementSingleOrder"
              label={SINGLE_ORDER_LABEL}
              checked={state.singleOrder}
              disabled={state.busy}
              onCheckedChange={(checked) => dispatch({ type: 'singleOrder', value: checked === true })}
            />
            {sharedVisible ? (
              <Field
                ref={register(FIELD.shared)}
                label="本订单分摊的实付金额（元）"
                name={FIELD.shared}
                value={state.sharedPayment}
                inputMode="decimal"
                hint="仅填写当前订单金额，并在特殊情况说明注明共用账单关系。"
                disabled={state.busy}
                error={state.errors[FIELD.shared] ?? null}
                onInput={textField(FIELD.shared)}
              />
            ) : null}
            <Field
              ref={register(FIELD.voucher)}
              label="特殊情况说明"
              name={FIELD.voucher}
              multiline
              rows={1}
              maxLength={1000}
              value={state.voucherNote}
              placeholder="如有特殊情况，请在此说明"
              disabled={state.busy}
              onInput={textField(FIELD.voucher)}
            />
          </>
        ) : null}
      </section>

      <section className="rb-form__section rb-form__uploads">
        <SectionHead label="02" title="上传材料" description={typedUploads ? UPLOAD_INTRO : UPLOAD_INTRO_LEGACY} />
        {rulesActive ? (
          <div className="rb-form__requirements" aria-live="polite" data-slot="requirements">
            <b className="t-secondary">
              {requirements.length ? `本申请需提供：${requirements.join('、')}` : '先选择报销类别，再按要求上传材料。'}
            </b>
            {requirements.map((type) => (
              <p className="t-caption t-muted" key={type}>
                {type}：{requirementHint(type)}
              </p>
            ))}
            <p className="t-caption t-muted">{REQUIREMENTS_FOOTER}</p>
          </div>
        ) : null}
        <Materials
          state={state}
          typedUploads={typedUploads}
          supportingFormats={supportingFormats}
          dispatch={dispatch}
          register={register}
        />
        {state.warning ? (
          <div aria-live="polite" data-slot="upload-warning">
            <Notice tone="warning">{state.warning}</Notice>
          </div>
        ) : null}
        <div className="rb-form__feedback" role="alert" ref={feedbackRef} hidden={!state.feedback} data-slot="submit-feedback">
          {state.feedback ? (
            <Notice tone={state.feedback.tone} title={state.feedback.title}>
              {state.feedback.message}
            </Notice>
          ) : null}
        </div>
        {state.readBack ? (
          <div aria-live="polite" data-slot="submit-readback" data-readback={state.readBack.state}>
            <Notice tone={state.readBack.state === 'failed' ? 'warning' : 'info'}>{state.readBack.message}</Notice>
          </div>
        ) : null}
      </section>

      <footer className="rb-form__foot">
        <p className="t-secondary t-muted" aria-live="polite" data-slot="submit-hint">
          {state.hint}
        </p>
        <div className="rb-form__actions">
          {supplement ? (
            <Button variant="ghost" icon={X} disabled={state.busy} onClick={onCancelSupplement} data-slot="cancel-supplement">
              取消补充
            </Button>
          ) : null}
          <Button
            variant="primary"
            loading={state.busy}
            disabled={submitDisabled}
            onClick={() => void submit()}
            data-slot="submit"
            data-registering={state.registering ? 'true' : 'false'}
          >
            {supplement ? '提交补充材料' : '提交审核申请'}
          </Button>
        </div>
      </footer>
    </div>
  );
}