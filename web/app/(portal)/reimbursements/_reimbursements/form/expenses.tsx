'use client';

/**
 * 支出明细 rows (native :97-147) and the rail-journey block
 * (shared/reimbursement-rail-journey.js, which is DOM-bound and therefore
 * rewritten here with the shared Field primitive rather than imported).
 *
 * 1..50 rows; 移除此项 is disabled on the last remaining row. The category
 * column and the rail block only exist under typed uploads, and a legacy claim
 * (rulesVersion 0) keeps a free-text category instead of the seven-option list.
 */
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import {
  CATEGORY_OPTIONS,
  MAX_EXPENSES,
  RAIL_CATEGORY,
  expenseName,
  railName,
  type ExpenseRow,
  type FormAction,
  type FormState,
} from './model';

export type FieldRegister = (name: string) => (handle: FieldHandle | null) => void;

const RAIL_HINT = '火车票命名为“姓名-火车票-出发站-到达站（单程/往返）-外出事宜.pdf”；外出事宜使用上方报销事由。';

interface ExpensesProps {
  state: FormState;
  typedUploads: boolean;
  dispatch: (action: FormAction) => void;
  register: FieldRegister;
}

function RailJourney({
  row,
  disabled,
  errors,
  dispatch,
  register,
}: {
  row: ExpenseRow;
  disabled: boolean;
  errors: Record<string, string>;
  dispatch: (action: FormAction) => void;
  register: FieldRegister;
}) {
  return (
    <div className="rb-form__rail" data-rail-journey={row.seq}>
      <div className="rb-form__grid rb-form__grid--thirds">
        <Field
          ref={register(railName(row, 'FromStation'))}
          label="出发站"
          name={railName(row, 'FromStation')}
          value={row.rail.fromStation}
          maxLength={50}
          placeholder="例如：南京南"
          disabled={disabled}
          error={errors[railName(row, 'FromStation')] ?? null}
          onInput={(event) => dispatch({ type: 'rail', seq: row.seq, part: 'fromStation', value: event.target.value })}
        />
        <Field
          ref={register(railName(row, 'ToStation'))}
          label="到达站"
          name={railName(row, 'ToStation')}
          value={row.rail.toStation}
          maxLength={50}
          placeholder="例如：上海虹桥"
          disabled={disabled}
          error={errors[railName(row, 'ToStation')] ?? null}
          onInput={(event) => dispatch({ type: 'rail', seq: row.seq, part: 'toStation', value: event.target.value })}
        />
        <Field
          ref={register(railName(row, 'Journey'))}
          label="行程类型"
          name={railName(row, 'Journey')}
          value={row.rail.journey}
          options={['单程', '往返']}
          searchable={false}
          disabled={disabled}
          error={errors[railName(row, 'Journey')] ?? null}
          onInput={(event) => dispatch({ type: 'rail', seq: row.seq, part: 'journey', value: event.target.value })}
        />
      </div>
      <p className="t-caption t-muted">{RAIL_HINT}</p>
    </div>
  );
}

export function Expenses({ state, typedUploads, dispatch, register }: ExpensesProps) {
  const disabled = state.busy;
  return (
    <div className="rb-form__expenses" data-slot="expense-list">
      {state.expenses.map((row, index) => (
        <div className="rb-form__expense" key={row.seq} data-expense-row={row.id}>
          <p className="t-caption t-muted rb-form__expense-index">第 {index + 1} 项</p>
          {typedUploads ? (
            <Field
              ref={register(expenseName(row, 'Category'))}
              label="报销类别"
              name={expenseName(row, 'Category')}
              required
              maxLength={50}
              value={row.category}
              placeholder="例如：办公用品、印刷费"
              {...(state.rulesVersion === 1
                ? { options: CATEGORY_OPTIONS, searchable: false }
                : {})}
              disabled={disabled}
              error={state.errors[expenseName(row, 'Category')] ?? null}
              onInput={(event) => dispatch({ type: 'expense', seq: row.seq, part: 'category', value: event.target.value })}
            />
          ) : null}
          {typedUploads && row.category === RAIL_CATEGORY ? (
            <RailJourney row={row} disabled={disabled} errors={state.errors} dispatch={dispatch} register={register} />
          ) : null}
          <div className="rb-form__grid">
            <Field
              ref={register(expenseName(row, 'Label'))}
              label="支出项目"
              name={expenseName(row, 'Label')}
              required
              maxLength={100}
              value={row.label}
              placeholder="例如：蒸汽眼罩"
              hint="合并 PDF 使用此名称。采购请按发票填写可识别的物资名称。"
              disabled={disabled}
              error={state.errors[expenseName(row, 'Label')] ?? null}
              onInput={(event) => dispatch({ type: 'expense', seq: row.seq, part: 'label', value: event.target.value })}
            />
            <Field
              ref={register(expenseName(row, 'Amount'))}
              label="金额（元）"
              name={expenseName(row, 'Amount')}
              required
              value={row.amount}
              inputMode="decimal"
              placeholder="填写发票与实际支出中的较小金额"
              hint="请填写发票价税合计与实付金额中的较小值。"
              disabled={disabled}
              error={state.errors[expenseName(row, 'Amount')] ?? null}
              onInput={(event) => dispatch({ type: 'expense', seq: row.seq, part: 'amount', value: event.target.value })}
            />
          </div>
          <Field
            ref={register(expenseName(row, 'Note'))}
            label="用途 / 备注"
            name={expenseName(row, 'Note')}
            maxLength={300}
            value={row.note}
            disabled={disabled}
            onInput={(event) => dispatch({ type: 'expense', seq: row.seq, part: 'note', value: event.target.value })}
          />
          <div className="rb-form__expense-actions">
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              disabled={disabled || state.expenses.length === 1}
              onClick={() => dispatch({ type: 'removeExpense', seq: row.seq })}
            >
              移除此项
            </Button>
          </div>
        </div>
      ))}
      <div>
        <Button
          variant="ghost"
          icon={Plus}
          disabled={disabled || state.expenses.length >= MAX_EXPENSES}
          onClick={() => dispatch({ type: 'addExpense' })}
        >
          添加支出项目
        </Button>
      </div>
    </div>
  );
}