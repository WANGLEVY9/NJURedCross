'use client';

/**
 * 加入生日祝福 — warmth-birthday.js:48-208, birthday branch only.
 *
 * §12 rulings applied:
 *   Q2  the payload omits `nickname`; no nickname control is rendered. 学号 and
 *       联系邮箱 come from the account and are read-only.
 *   Q5  native's morning branch of openJoinDrawer is unreachable from this page
 *       (morning entries always leave for /morning), so it is not ported.
 *   Q8  busy is `aria-disabled`, never `disabled` — the async Button owns that.
 *   Q23 `birthdayLabel(payloadBody)` with `traditional` defaulting to true.
 *
 * `bindBirthdayMonthDay` is deliberately not forwarded by the shared package, so
 * the month/day/calendar coupling is declarative state: keep the previous day
 * when it still exists, otherwise clamp to the month's last day (solar Feb 29,
 * lunar always 30).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BIRTHDAY_CALENDAR_HINT,
  BIRTHDAY_CALENDAR_OPTIONS,
  BIRTHDAY_CAMPUS_CHOICES,
  birthdayDayOptions,
  birthdayLabel,
  birthdayMonthOptions,
} from '@njuredcross/shared/warmth-options';
import {
  BlessingDefinitionList,
  BlessingReceipt,
  blessingErrorFeedback,
  redirectIfAuthError,
  type BlessingFeedbackSink,
  type BlessingRow,
} from '@/components/portal/blessing-letter';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { ApiError, getSessionState, request } from '@/lib/api';
import { shake } from '@/lib/motion';
import {
  BIRTHDAY_JOIN_FOOTNOTE,
  BIRTHDAY_JOIN_NOTICE,
  BIRTHDAY_RECEIPT_TITLE,
  CAMPUS_ERROR,
  CAMPUS_PLACEHOLDER,
  COPY_CODE_LABEL,
  JOIN_CANCEL,
  JOIN_CONSENT_BODY,
  JOIN_CONSENT_DESCRIPTION,
  JOIN_CONSENT_LABEL,
  JOIN_CONSENT_TITLE,
  JOIN_DESCRIPTION,
  JOIN_DONE,
  JOIN_EYEBROW,
  JOIN_FAILED_TITLE,
  JOIN_MEMBER_ACTION,
  JOIN_NOTICE_TITLE,
  JOIN_SUBMIT,
  JOIN_WRITE_ACTION,
  MEMBER_ENROLLMENTS_HREF,
  PRIVATE_BLESSING_RULE,
  PRIVATE_RULE_NOTICE_TITLE,
} from './community-copy';
import type { InterestPayload } from './community-data';
import { CopyCode } from './copy-code';
import { useNarrow } from './use-narrow';

const CheckIcon = shellIcon('check');
const SparkleIcon = shellIcon('sparkle');
const UserIcon = shellIcon('user');

const CALENDAR_OPTIONS = [...BIRTHDAY_CALENDAR_OPTIONS];
const CAMPUS_OPTIONS = [{ value: '', label: CAMPUS_PLACEHOLDER }, ...BIRTHDAY_CAMPUS_CHOICES];
const FORM_GRID = 'grid items-start gap-4 grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))]';

/** warmth-options.js:68 — keep the previous day when it exists, else clamp. */
function clampDay(previous: string, month: string, calendar: string): string {
  return String(Math.min(Number(previous) || 1, birthdayDayOptions(month, calendar).length)).padStart(2, '0');
}

function shakeField(handle: FieldHandle | null): void {
  shake((handle?.control?.closest('[data-slot="field"]') as HTMLElement | null) ?? null);
}

const display = (value: unknown) => (value === null || value === undefined || value === '' ? '—' : String(value));

export interface JoinDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Refresh the participation model after a successful enrollment. */
  onDone: () => void;
  /** Close this drawer, then open the shared blessing drawer. */
  onWrite: () => void;
  feedback: BlessingFeedbackSink;
  route: string;
}

export function JoinDrawer({ open, onOpenChange, onDone, onWrite, feedback, route }: JoinDrawerProps) {
  const narrow = useNarrow();
  const [controller, setController] = useState<OverlayController | null>(null);
  const [calendar, setCalendar] = useState('solar');
  const [month, setMonth] = useState('01');
  const [day, setDay] = useState('01');
  const [campus, setCampus] = useState('');
  const [consent, setConsent] = useState(false);
  const [account, setAccount] = useState({ studentId: '—', email: '—' });
  const [campusError, setCampusError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ rows: BlessingRow[]; id: string } | null>(null);

  const campusRef = useRef<FieldHandle | null>(null);
  const consentRef = useRef<HTMLButtonElement | null>(null);
  const consentWrapRef = useRef<HTMLDivElement | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef<unknown>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      busyRef.current = false;
    };
  }, []);

  // Reset on open, not on close: clearing the draft while the close guard is
  // still evaluating would make a dirty drawer look pristine.
  useEffect(() => {
    if (!open) return;
    const user = getSessionState().user;
    setAccount({ studentId: display(user?.studentId), email: display(user?.email) });
    setCalendar('solar');
    setMonth('01');
    setDay('01');
    setCampus('');
    setConsent(false);
    setCampusError(null);
    setBusy(false);
    setReceipt(null);
  }, [open]);

  useLayoutEffect(() => {
    draftRef.current = { calendar, month, day, campus, consent };
    busyRef.current = busy;
  });
  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  useEffect(() => {
    if (receipt) guard?.release();
  }, [receipt, guard]);

  const monthOptions = birthdayMonthOptions(calendar);
  const dayOptions = birthdayDayOptions(month, calendar);

  const changeMonth = (next: string) => {
    setMonth(next);
    setDay((previous) => clampDay(previous, next, calendar));
  };
  const changeCalendar = (next: string) => {
    setCalendar(next);
    setDay((previous) => clampDay(previous, month, next));
  };

  const submit = async () => {
    if (busyRef.current) return;
    setCampusError(null);
    if (!campus) {
      setCampusError(CAMPUS_ERROR);
      shakeField(campusRef.current);
      campusRef.current?.focus();
      return;
    }
    if (!consent) {
      // Native: shake + warning toast only — no field error and no focus move.
      shake(consentWrapRef.current);
      feedback({ tone: 'warning', title: JOIN_CONSENT_TITLE, message: JOIN_CONSENT_BODY });
      return;
    }
    const body = {
      program: 'birthday',
      campus,
      birthdayMonthDay: `${month}-${day}`,
      birthdayCalendar: calendar,
      consent: true,
    };
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await request<InterestPayload>('/api/public/warmth/interest', { method: 'POST', body });
      if (!mounted.current) return;
      setReceipt({
        id: payload.interest?.id ?? '',
        rows: [
          ['登记编号', payload.interest?.id],
          ['项目', '生日祝福'],
          ['生日', birthdayLabel(body)],
          ['校区', campus],
          ['当前状态', payload.interest?.status],
        ],
      });
      feedback({ tone: 'success', title: BIRTHDAY_RECEIPT_TITLE, message: payload.message ?? '' });
      onDone();
    } catch (error) {
      if (!mounted.current) return;
      if (redirectIfAuthError(error, route)) return;
      if (error instanceof ApiError && (error.isConflict || error.status === 400 || error.isRateLimited)) {
        // Native keeps the drawer open with the draft intact.
        feedback({ tone: 'warning', title: JOIN_FAILED_TITLE, message: error.message });
        return;
      }
      const failure = blessingErrorFeedback(error, JOIN_FAILED_TITLE);
      if (failure) feedback(failure);
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow={JOIN_EYEBROW}
      title="加入生日祝福"
      description={JOIN_DESCRIPTION}
      width={500}
      footer={
        receipt ? (
          <>
            <Button variant="primary" icon={SparkleIcon} onClick={onWrite}>
              {JOIN_WRITE_ACTION}
            </Button>
            <ButtonLink href={MEMBER_ENROLLMENTS_HREF} variant="secondary" icon={UserIcon} onClick={() => onOpenChange(false)}>
              {JOIN_MEMBER_ACTION}
            </ButtonLink>
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {JOIN_DONE}
            </Button>
          </>
        ) : (
          <>
            <p className="t-caption t-faint">{BIRTHDAY_JOIN_FOOTNOTE}</p>
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {JOIN_CANCEL}
            </Button>
            <Button variant="primary" icon={CheckIcon} loading={busy} onClick={submit}>
              {JOIN_SUBMIT}
            </Button>
          </>
        )
      }
    >
      {receipt ? (
        <div className="stack-4">
          <BlessingReceipt title={BIRTHDAY_RECEIPT_TITLE} rows={receipt.rows} />
          <div className="row-3 row-wrap">
            <CopyCode value={receipt.id} label={COPY_CODE_LABEL} feedback={feedback} />
          </div>
          <Notice tone="info" title={PRIVATE_RULE_NOTICE_TITLE}>
            {PRIVATE_BLESSING_RULE}
          </Notice>
        </div>
      ) : (
        <div className="stack-4">
          <Notice tone="info" title={JOIN_NOTICE_TITLE}>
            {BIRTHDAY_JOIN_NOTICE}
          </Notice>
          <BlessingDefinitionList
            rows={[
              ['学号', account.studentId],
              ['联系邮箱', account.email],
            ]}
          />
          <Field
            label="生日历法"
            name="birthdayCalendar"
            options={CALENDAR_OPTIONS}
            hint={BIRTHDAY_CALENDAR_HINT}
            value={calendar}
            onInput={(event) => changeCalendar(event.target.value)}
          />
          <div className={FORM_GRID}>
            <Field
              label="生日（月）"
              name="birthdayMonth"
              required
              options={monthOptions}
              value={month}
              onInput={(event) => changeMonth(event.target.value)}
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
            options={CAMPUS_OPTIONS}
            placeholder={CAMPUS_PLACEHOLDER}
            value={campus}
            error={campusError}
            onInput={(event) => {
              setCampus(event.target.value);
              if (event.target.value) setCampusError(null);
            }}
          />
          <div ref={consentWrapRef}>
            <Checkbox
              ref={consentRef}
              name="consent"
              label={JOIN_CONSENT_LABEL}
              description={JOIN_CONSENT_DESCRIPTION}
              checked={consent}
              onCheckedChange={(next) => setConsent(next === true)}
            />
          </div>
        </div>
      )}
    </Surface>
  );
}