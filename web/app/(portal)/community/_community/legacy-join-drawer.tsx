'use client';

/**
 * 加入计划（legacy 分支）— warmth-legacy.js:39-165. Both programmes share this
 * drawer; only the birthday programme gets the 月-日 field.
 *
 * §12 Q13: the campus placeholder names all four campuses of the closed set
 * (`鼓楼 / 仙林 / 苏州 / 浦口`). The field stays free text and the validation is
 * unchanged — native never whitelisted it here.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BlessingReceipt,
  blessingErrorFeedback,
  redirectIfAuthError,
  type BlessingFeedbackSink,
  type BlessingRow,
} from '@/components/portal/blessing-letter';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { Segmented } from '@/components/ui/segmented';
import { shellIcon } from '@/components/shell/icons';
import { ApiError, request } from '@/lib/api';
import { shake } from '@/lib/motion';
import {
  COPY_CODE_LABEL,
  FREQUENCY_ITEMS,
  FREQUENCY_LABEL,
  JOIN_CANCEL,
  JOIN_CONSENT_BODY,
  JOIN_CONSENT_LABEL,
  JOIN_CONSENT_TITLE,
  JOIN_DESCRIPTION,
  JOIN_DONE,
  JOIN_EYEBROW,
  JOIN_FAILED_TITLE,
  JOIN_NOTICE_TITLE,
  JOIN_SUBMIT,
  LEGACY_CAMPUS_PLACEHOLDER,
  LEGACY_CONSENT_DESCRIPTION,
  LEGACY_JOIN_FOOTNOTE,
  LEGACY_RECEIPT_NOTICE,
  LEGACY_RECEIPT_TITLE,
  legacyCollectsNotice,
  type ProgramCopy,
} from './community-copy';
import type { InterestPayload } from './community-data';
import { CopyCode } from './copy-code';
import { useNarrow } from './use-narrow';

const CheckIcon = shellIcon('check');
const UserIcon = shellIcon('user');
const MailIcon = shellIcon('mail');

const FORM_GRID = 'grid items-start gap-4 grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))]';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MONTH_DAY_PATTERN = /^\d{2}-\d{2}$/;
/** warmth-legacy.js:154 — the toast title differs from the receipt title. */
const SUCCESS_TITLE = '登记成功';

function shakeField(handle: FieldHandle | null): void {
  shake((handle?.control?.closest('[data-slot="field"]') as HTMLElement | null) ?? null);
}

export interface LegacyJoinDrawerProps {
  program: ProgramCopy;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
  feedback: BlessingFeedbackSink;
  route: string;
}

export function LegacyJoinDrawer({ program, open, onOpenChange, onDone, feedback, route }: LegacyJoinDrawerProps) {
  const narrow = useNarrow();
  const isBirthday = program.id === 'birthday';
  const [controller, setController] = useState<OverlayController | null>(null);
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [campus, setCampus] = useState('');
  const [birthday, setBirthday] = useState('');
  const [note, setNote] = useState('');
  const [frequency, setFrequency] = useState('weekly');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ rows: BlessingRow[]; id: string } | null>(null);

  const nicknameRef = useRef<FieldHandle | null>(null);
  const emailRef = useRef<FieldHandle | null>(null);
  const birthdayRef = useRef<FieldHandle | null>(null);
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

  useEffect(() => {
    if (!open) return;
    setNickname('');
    setEmail('');
    setCampus('');
    setBirthday('');
    setNote('');
    setFrequency('weekly');
    setConsent(false);
    setErrors({});
    setBusy(false);
    setReceipt(null);
  }, [open]);

  useLayoutEffect(() => {
    draftRef.current = { nickname, email, campus, birthday, note, frequency, consent };
    busyRef.current = busy;
  });
  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  useEffect(() => {
    if (receipt) guard?.release();
  }, [receipt, guard]);

  const setError = (key: string, message: string) => setErrors((current) => ({ ...current, [key]: message }));

  const submit = async () => {
    if (busyRef.current) return;
    setErrors({});
    let invalid: FieldHandle | null = null;
    if (!nickname.trim()) {
      setError('nickname', '请填写显示昵称');
      invalid = nicknameRef.current;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('email', '请填写有效的校内邮箱');
      invalid = invalid ?? emailRef.current;
    }
    if (isBirthday && birthday.trim() && !MONTH_DAY_PATTERN.test(birthday.trim())) {
      setError('birthday', '请使用「月-日」格式，例如 03-18');
      invalid = invalid ?? birthdayRef.current;
    }
    if (invalid) {
      shakeField(invalid);
      invalid.focus();
      return;
    }
    if (!consent) {
      shake(consentWrapRef.current);
      feedback({ tone: 'warning', title: JOIN_CONSENT_TITLE, message: JOIN_CONSENT_BODY });
      return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await request<InterestPayload>('/api/public/warmth/interest', {
        method: 'POST',
        body: {
          program: program.id,
          frequency,
          nickname: nickname.trim(),
          email: email.trim(),
          campus: campus.trim(),
          birthdayMonthDay: isBirthday ? birthday.trim() : '',
          note: note.trim(),
          consent: true,
        },
      });
      if (!mounted.current) return;
      setReceipt({
        id: payload.interest?.id ?? '',
        rows: [
          ['登记编号', payload.interest?.id],
          ['项目', program.name],
          ['接收频率', frequency === 'weekly' ? '按周期接收' : '只参加一次'],
          ['当前状态', payload.interest?.status],
        ],
      });
      feedback({ tone: 'success', title: SUCCESS_TITLE, message: payload.message ?? '' });
      onDone();
    } catch (error) {
      if (!mounted.current) return;
      if (redirectIfAuthError(error, route)) return;
      if (error instanceof ApiError && (error.isConflict || error.status === 400 || error.isRateLimited)) {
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
      title={`加入${program.name}`}
      description={JOIN_DESCRIPTION}
      width={500}
      footer={
        receipt ? (
          <>
            <span className="flex-1" />
            <Button variant="primary" onClick={() => onOpenChange(false)}>
              {JOIN_DONE}
            </Button>
          </>
        ) : (
          <>
            <p className="t-caption t-faint">{LEGACY_JOIN_FOOTNOTE}</p>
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
          <BlessingReceipt title={LEGACY_RECEIPT_TITLE} rows={receipt.rows} />
          <div className="row-3 row-wrap">
            <CopyCode value={receipt.id} label={COPY_CODE_LABEL} feedback={feedback} />
          </div>
          <Notice tone="neutral">{LEGACY_RECEIPT_NOTICE}</Notice>
        </div>
      ) : (
        <div className="stack-4">
          <Notice tone="info" title={JOIN_NOTICE_TITLE}>
            {legacyCollectsNotice(program.collects)}
          </Notice>
          <div className={FORM_GRID}>
            <Field
              ref={nicknameRef}
              label="显示昵称"
              name="nickname"
              required
              maxLength={40}
              placeholder="其他参与者会看到这个称呼"
              icon={UserIcon}
              value={nickname}
              error={errors.nickname || null}
              onInput={(event) => setNickname(event.target.value)}
            />
            <Field
              ref={emailRef}
              label="联系邮箱"
              name="email"
              type="email"
              required
              maxLength={254}
              placeholder="your_id@smail.nju.edu.cn"
              hint="平台只用它转达内容与发送退出确认。"
              icon={MailIcon}
              value={email}
              error={errors.email || null}
              onInput={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className={FORM_GRID}>
            <Field
              label="校区"
              name="campus"
              maxLength={40}
              placeholder={LEGACY_CAMPUS_PLACEHOLDER}
              value={campus}
              onInput={(event) => setCampus(event.target.value)}
            />
            {isBirthday ? (
              <Field
                ref={birthdayRef}
                label="生日（月-日）"
                name="birthdayMonthDay"
                maxLength={5}
                placeholder="例如 03-18"
                hint="只需要月和日，不需要出生年份。"
                value={birthday}
                error={errors.birthday || null}
                onInput={(event) => setBirthday(event.target.value)}
              />
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5" data-slot="field">
            <p className="field__label">{FREQUENCY_LABEL}</p>
            <Segmented
              ariaLabel={FREQUENCY_LABEL}
              items={[...FREQUENCY_ITEMS]}
              value={frequency}
              onChange={setFrequency}
            />
          </div>
          <Field
            label={isBirthday ? '希望收到什么样的祝福' : '可联系时段与兴趣标签'}
            name="note"
            multiline
            rows={3}
            maxLength={300}
            placeholder={isBirthday ? '例如：文字就好，不需要电话或当面祝福' : '例如：晚上 9 点后有空；喜欢跑步、摄影、自习搭子'}
            value={note}
            onInput={(event) => setNote(event.target.value)}
          />
          <div ref={consentWrapRef}>
            <Checkbox
              ref={consentRef}
              name="consent"
              label={JOIN_CONSENT_LABEL}
              description={LEGACY_CONSENT_DESCRIPTION}
              checked={consent}
              onCheckedChange={(next) => setConsent(next === true)}
            />
          </div>
        </div>
      )}
    </Surface>
  );
}