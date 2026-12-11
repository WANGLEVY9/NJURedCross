'use client';

/**
 * 材料与到账登记 — port of `fundingDialog`
 * (public/app/console/reimbursement-finance-dialogs.js:9-51). Once a batch has
 * payment records the whole form becomes read-only, exactly as native.
 */
import { useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { reimbursementAmount } from '../api';
import { financeApi } from './finance-api';
import { centsToInput, financeRowKey, localDate, yuanToCents, type FinanceBatch } from './model';

const NARROW_QUERY = '(max-width: 720px)';

interface Allocation {
  key: string;
  requestId: string;
  itemId: string;
  label: string;
  applicant: string;
  amountCents: number;
  amount: string;
  reason: string;
}

function allocationsOf(batch: FinanceBatch): Allocation[] {
  return batch.rows.flatMap((row) =>
    row.origins.map((origin) => {
      const previous = batch.funding?.allocations?.find((entry) => entry.requestId === origin.requestId && entry.itemId === origin.itemId);
      return {
        key: financeRowKey(origin),
        requestId: origin.requestId,
        itemId: origin.itemId,
        label: row.label,
        applicant: batch.selections.find((selection) => selection.requestId === origin.requestId)?.applicant ?? '',
        amountCents: origin.amountCents,
        amount: centsToInput(previous?.amountCents ?? origin.amountCents),
        reason: previous?.reason ?? '',
      };
    }),
  );
}

export function FundingDrawer({
  batch,
  onOpenChange,
  onSaved,
}: {
  batch: FinanceBatch | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<FinanceBatch | null>(batch);
  const [submittedDate, setSubmittedDate] = useState(localDate);
  const [receivedDate, setReceivedDate] = useState('');
  const [receivedAmount, setReceivedAmount] = useState('');
  const [note, setNote] = useState('');
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [dateError, setDateError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dateRef = useRef<FieldHandle | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!batch) return;
    setSubject(batch);
    setSubmittedDate(batch.funding?.submittedDate || localDate());
    setReceivedDate(batch.funding?.receivedDate || '');
    setReceivedAmount(batch.funding?.receivedCents === undefined ? '' : centsToInput(batch.funding.receivedCents));
    setNote(batch.funding?.note || '');
    setAllocations(allocationsOf(batch));
    setDateError(null);
    setFormError(null);
    busyRef.current = false;
    setBusy(false);
  }, [batch]);

  const guard = useDrawerDraft(controller, { isBusy: () => busyRef.current });
  const readOnly = Boolean(subject?.paymentProgress?.count);
  const disabled = busy || readOnly;
  const allocated = allocations.reduce((total, entry) => total + (yuanToCents(entry.amount) ?? 0), 0);

  const patch = (key: string, next: Partial<Allocation>) =>
    setAllocations((previous) => previous.map((entry) => (entry.key === key ? { ...entry, ...next } : entry)));

  const submit = async () => {
    if (busyRef.current || !subject || readOnly) return;
    setFormError(null);
    if (!submittedDate) {
      setDateError('请填写材料提交日期');
      dateRef.current?.focus();
      return;
    }
    setDateError(null);
    const hasReceived = Boolean(receivedDate || receivedAmount !== '');
    busyRef.current = true;
    setBusy(true);
    try {
      await financeApi.registerFunding(subject.id, {
        stateVersion: subject.stateVersion,
        submittedDate,
        ...(hasReceived
          ? {
              receivedDate,
              receivedAmount,
              allocations: allocations.map((entry) => ({
                requestId: entry.requestId,
                itemId: entry.itemId,
                amount: entry.amount,
                reason: entry.reason.trim(),
              })),
            }
          : {}),
        note: note.trim(),
      });
      guard?.markSaved();
      onSaved();
    } catch (error) {
      setFormError((error as ApiError).message || '到账登记未保存。');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={batch !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title={batch ? `材料与到账登记 · ${batch.activity.name}` : subject ? `材料与到账登记 · ${subject.activity.name}` : '材料与到账登记'}
      eyebrow="终审财务工作台"
      className="rb-finance"
      width={960}
      footer={
        readOnly ? null : (
          <Button variant="primary" loading={busy} onClick={submit}>
            保存登记
          </Button>
        )
      }
    >
      <div className="stack-4">
        {subject ? (
          <p className="t-secondary t-muted">{`${subject.code} · 核定 ${reimbursementAmount(subject.totalCents)}`}</p>
        ) : null}
        {readOnly ? <Notice tone="neutral">本批已有打款记录，到账金额和分配保留供查阅。</Notice> : null}
        <div className="rb-finance__formgrid">
          <Field
            ref={dateRef}
            label="材料提交日期"
            name="financeSubmittedDate"
            type="date"
            required
            value={submittedDate}
            disabled={disabled}
            error={dateError}
            onInput={(event) => {
              setSubmittedDate(event.target.value);
              if (event.target.value) setDateError(null);
            }}
          />
          <Field label="经费到账日期" name="financeReceivedDate" type="date" value={receivedDate} disabled={disabled} onInput={(event) => setReceivedDate(event.target.value)} />
          <Field
            label="实际到账金额（元）"
            name="financeReceivedAmount"
            type="number"
            min={0}
            step=".01"
            hint="尚未到账时留空；到账金额有差额时，在下方逐项分配。"
            value={receivedAmount}
            disabled={disabled}
            onInput={(event) => setReceivedAmount(event.target.value)}
          />
        </div>
        <details open className="rb-finance__allocation">
          <summary className="t-caption">逐项确认实际可支付金额及差额原因</summary>
          <div className="rb-finance__table-scroll table-wrap" tabIndex={0} role="region" aria-label="逐项到账分配，可横向滚动查看">
            <table className="rb-finance__table">
              <thead>
                <tr>
                  {['支出项目', '申请人', '核定金额', '实际可支付（元）', '差额原因'].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allocations.map((entry) => (
                  <tr key={entry.key}>
                    <td>{entry.label}</td>
                    <td>{entry.applicant}</td>
                    <td className="rb-finance__money">{reimbursementAmount(entry.amountCents)}</td>
                    <td>
                      <Field
                        label={`${entry.label}实际可支付金额`}
                        labelHidden
                        name={`allocation-${entry.key}`}
                        type="number"
                        min={0}
                        step=".01"
                        required
                        value={entry.amount}
                        disabled={disabled}
                        onInput={(event) => patch(entry.key, { amount: event.target.value })}
                      />
                    </td>
                    <td>
                      <Field
                        label={`${entry.label}差额原因`}
                        labelHidden
                        name={`allocation-reason-${entry.key}`}
                        placeholder="减少时必填原因"
                        maxLength={500}
                        value={entry.reason}
                        disabled={disabled}
                        onInput={(event) => patch(entry.key, { reason: event.target.value })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="t-secondary" role="status" aria-live="polite">
            {`逐项分配合计 ${reimbursementAmount(allocated)} · 终审核定 ${reimbursementAmount(subject?.totalCents ?? 0)}`}
          </p>
        </details>
        <Field label="登记备注" name="financeFundingNote" multiline rows={2} maxLength={500} value={note} disabled={disabled} onInput={(event) => setNote(event.target.value)} />
        <div aria-live="polite">{formError ? <Notice tone="error">{formError}</Notice> : null}</div>
      </div>
    </Surface>
  );
}