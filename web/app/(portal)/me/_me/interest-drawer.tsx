'use client';

/**
 * 修改生日资料 — port of `openInterestEditDrawer` (me-birthday.js:57-87).
 * Birthday branch only: the legacy branch renders enrollments read-only.
 *
 * `bindBirthdayMonthDay` drives native <select> DOM and is deliberately not
 * forwarded by @njuredcross/shared/warmth-options, so the same rule is expressed
 * declaratively here: rebuilding the day options clamps the previous day to the
 * new month's length (warmth-options.js:68).
 */
import { useEffect, useRef, useState } from 'react';
import {
  BIRTHDAY_CALENDAR_HINT,
  BIRTHDAY_CALENDAR_OPTIONS,
  BIRTHDAY_CAMPUS_CHOICES,
  birthdayDayOptions,
  birthdayMonthOptions,
} from '@njuredcross/shared/warmth-options';
import { ApiError } from '@/lib/api';
import { shellIcon } from '@/components/shell/icons';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Drawer, Sheet, protectDrawerDraft, type DraftGuard, type OverlayController } from '@/components/ui/overlay';
import { blessingErrorFeedback, type BlessingFeedbackSink } from '@/components/portal/blessing-letter';
import { text, updateWarmthInterest, type EnrollmentRow } from './me-data';
import { useNarrow } from './use-narrow';

const CheckIcon = shellIcon('check');

function clampDay(previous: string, month: string, calendar: string): string {
  const total = birthdayDayOptions(month, calendar).length;
  return String(Math.min(Number(previous) || 1, total)).padStart(2, '0');
}

export interface InterestDrawerProps {
  item: EnrollmentRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void | Promise<void>;
  push: BlessingFeedbackSink;
}

export function InterestDrawer({ item, open, onOpenChange, onDone, push }: InterestDrawerProps) {
  const narrow = useNarrow();
  const [month, setMonth] = useState('01');
  const [day, setDay] = useState('01');
  const [calendar, setCalendar] = useState('solar');
  const [campus, setCampus] = useState('');
  const [campusError, setCampusError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const campusRef = useRef<FieldHandle>(null);
  const [controller, setController] = useState<OverlayController | null>(null);
  const guardRef = useRef<DraftGuard | null>(null);

  useEffect(() => {
    if (!open || !item) return;
    const [seedMonth = '01', seedDay = '01'] = String(item.birthdayMonthDay || '01-01').split('-');
    const seedCalendar = item.birthdayCalendar || 'solar';
    setMonth(seedMonth);
    setCalendar(seedCalendar);
    setDay(clampDay(seedDay, seedMonth, seedCalendar));
    setCampus(item.campus || '');
    setCampusError(null);
  }, [open, item]);

  useEffect(() => {
    if (!controller || !open) {
      guardRef.current?.release();
      guardRef.current = null;
      return;
    }
    guardRef.current = protectDrawerDraft(controller, { isBusy: () => busyRef.current });
    return () => {
      guardRef.current?.release();
      guardRef.current = null;
    };
  }, [controller, open]);

  const submit = async () => {
    if (!item || busyRef.current) return;
    setCampusError(null);
    if (!campus) {
      setCampusError('请选择校区');
      campusRef.current?.focus();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await updateWarmthInterest(item.id, {
        birthdayMonthDay: `${month}-${day}`,
        birthdayCalendar: calendar,
        campus,
      });
      push({ tone: 'success', title: '已更新生日资料', message: text(payload.message) });
      guardRef.current?.markSaved();
      // canLeave() refuses while busy, so clear it before closing.
      busyRef.current = false;
      setBusy(false);
      onOpenChange(false);
      void onDone();
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      if (error instanceof ApiError && error.status === 400) {
        setCampusError(error.message);
        return;
      }
      const feedback = blessingErrorFeedback(error, '修改失败');
      if (feedback) push(feedback);
    }
  };

  const Overlay = narrow ? Sheet : Drawer;
  const dayOptions = birthdayDayOptions(month, calendar);

  return (
    <Overlay
      open={open && Boolean(item)}
      eyebrow="生日祝福"
      title="修改生日资料"
      description="修改后仍保持当前报名状态，不会产生重复报名。"
      width={480}
      onOpenChange={onOpenChange}
      onController={setController}
      footer={
        <>
          <Button variant="ghost" onClick={() => void controller?.close()}>取消</Button>
          <Button variant="primary" icon={CheckIcon} loading={busy} onClick={() => void submit()}>保存修改</Button>
        </>
      }
    >
      <div className="stack-4">
        <Field
          label="生日历法"
          name="birthdayCalendar"
          options={[...BIRTHDAY_CALENDAR_OPTIONS]}
          value={calendar}
          hint={BIRTHDAY_CALENDAR_HINT}
          onInput={(event) => {
            const next = event.target.value;
            setCalendar(next);
            setDay((previous) => clampDay(previous, month, next));
          }}
        />
        <div className="formgrid">
          <Field
            label="生日（月）"
            name="birthdayMonth"
            required
            options={birthdayMonthOptions(calendar)}
            value={month}
            onInput={(event) => {
              const next = event.target.value;
              setMonth(next);
              setDay((previous) => clampDay(previous, next, calendar));
            }}
          />
          <Field
            label="生日（日）"
            name="birthdayDay"
            required
            options={dayOptions}
            value={day}
            onInput={(event) => setDay(event.target.value)}
          />
        </div>
        <Field
          ref={campusRef}
          label="校区"
          name="campus"
          required
          options={[...BIRTHDAY_CAMPUS_CHOICES]}
          value={campus}
          error={campusError}
          onInput={(event) => setCampus(event.target.value)}
        />
      </div>
    </Overlay>
  );
}