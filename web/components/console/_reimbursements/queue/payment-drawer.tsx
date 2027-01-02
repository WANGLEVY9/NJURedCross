'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerConfirmation, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { reimbursementAmount, reimbursementsApi } from '../api';
import { yuanInput, type QueueRequest } from './model';
import { DetailList } from './bits';
import { announceMaterialChange } from './sync';

const today = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());

export interface PaymentDrawerProps {
  item: QueueRequest | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

/**
 * reimbursement-payment.js — reached from the queue's 登记打款 row action.
 */
export function PaymentDrawer({ item, onOpenChange, onSaved }: PaymentDrawerProps) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<QueueRequest | null>(item);
  const [paidDate, setPaidDate] = useState(today);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dateRef = useRef<FieldHandle | null>(null);
  const checkRef = useRef<HTMLButtonElement | null>(null);
  const confirm = useDrawerConfirmation(item !== null);
  const busyRef = useRef(false);
  const draftRef = useRef({ paidDate: '', reference: '', note: '', confirmed: false });

  useEffect(() => {
    if (!item) return;
    setSubject(item);
    setPaidDate(today());
    setReference('');
    setNote('');
    setConfirmed(false);
    setDateError(null);
    setWarning(null);
    setFormError(null);
    setBusy(false);
    busyRef.current = false;
  }, [item]);

  useEffect(() => {
    draftRef.current = { paidDate, reference, note, confirmed };
  });

  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  const save = async () => {
    if (busyRef.current || !subject) return;
    setFormError(null);
    setWarning(null);
    setDateError(null);
    if (!paidDate) {
      setDateError('请选择实际打款日期');
      dateRef.current?.focus();
      return;
    }
    if (!confirmed) {
      setWarning('请先核对并确认实际打款已完成。');
      checkRef.current?.focus();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const agreed = await confirm({
        title: '确认登记已打款？',
        confirmLabel: '确认登记',
        description: `${subject.name} · ${reimbursementAmount(subject.amountCents)}。这一步记录已经完成的打款结果。`,
      });
      if (!agreed) return;
      await reimbursementsApi.registerPayment(subject.id, {
        revision: subject.revision,
        stateVersion: subject.stateVersion,
        amount: yuanInput(subject.amountCents),
        paidDate,
        reference: reference.trim(),
        note: note.trim(),
        confirmed: true,
        idempotencyKey: crypto.randomUUID(),
      });
      guard?.markSaved();
      announceMaterialChange('reimbursement-created');
      onSaved();
    } catch (error) {
      setFormError((error as ApiError)?.message || '登记未完成，请稍后重试。');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={item !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title={(item ?? subject) ? `打款结果登记 · ${(item ?? subject)?.code}` : '打款结果登记'}
      width={600}
      className="rb-queue rb-queue__payment"
      footer={
        <Button variant="primary" disabled={busy} onClick={() => void save()}>
          登记为已打款
        </Button>
      }
    >
      {subject ? (
        <div className="stack-4">
          <DetailList
            rows={[
              ['申请人', subject.name],
              ['申请编号', subject.code],
              ['复审金额', reimbursementAmount(subject.amountCents)],
            ]}
          />
          <Notice tone="neutral">请在实际打款完成后登记。此功能不会执行银行转账。</Notice>
          <Field
            ref={dateRef}
            label="实际打款日期"
            name="paymentDate"
            type="date"
            required
            value={paidDate}
            error={dateError}
            disabled={busy}
            onInput={(event) => {
              setPaidDate(event.target.value);
              setDateError(null);
            }}
          />
          <Field label="本笔打款金额（元）" name="paymentAmount" readOnly value={yuanInput(subject.amountCents)} />
          <Field
            label="打款凭证编号（选填）"
            name="paymentReference"
            maxLength={160}
            value={reference}
            disabled={busy}
            onInput={(event) => setReference(event.target.value)}
          />
          <Field
            label="登记备注（选填）"
            name="paymentNote"
            multiline
            rows={2}
            maxLength={500}
            value={note}
            disabled={busy}
            onInput={(event) => setNote(event.target.value)}
          />
          <Checkbox
            ref={checkRef}
            label="我已核对收款人和金额，确认实际打款已完成"
            name="paymentConfirmed"
            checked={confirmed}
            disabled={busy}
            onCheckedChange={(next) => {
              setConfirmed(next === true);
              setWarning(null);
            }}
          />
          <div aria-live="polite">
            {warning ? <Notice tone="warning">{warning}</Notice> : null}
            {formError ? (
              <Notice tone="error" title="登记未完成">
                {formError}
              </Notice>
            ) : null}
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}