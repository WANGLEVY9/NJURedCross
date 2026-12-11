'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { REIMBURSEMENT_CATEGORIES } from '@njuredcross/shared/reimbursement-material-rules';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { reimbursementsApi } from '../api';
import { evidenceAmountCents } from '@njuredcross/shared/reimbursement-cross-checks';
import { yuanInput, type QueueRequest } from './model';
import { DetailList } from './bits';

const RAIL_CATEGORY = '火车票/高铁票';
const JOURNEYS = ['单程', '往返'];

export interface EditorExpense {
  id: string;
  category: string;
  label: string;
  amount: string;
  note: string;
  railJourney?: { fromStation: string; toStation: string; journey: string };
}

export interface EditorValues {
  activityId: string;
  activityName: string;
  campus: string;
  amount: string;
  purpose: string;
  expenseDate: string;
  voucherNote: string;
  expenseItems: EditorExpense[];
}

export interface InitialEditorHandle {
  read: () => EditorValues | null;
}

interface CatalogueEntry {
  id: string;
  name: string;
  date?: string;
  campus?: string;
}

function initialValues(item: QueueRequest): EditorValues {
  return {
    activityId: item.activityId || '',
    activityName: item.activityName || item.activityNameSnapshot || '',
    campus: item.initialAssignment?.campus === '苏州' ? '苏州' : '南京',
    amount: yuanInput(item.amountCents),
    purpose: item.purpose,
    expenseDate: item.expenseDate || '',
    voucherNote: item.voucherNote || '',
    expenseItems: (item.expenseItems || []).map((row) => ({
      id: row.id,
      category: row.category || '',
      label: row.label || '',
      amount: yuanInput(row.amountCents),
      note: row.note || '',
      ...(row.railJourney
        ? {
            railJourney: {
              fromStation: row.railJourney.fromStation || '',
              toStation: row.railJourney.toStation || '',
              journey: row.railJourney.journey || '单程',
            },
          }
        : {}),
    })),
  };
}

const sumCents = (rows: EditorExpense[]): number | null => {
  const amounts = rows.map((row) => evidenceAmountCents(row.amount.trim()));
  return amounts.every(Number.isSafeInteger) ? amounts.reduce<number>((total, value) => total + (value ?? 0), 0) : null;
};

/** reimbursement-initial-editor.js — the v3 initial-review editor. */
export const InitialEditor = forwardRef<InitialEditorHandle, { item: QueueRequest; disabled: boolean; onChange: (values: EditorValues) => void }>(
  function InitialEditor({ item, disabled, onChange }, ref) {
    const [values, setValues] = useState<EditorValues>(() => initialValues(item));
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [catalogue, setCatalogue] = useState<CatalogueEntry[]>([]);
    const [catalogueFailed, setCatalogueFailed] = useState(false);
    const handles = useRef(new Map<string, FieldHandle | null>());
    const valuesRef = useRef(values);
    useEffect(() => {
      valuesRef.current = values;
    });

    useEffect(() => {
      let live = true;
      reimbursementsApi
        .activities()
        .then((payload) => {
          if (live) setCatalogue((payload.activities || []) as unknown as CatalogueEntry[]);
        })
        .catch(() => {
          if (live) setCatalogueFailed(true);
        });
      return () => {
        live = false;
      };
    }, []);

    const bind = useCallback(
      (name: string) => (node: FieldHandle | null) => {
        handles.current.set(name, node);
      },
      [],
    );

    const emit = useCallback(
      (next: EditorValues) => {
        valuesRef.current = next;
        setValues(next);
        onChange(next);
      },
      [onChange],
    );

    const patch = (change: Partial<EditorValues>) => emit({ ...valuesRef.current, ...change });

    const patchExpense = (index: number, change: Partial<EditorExpense>) => {
      const rows = valuesRef.current.expenseItems.map((row, position) => (position === index ? { ...row, ...change } : row));
      emit({ ...valuesRef.current, expenseItems: rows });
    };

    const clearError = (name: string) => setErrors((previous) => (previous[name] ? { ...previous, [name]: '' } : previous));

    const onItemAmount = (index: number, amount: string) => {
      const rows = valuesRef.current.expenseItems.map((row, position) => (position === index ? { ...row, amount } : row));
      const total = sumCents(rows);
      emit({ ...valuesRef.current, expenseItems: rows, amount: total === null ? '' : (total / 100).toFixed(2) });
    };

    const onTotalAmount = (amount: string) => {
      const rows = valuesRef.current.expenseItems;
      emit({ ...valuesRef.current, amount, expenseItems: rows.length === 1 ? [{ ...rows[0], amount }] : rows });
    };

    const onActivity = (activityId: string) => {
      const selected = catalogue.find((entry) => entry.id === activityId);
      const next = { ...valuesRef.current, activityId };
      if (selected) {
        next.activityName = selected.name;
        if (selected.date) next.expenseDate = selected.date;
        next.campus = selected.campus === '苏州' ? '苏州' : '南京';
      }
      emit(next);
    };

    const read = useCallback((): EditorValues | null => {
      const current = valuesRef.current;
      const next: Record<string, string> = {};
      const failures: string[] = [];
      const fail = (name: string, message: string) => {
        next[name] = message;
        failures.push(name);
      };
      const required: [string, string][] = [
        ['initialActivity', current.activityId],
        ['initialActivityName', current.activityName],
        ['initialCampus', current.campus],
        ['initialActivityDate', current.expenseDate],
        ['initialAmount', current.amount],
        ['initialPurpose', current.purpose],
      ];
      for (const [name, value] of required) if (!value.trim()) fail(name, '请填写此项');
      current.expenseItems.forEach((row, index) => {
        if (!row.label.trim()) fail(`initialItemName${index}`, '请填写此项');
        if (!row.amount.trim()) fail(`initialItemAmount${index}`, '请填写此项');
      });
      const amounts: [string, string][] = [['initialAmount', current.amount], ...current.expenseItems.map((row, index) => [`initialItemAmount${index}`, row.amount] as [string, string])];
      for (const [name, value] of amounts) {
        const cents = evidenceAmountCents(value.trim());
        if (!Number.isSafeInteger(cents) || (cents ?? 0) < 1) fail(name, '请输入大于零的金额，最多两位小数');
      }
      current.expenseItems.forEach((row, index) => {
        if (row.category !== RAIL_CATEGORY) return;
        const original = item.expenseItems[index];
        const requiredRail = Boolean(original?.railJourney) || original?.category !== RAIL_CATEGORY;
        const rail = row.railJourney || { fromStation: '', toStation: '', journey: '单程' };
        const prefix = `initialRail${index}`;
        if (!requiredRail && !rail.fromStation.trim() && !rail.toStation.trim()) return;
        for (const [suffix, value] of [
          ['FromStation', rail.fromStation],
          ['ToStation', rail.toStation],
          ['Journey', rail.journey],
        ] as [string, string][]) {
          if (!value.trim()) fail(`${prefix}${suffix}`, '请填写此项');
        }
        if (!next[`${prefix}ToStation`] && rail.fromStation.trim() && rail.fromStation.trim() === rail.toStation.trim()) {
          fail(`${prefix}ToStation`, '出发站与到达站不能相同');
        }
      });
      const total = evidenceAmountCents(current.amount);
      const sum = sumCents(current.expenseItems);
      if (!failures.length && total !== null && sum !== null && sum !== total) fail('initialAmount', '报销金额须等于逐项金额合计');
      setErrors(next);
      const invalid = failures[0];
      if (invalid) {
        handles.current.get(invalid)?.focus();
        return null;
      }
      return {
        ...current,
        activityName: current.activityName.trim(),
        amount: current.amount.trim(),
        purpose: current.purpose.trim(),
        voucherNote: current.voucherNote.trim(),
        expenseItems: current.expenseItems.map((row) => {
          const rail = row.railJourney;
          const journey =
            row.category === RAIL_CATEGORY && rail && (rail.fromStation.trim() || rail.toStation.trim())
              ? { railJourney: { fromStation: rail.fromStation.trim(), toStation: rail.toStation.trim(), journey: rail.journey } }
              : {};
          return { id: row.id, category: row.category.trim(), label: row.label.trim(), amount: row.amount.trim(), note: row.note.trim(), ...journey };
        }),
      };
    }, [item.expenseItems]);

    useImperativeHandle(ref, () => ({ read }), [read]);

    const activityOptions = [
      ...(catalogue.some((entry) => entry.id === item.activityId) || !item.activityId
        ? []
        : [{ value: item.activityId, label: item.activityName || '原关联活动' }]),
      ...catalogue.map((entry) => ({ value: entry.id, label: `${entry.name}${entry.date ? ` · ${entry.date}` : ''}` })),
    ];
    const locked = (index: number) => Boolean(item.financeItems?.[values.expenseItems[index]?.id]?.finalReview);
    const off = (index?: number) => disabled || (index === undefined ? false : locked(index));

    return (
      <section className="stack-4 rb-queue__editor">
        <DetailList
          rows={[
            ['申请编号', item.code],
            ['申请人', item.name],
            ['材料版本', `第 ${item.revision} 版`],
            ['初审人', item.initialAssignment?.name || '当前初审人'],
            ['通过后状态', '待复审'],
          ]}
        />
        <Field
          ref={bind('initialActivityName')}
          label="活动名称"
          name="initialActivityName"
          required
          maxLength={100}
          value={values.activityName}
          error={errors.initialActivityName || null}
          disabled={off()}
          onInput={(event) => {
            clearError('initialActivityName');
            patch({ activityName: event.target.value });
          }}
        />
        <Field
          ref={bind('initialActivity')}
          label="关联活动"
          name="initialActivity"
          searchable
          options={activityOptions.length ? activityOptions : [{ value: item.activityId || '', label: item.activityName || item.activityNameSnapshot || '当前活动' }]}
          value={values.activityId}
          error={errors.initialActivity || null}
          disabled={off()}
          onInput={(event) => {
            clearError('initialActivity');
            onActivity(event.target.value);
          }}
        />
        <div aria-live="polite">
          {catalogueFailed ? <Notice tone="warning">活动目录暂未读取成功，请重新打开后核对关联活动。</Notice> : null}
        </div>
        <Field
          ref={bind('initialCampus')}
          label="活动举办校区"
          name="initialCampus"
          options={['南京', '苏州']}
          value={values.campus}
          error={errors.initialCampus || null}
          disabled={off()}
          onInput={(event) => {
            clearError('initialCampus');
            patch({ campus: event.target.value });
          }}
        />
        <Field
          ref={bind('initialActivityDate')}
          label="活动日期"
          name="initialActivityDate"
          type="date"
          required
          value={values.expenseDate}
          error={errors.initialActivityDate || null}
          disabled={off()}
          onInput={(event) => {
            clearError('initialActivityDate');
            patch({ expenseDate: event.target.value });
          }}
        />
        <Field
          ref={bind('initialAmount')}
          label="报销金额（元）"
          name="initialAmount"
          required
          inputMode="decimal"
          value={values.amount}
          error={errors.initialAmount || null}
          disabled={off()}
          onInput={(event) => {
            clearError('initialAmount');
            onTotalAmount(event.target.value);
          }}
        />
        <Field
          ref={bind('initialPurpose')}
          label="事由"
          name="initialPurpose"
          required
          multiline
          rows={2}
          maxLength={500}
          value={values.purpose}
          error={errors.initialPurpose || null}
          disabled={off()}
          onInput={(event) => {
            clearError('initialPurpose');
            patch({ purpose: event.target.value });
          }}
        />
        <section className="stack-3">
          <h3 className="t-h4 text-ink">物品名称及用途</h3>
          {values.expenseItems.map((row, index) => {
            const rail = row.railJourney || { fromStation: '', toStation: '', journey: '单程' };
            const prefix = `initialRail${index}`;
            const setRail = (change: Partial<typeof rail>) => patchExpense(index, { railJourney: { ...rail, ...change } });
            return (
              <div className="stack-3 rb-queue__expense" key={row.id}>
                <p className="t-caption t-muted">{`第 ${index + 1} 项`}</p>
                <Field
                  ref={bind(`initialItemCategory${index}`)}
                  label="报销类别"
                  name={`initialItemCategory${index}`}
                  maxLength={50}
                  {...(item.materialRulesVersion === 1 ? { options: [...REIMBURSEMENT_CATEGORIES] } : {})}
                  value={row.category}
                  disabled={off(index)}
                  onInput={(event) => patchExpense(index, { category: event.target.value })}
                />
                {row.category === RAIL_CATEGORY ? (
                  <div className="stack-2">
                    <div className="rb-queue__rail">
                      <Field
                        ref={bind(`${prefix}FromStation`)}
                        label="出发站"
                        name={`${prefix}FromStation`}
                        maxLength={50}
                        placeholder="例如：南京南"
                        value={rail.fromStation}
                        error={errors[`${prefix}FromStation`] || null}
                        disabled={off(index)}
                        onInput={(event) => {
                          clearError(`${prefix}FromStation`);
                          setRail({ fromStation: event.target.value });
                        }}
                      />
                      <Field
                        ref={bind(`${prefix}ToStation`)}
                        label="到达站"
                        name={`${prefix}ToStation`}
                        maxLength={50}
                        placeholder="例如：上海虹桥"
                        value={rail.toStation}
                        error={errors[`${prefix}ToStation`] || null}
                        disabled={off(index)}
                        onInput={(event) => {
                          clearError(`${prefix}ToStation`);
                          setRail({ toStation: event.target.value });
                        }}
                      />
                      <Field
                        ref={bind(`${prefix}Journey`)}
                        label="行程类型"
                        name={`${prefix}Journey`}
                        options={JOURNEYS}
                        value={rail.journey}
                        error={errors[`${prefix}Journey`] || null}
                        disabled={off(index)}
                        onInput={(event) => {
                          clearError(`${prefix}Journey`);
                          setRail({ journey: event.target.value });
                        }}
                      />
                    </div>
                    <p className="t-caption t-muted">
                      火车票命名为“姓名-火车票-出发站-到达站（单程/往返）-外出事宜.pdf”；外出事宜使用上方报销事由。
                    </p>
                  </div>
                ) : null}
                <Field
                  ref={bind(`initialItemName${index}`)}
                  label="物品名称"
                  name={`initialItemName${index}`}
                  required
                  maxLength={100}
                  hint="合并 PDF 使用此名称。采购请按发票核对物资名称。"
                  value={row.label}
                  error={errors[`initialItemName${index}`] || null}
                  disabled={off(index)}
                  onInput={(event) => {
                    clearError(`initialItemName${index}`);
                    patchExpense(index, { label: event.target.value });
                  }}
                />
                <Field
                  ref={bind(`initialItemAmount${index}`)}
                  label="金额（元）"
                  name={`initialItemAmount${index}`}
                  required
                  inputMode="decimal"
                  hint="请核对发票价税合计与实付金额中的较小值。"
                  value={row.amount}
                  error={errors[`initialItemAmount${index}`] || null}
                  disabled={off(index)}
                  onInput={(event) => {
                    clearError(`initialItemAmount${index}`);
                    onItemAmount(index, event.target.value);
                  }}
                />
                <Field
                  ref={bind(`initialItemUse${index}`)}
                  label="用途"
                  name={`initialItemUse${index}`}
                  maxLength={300}
                  value={row.note}
                  disabled={off(index)}
                  onInput={(event) => patchExpense(index, { note: event.target.value })}
                />
              </div>
            );
          })}
        </section>
        <Field
          ref={bind('initialSpecialNote')}
          label="特殊情况说明"
          name="initialSpecialNote"
          multiline
          rows={1}
          maxLength={1000}
          value={values.voucherNote}
          disabled={off()}
          onInput={(event) => patch({ voucherNote: event.target.value })}
        />
        <p className="t-caption t-muted">修改将在初审通过时保存，并送复审。</p>
      </section>
    );
  },
);