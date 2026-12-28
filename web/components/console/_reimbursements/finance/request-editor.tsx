'use client';

/**
 * 终审修改申请信息 — port of `initialReviewEditor(request, { mode: 'final' })`
 * (public/app/console/reimbursement-initial-editor.js). The validation order,
 * the amount cross-fill and the frozen-item rule are load-bearing.
 */
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { REIMBURSEMENT_CATEGORIES } from '@njuredcross/shared/reimbursement-material-rules';
import { DefinitionList } from '@/components/console/_activity/activity-bits';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { financeApi } from './finance-api';
import { centsToInput, yuanToCents, type FinanceRequest } from './model';

const RAIL_CATEGORY = '火车票/高铁票';

export interface EditorItemValue {
  id: string;
  category: string;
  label: string;
  amount: string;
  note: string;
  fromStation: string;
  toStation: string;
  journey: string;
}

export interface EditorValue {
  activityId: string;
  activityName: string;
  campus: string;
  amount: string;
  purpose: string;
  expenseDate: string;
  voucherNote: string;
  items: EditorItemValue[];
}

export interface EditorChanges {
  activityId: string;
  activityName: string;
  campus: string;
  amount: string;
  purpose: string;
  expenseDate: string;
  voucherNote: string;
  expenseItems: Array<{
    id: string;
    category: string;
    label: string;
    amount: string;
    note: string;
    railJourney?: { fromStation: string; toStation: string; journey: string };
  }>;
}

export function initialEditorValue(request: FinanceRequest): EditorValue {
  return {
    activityId: request.activityId ?? '',
    activityName: request.activityName || request.activityNameSnapshot || '',
    campus: request.initialAssignment?.campus === '苏州' ? '苏州' : '南京',
    amount: centsToInput(request.amountCents),
    purpose: request.purpose ?? '',
    expenseDate: request.expenseDate ?? '',
    voucherNote: request.voucherNote ?? '',
    items: (request.expenseItems ?? []).map((item) => ({
      id: item.id,
      category: item.category ?? '',
      label: item.label ?? '',
      amount: centsToInput(item.amountCents),
      note: item.note ?? '',
      fromStation: item.railJourney?.fromStation ?? '',
      toStation: item.railJourney?.toStation ?? '',
      journey: item.railJourney?.journey ?? '单程',
    })),
  };
}

const railValue = (item: EditorItemValue) =>
  item.fromStation.trim() || item.toStation.trim()
    ? { fromStation: item.fromStation.trim(), toStation: item.toStation.trim(), journey: item.journey }
    : undefined;

export interface EditorHandle {
  read: () => EditorChanges | null;
}

export const RequestEditor = forwardRef<
  EditorHandle,
  { request: FinanceRequest; value: EditorValue; onChange: (next: EditorValue) => void; disabled?: boolean }
>(function RequestEditor({ request, value, onChange, disabled = false }, ref) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const handles = useRef(new Map<string, FieldHandle>());
  const catalogue = useAsyncRegion({ load: financeApi.activities });
  const activities = catalogue.data?.activities ?? [];

  const bind = (key: string) => (handle: FieldHandle | null) => {
    if (handle) handles.current.set(key, handle);
    else handles.current.delete(key);
  };

  const frozen = (id: string) => Boolean(request.financeItems?.[id]?.finalReview);
  const locked = (id: string) => disabled || frozen(id);

  const patch = (next: Partial<EditorValue>) => onChange({ ...value, ...next });
  const patchItem = (id: string, next: Partial<EditorItemValue>) =>
    onChange({ ...value, items: value.items.map((item) => (item.id === id ? { ...item, ...next } : item)) });

  const activityOptions = activities.length
    ? activities.map((activity) => ({ value: activity.id, label: `${activity.name}${activity.date ? ` · ${activity.date}` : ''}` }))
    : [{ value: value.activityId, label: request.activityName || request.activityNameSnapshot || '当前活动' }];
  if (activities.length && !activities.some((activity) => activity.id === value.activityId)) {
    activityOptions.unshift({ value: value.activityId, label: request.activityName || '原关联活动' });
  }

  /** Native: editing one item re-prices the claim; editing the claim re-prices a single item. */
  const itemAmount = (id: string, amount: string) => {
    const items = value.items.map((item) => (item.id === id ? { ...item, amount } : item));
    const cents = items.map((item) => yuanToCents(item.amount.trim()));
    const total = cents.every((entry) => Number.isSafeInteger(entry)) ? cents.reduce<number>((sum, entry) => sum + (entry ?? 0), 0) : null;
    onChange({ ...value, items, amount: total === null ? '' : centsToInput(total) });
  };

  const claimAmount = (amount: string) => {
    onChange({
      ...value,
      amount,
      items: value.items.length === 1 ? value.items.map((item) => ({ ...item, amount })) : value.items,
    });
  };

  const pickActivity = (activityId: string) => {
    const selected = activities.find((activity) => activity.id === activityId);
    if (!selected) {
      patch({ activityId });
      return;
    }
    onChange({
      ...value,
      activityId,
      activityName: selected.name,
      expenseDate: selected.date || value.expenseDate,
      campus: selected.campus === '苏州' ? '苏州' : '南京',
    });
  };

  useImperativeHandle(
    ref,
    () => ({
      read() {
        const next: Record<string, string> = {};
        let first: string | null = null;
        const fail = (key: string, message: string) => {
          next[key] = message;
          first ||= key;
        };
        const required: Array<[string, string]> = [
          ['activity', value.activityId],
          ['activityName', value.activityName],
          ['campus', value.campus],
          ['expenseDate', value.expenseDate],
          ['amount', value.amount],
          ['purpose', value.purpose],
        ];
        for (const [key, entry] of required) if (!entry.trim()) fail(key, '请填写此项');
        for (const item of value.items) {
          if (!item.label.trim()) fail(`label-${item.id}`, '请填写此项');
          if (!item.amount.trim()) fail(`amount-${item.id}`, '请填写此项');
        }
        const amounts: Array<[string, string]> = [['amount', value.amount], ...value.items.map((item) => [`amount-${item.id}`, item.amount] as [string, string])];
        for (const [key, entry] of amounts) {
          const cents = yuanToCents(entry.trim());
          if (!Number.isSafeInteger(cents) || (cents ?? 0) < 1) fail(key, '请输入大于零的金额，最多两位小数');
        }
        for (const item of value.items) {
          if (item.category !== RAIL_CATEGORY) continue;
          const original = request.expenseItems.find((entry) => entry.id === item.id);
          const mandatory = Boolean(original?.railJourney) || original?.category !== RAIL_CATEGORY;
          const stations = [item.fromStation.trim(), item.toStation.trim()];
          if (!mandatory && !stations[0] && !stations[1]) continue;
          if (!stations[0]) fail(`from-${item.id}`, '请填写此项');
          if (!stations[1]) fail(`to-${item.id}`, '请填写此项');
          if (!item.journey.trim()) fail(`journey-${item.id}`, '请填写此项');
          if (stations[0] && stations[0] === stations[1]) fail(`to-${item.id}`, '出发站与到达站不能相同');
        }
        const total = value.items.reduce((sum, item) => sum + (yuanToCents(item.amount.trim()) ?? 0), 0);
        if (!first && total !== yuanToCents(value.amount.trim())) fail('amount', '报销金额须等于逐项金额合计');
        setErrors(next);
        if (first) {
          handles.current.get(first)?.focus();
          return null;
        }
        return {
          activityId: value.activityId,
          activityName: value.activityName.trim(),
          campus: value.campus,
          amount: value.amount.trim(),
          purpose: value.purpose.trim(),
          expenseDate: value.expenseDate,
          voucherNote: value.voucherNote.trim(),
          expenseItems: value.items.map((item) => ({
            id: item.id,
            category: item.category.trim(),
            ...(item.category === RAIL_CATEGORY && railValue(item) ? { railJourney: railValue(item) } : {}),
            label: item.label.trim(),
            amount: item.amount.trim(),
            note: item.note.trim(),
          })),
        };
      },
    }),
    [value, request],
  );

  const error = (key: string) => errors[key] ?? null;
  const clear = (key: string) => {
    if (errors[key]) setErrors((previous) => ({ ...previous, [key]: '' }));
  };

  return (
    <section className="stack-4 rb-finance__editor">
      <DefinitionList
        items={[
          ['申请编号', request.code],
          ['申请人', request.name],
          ['材料版本', `第 ${request.revision} 版`],
          ['初审人', request.initialAssignment?.name || '当前初审人'],
          ['当前状态', '待复审'],
        ]}
      />
      <Field
        ref={bind('activityName')}
        label="活动名称"
        name="financeEditActivityName"
        required
        maxLength={100}
        value={value.activityName}
        disabled={disabled}
        error={error('activityName')}
        onInput={(event) => {
          clear('activityName');
          patch({ activityName: event.target.value });
        }}
      />
      <Field
        ref={bind('activity')}
        label="关联活动"
        name="financeEditActivity"
        searchable
        options={activityOptions}
        value={value.activityId}
        disabled={disabled}
        error={error('activity')}
        onInput={(event) => {
          clear('activity');
          pickActivity(event.target.value);
        }}
      />
      {catalogue.error ? <Notice tone="warning">活动目录暂未读取成功，请重新打开后核对关联活动。</Notice> : null}
      <div className="rb-finance__formgrid">
        <Field
          ref={bind('campus')}
          label="活动举办校区"
          name="financeEditCampus"
          options={['南京', '苏州']}
          value={value.campus}
          disabled={disabled}
          error={error('campus')}
          onInput={(event) => {
            clear('campus');
            patch({ campus: event.target.value });
          }}
        />
        <Field
          ref={bind('expenseDate')}
          label="活动日期"
          name="financeEditDate"
          type="date"
          required
          value={value.expenseDate}
          disabled={disabled}
          error={error('expenseDate')}
          onInput={(event) => {
            clear('expenseDate');
            patch({ expenseDate: event.target.value });
          }}
        />
      </div>
      <Field
        ref={bind('amount')}
        label="报销金额（元）"
        name="financeEditAmount"
        required
        inputMode="decimal"
        value={value.amount}
        disabled={disabled}
        error={error('amount')}
        onInput={(event) => {
          clear('amount');
          claimAmount(event.target.value);
        }}
      />
      <Field
        ref={bind('purpose')}
        label="事由"
        name="financeEditPurpose"
        multiline
        rows={2}
        required
        maxLength={500}
        value={value.purpose}
        disabled={disabled}
        error={error('purpose')}
        onInput={(event) => {
          clear('purpose');
          patch({ purpose: event.target.value });
        }}
      />
      <section className="stack-3">
        <h3 className="t-h4">物品名称及用途</h3>
        {value.items.map((item, index) => (
          <div className="stack-3 rb-finance__expense" key={item.id}>
            <p className="t-caption t-muted">{`第 ${index + 1} 项`}</p>
            <Field
              ref={bind(`category-${item.id}`)}
              label="报销类别"
              name={`financeEditCategory-${item.id}`}
              maxLength={50}
              options={request.materialRulesVersion === 1 ? [...REIMBURSEMENT_CATEGORIES] : null}
              value={item.category}
              disabled={locked(item.id)}
              error={error(`category-${item.id}`)}
              onInput={(event) => patchItem(item.id, { category: event.target.value })}
            />
            {item.category === RAIL_CATEGORY ? (
              <div className="stack-2">
                <div className="rb-finance__formgrid">
                  <Field
                    ref={bind(`from-${item.id}`)}
                    label="出发站"
                    name={`financeEditFrom-${item.id}`}
                    maxLength={50}
                    placeholder="例如：南京南"
                    value={item.fromStation}
                    disabled={locked(item.id)}
                    error={error(`from-${item.id}`)}
                    onInput={(event) => {
                      clear(`from-${item.id}`);
                      patchItem(item.id, { fromStation: event.target.value });
                    }}
                  />
                  <Field
                    ref={bind(`to-${item.id}`)}
                    label="到达站"
                    name={`financeEditTo-${item.id}`}
                    maxLength={50}
                    placeholder="例如：上海虹桥"
                    value={item.toStation}
                    disabled={locked(item.id)}
                    error={error(`to-${item.id}`)}
                    onInput={(event) => {
                      clear(`to-${item.id}`);
                      patchItem(item.id, { toStation: event.target.value });
                    }}
                  />
                  <Field
                    ref={bind(`journey-${item.id}`)}
                    label="行程类型"
                    name={`financeEditJourney-${item.id}`}
                    options={['单程', '往返']}
                    value={item.journey}
                    disabled={locked(item.id)}
                    error={error(`journey-${item.id}`)}
                    onInput={(event) => patchItem(item.id, { journey: event.target.value })}
                  />
                </div>
                <p className="t-caption t-muted">火车票命名为“姓名-火车票-出发站-到达站（单程/往返）-外出事宜.pdf”；外出事宜使用上方报销事由。</p>
              </div>
            ) : null}
            <Field
              ref={bind(`label-${item.id}`)}
              label="物品名称"
              name={`financeEditLabel-${item.id}`}
              required
              maxLength={100}
              hint="合并 PDF 使用此名称。采购请按发票核对物资名称。"
              value={item.label}
              disabled={locked(item.id)}
              error={error(`label-${item.id}`)}
              onInput={(event) => {
                clear(`label-${item.id}`);
                patchItem(item.id, { label: event.target.value });
              }}
            />
            <Field
              ref={bind(`amount-${item.id}`)}
              label="金额（元）"
              name={`financeEditItemAmount-${item.id}`}
              required
              inputMode="decimal"
              hint="请核对发票价税合计与实付金额中的较小值。"
              value={item.amount}
              disabled={locked(item.id)}
              error={error(`amount-${item.id}`)}
              onInput={(event) => {
                clear(`amount-${item.id}`);
                itemAmount(item.id, event.target.value);
              }}
            />
            <Field
              label="用途"
              name={`financeEditNote-${item.id}`}
              maxLength={300}
              value={item.note}
              disabled={locked(item.id)}
              onInput={(event) => patchItem(item.id, { note: event.target.value })}
            />
          </div>
        ))}
      </section>
      <Field
        label="特殊情况说明"
        name="financeEditSpecial"
        multiline
        rows={1}
        maxLength={1000}
        value={value.voucherNote}
        disabled={disabled}
        onInput={(event) => patch({ voucherNote: event.target.value })}
      />
      <p className="t-caption t-muted">保存后需重新生成并核对终审材料；已终审条目保持锁定，原件内容不变。</p>
    </section>
  );
});