'use client';

/**
 * 打款登记 — port of `financePaymentDialog`
 * (public/app/console/reimbursement-finance-dialogs.js:53-80). The amount must
 * equal the selected payable cents exactly, and the write is confirmed through
 * the frozen modal before it is sent with a per-drawer idempotency key.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerConfirmation, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { reimbursementAmount } from '../api';
import { financeApi, operationKey } from './finance-api';
import { financeSelection, localDate, sumCents, yuanToCents, type FinanceItem } from './model';

const NARROW_QUERY = '(max-width: 720px)';

interface PaymentGroup {
  key: string;
  activity: string;
  applicant: string;
  count: number;
  total: number;
}

export function PaymentDrawer({
  rows,
  operator,
  onOpenChange,
  onSaved,
}: {
  rows: FinanceItem[] | null;
  operator: { name?: string };
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<FinanceItem[]>(rows ?? []);
  const [amount, setAmount] = useState('');
  const [paidDate, setPaidDate] = useState(localDate);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const amountRef = useRef<FieldHandle | null>(null);
  const confirm = useDrawerConfirmation(rows !== null);
  const busyRef = useRef(false);
  const keyRef = useRef('');

  useEffect(() => {
    if (!rows) return;
    setSubject(rows);
    setAmount('');
    setPaidDate(localDate());
    setReference('');
    setNote('');
    setConfirmed(false);
    setAmountError(null);
    setFormError(null);
    busyRef.current = false;
    setBusy(false);
    keyRef.current = operationKey();
  }, [rows]);

  const guard = useDrawerDraft(controller, { readExtraState: () => confirmed, isBusy: () => busyRef.current });

  const total = sumCents(subject, 'payableCents');
  const groups = useMemo(() => {
    const buckets = new Map<string, PaymentGroup>();
    for (const row of subject) {
      const key = JSON.stringify([row.activityId, row.owner]);
      const group = buckets.get(key) ?? { key, activity: row.activity, applicant: row.applicant, count: 0, total: 0 };
      group.count += 1;
      group.total += row.payableCents ?? 0;
      buckets.set(key, group);
    }
    return [...buckets.values()];
  }, [subject]);

  const submit = async () => {
    if (busyRef.current || !subject.length) return;
    setFormError(null);
    if (!amount || yuanToCents(amount) !== total) {
      setAmountError('实际金额须与所选条目合计一致；有差额请先核对报销单的到账分配。');
      amountRef.current?.focus();
      return;
    }
    setAmountError(null);
    if (!confirmed) {
      setFormError('请先确认实际打款已完成。');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const agreed = await confirm({
        title: '确认记录已完成的打款？',
        description: `${subject.length} 项支出 · ${groups.length} 组活动与申请人 · ${reimbursementAmount(total)}`,
        confirmLabel: '确认登记',
      });
      if (!agreed) return;
      await financeApi.payItems({
        selections: subject.map(financeSelection),
        amount,
        paidDate,
        reference: reference.trim(),
        note: note.trim(),
        confirmed: true,
        idempotencyKey: keyRef.current,
      });
      guard?.markSaved();
      onSaved();
    } catch (error) {
      setFormError((error as ApiError).message || '打款登记未完成。');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={rows !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title={(rows ?? subject).length === 1 ? '逐项打款登记' : '批量打款登记'}
      eyebrow="终审财务工作台"
      className="rb-finance"
      width={820}
      footer={
        <Button variant="primary" loading={busy} onClick={submit}>
          确认登记打款
        </Button>
      }
    >
      <div className="stack-4">
        <p className="t-secondary t-muted">
          {`打款人：${operator.name || '当前登录账号'} · ${subject.length} 项 · 合计 ${reimbursementAmount(total)}`}
        </p>
        <div className="rb-finance__table-scroll table-wrap" tabIndex={0} role="region" aria-label="本次打款分组，可横向滚动查看">
          <table className="rb-finance__table">
            <thead>
              <tr>
                {['活动', '申请人', '条目数', '本次打款'].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.key}>
                  <td>{group.activity}</td>
                  <td>{group.applicant}</td>
                  <td className="rb-finance__money">{group.count}</td>
                  <td className="rb-finance__money">{reimbursementAmount(group.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="rb-finance__formgrid">
          <Field
            label="实际打款日期"
            name="financePaidDate"
            type="date"
            required
            value={paidDate}
            disabled={busy}
            onInput={(event) => setPaidDate(event.target.value)}
          />
          <Field
            ref={amountRef}
            label="实际打款总金额（元）"
            name="financePaymentAmount"
            type="number"
            min={0}
            step=".01"
            required
            hint={`所选条目应付合计 ${reimbursementAmount(total)}，请核对后填写。`}
            value={amount}
            disabled={busy}
            error={amountError}
            onInput={(event) => {
              setAmount(event.target.value);
              if (amountError) setAmountError(null);
            }}
          />
        </div>
        <Field label="打款凭证编号" name="financePaymentReference" maxLength={160} value={reference} disabled={busy} onInput={(event) => setReference(event.target.value)} />
        <Field label="备注" name="financePaymentNote" multiline rows={2} maxLength={500} value={note} disabled={busy} onInput={(event) => setNote(event.target.value)} />
        <Checkbox
          label="已核对收款人和金额，实际打款已完成"
          checked={confirmed}
          disabled={busy}
          onCheckedChange={(value) => {
            setConfirmed(value === true);
            if (value === true) setFormError(null);
          }}
        />
        <div aria-live="polite">{formError ? <Notice tone="error">{formError}</Notice> : null}</div>
      </div>
    </Surface>
  );
}