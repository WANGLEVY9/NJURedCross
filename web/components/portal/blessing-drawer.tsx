'use client';

/**
 * Shared create/edit drawer for birthday blessings — port of
 * public/app/portal/blessing-drawer.js. Used by /community (and its /warmth
 * alias) and by /me, so the form exists exactly once.
 *
 * Frozen-contract mapping (web/NOTES.md §11.8):
 *   openBlessingDrawer → <BlessingDrawer> (Drawer + protectDrawerDraft)
 *   bindBirthdayMonthDay → declarative month/day/calendar state (the shared
 *     vocabulary comes from @njuredcross/shared/warmth-options, never from a
 *     DOM binding helper)
 *   notify.* → BlessingFeedback sink / inline Notice (web has no toast yet)
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  BIRTHDAY_CALENDAR_HINT,
  BIRTHDAY_CALENDAR_OPTIONS,
  birthdayDayOptions,
  birthdayLabel,
  birthdayMonthOptions,
} from '@njuredcross/shared/warmth-options';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { Segmented } from '@/components/ui/segmented';
import { shellIcon } from '@/components/shell/icons';
import { ApiError, request } from '@/lib/api';
import { shake } from '@/lib/motion';
import { deleteWrittenBlessing } from './blessing-actions';
import {
  BlessingFeedbackNotice,
  BlessingReceipt,
  blessingErrorFeedback,
  redirectIfAuthError,
  useBlessingFeedback,
  type BlessingFeedbackSink,
  type BlessingRow,
  type WrittenBlessing,
} from './blessing-letter';

const CheckIcon = shellIcon('check');

type DeliveryKey = 'random' | 'repository' | 'friend';

const DELIVERY_HINTS: Record<DeliveryKey, string> = {
  random: '系统会随机匹配一位已加入计划的同学作为收件人，对方看不到你的联系方式。随机匹配与祝福仓库的投稿，都会为你换取等量的一对一祝福。',
  repository: '审核通过后，它会住进红会祝福库，一次次被送到不同的同学手中，也会为你换回等量的一对一祝福。谢谢你留下这份温柔。',
  friend: '填写挚友昵称、生日历法和邮箱。经审核后，在下一次生日当天通过邮件发送一次；挚友无需注册。此类祝福不占 3 条投稿额度，不进入随机匹配池，也不增加一对一额度。',
};
const DELIVERY_KEY_BY_LABEL: Record<string, DeliveryKey> = { 随机匹配: 'random', 祝福仓库: 'repository', 写给挚友: 'friend' };
const REPOSITORY_USED_HINT = '你已写过一条祝福仓库（每人限一条）；如需调整，请在会员中心「我写的生日祝福」里修改。';
const DELIVERY_ITEMS = [
  { value: 'random', label: '随机匹配' },
  { value: 'repository', label: '祝福仓库' },
  { value: 'friend', label: '写给挚友' },
];

/** warmth-options.js:68 — keep the previous day when it exists, else clamp. */
function clampDay(previous: string, month: string, calendar: string): string {
  return String(Math.min(Number(previous) || 1, birthdayDayOptions(month, calendar).length)).padStart(2, '0');
}

/** The native shake target is the whole `.field` block, not just the control. */
function shakeField(handle: FieldHandle | null): void {
  shake((handle?.control?.closest('[data-slot="field"]') as HTMLElement | null) ?? null);
}

interface FriendPayload {
  friendNickname: string;
  friendBirthdayCalendar: string;
  friendEmail: string;
  friendBirthday: string;
}

interface SubmitPayload {
  message?: string;
  blessing?: { id?: string; status?: string; delivery?: string; scheduledDate?: string };
}

interface MinePayload {
  blessings?: WrittenBlessing[];
  stats?: { limit?: number };
}

export interface BlessingDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing an existing submission; absent for a new one. */
  blessing?: WrittenBlessing | null;
  onDone?: (() => void) | null;
  feedback?: BlessingFeedbackSink | null;
  route?: string;
}

export function BlessingDrawer({ open, onOpenChange, blessing = null, onDone = null, feedback: sink = null, route }: BlessingDrawerProps) {
  const pathname = usePathname();
  const telemetryRoute = route ?? pathname;
  const editing = Boolean(blessing?.id);
  const [initialMonth = '01', initialDay = '01'] = String(blessing?.friendBirthday || '01-01').split('-');
  const initialCalendar = blessing?.friendBirthdayCalendar || 'solar';

  const [controller, setController] = useState<OverlayController | null>(null);
  const [nickname, setNickname] = useState(blessing?.nickname || '');
  const [content, setContent] = useState(blessing?.content || '');
  const [delivery, setDelivery] = useState<DeliveryKey>(
    (blessing?.deliveryKey as DeliveryKey) || DELIVERY_KEY_BY_LABEL[blessing?.delivery || ''] || 'random',
  );
  const [friendNickname, setFriendNickname] = useState(blessing?.friendNickname || '');
  const [friendCalendar, setFriendCalendar] = useState(initialCalendar);
  const [friendEmail, setFriendEmail] = useState(blessing?.friendEmail || '');
  const [friendMonth, setFriendMonth] = useState(initialMonth);
  const [friendDay, setFriendDay] = useState(() => clampDay(initialDay, initialMonth, initialCalendar));
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [consentError, setConsentError] = useState<string | null>(null);
  const [repositoryUsed, setRepositoryUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ title: string; rows: BlessingRow[]; message: string } | null>(null);
  const { feedback, push } = useBlessingFeedback(sink);

  const nicknameRef = useRef<FieldHandle | null>(null);
  const contentRef = useRef<FieldHandle | null>(null);
  const friendNicknameRef = useRef<FieldHandle | null>(null);
  const friendEmailRef = useRef<FieldHandle | null>(null);
  const friendMonthRef = useRef<FieldHandle | null>(null);
  const friendDayRef = useRef<FieldHandle | null>(null);
  const consentRef = useRef<HTMLButtonElement | null>(null);
  const consentWrapRef = useRef<HTMLDivElement | null>(null);
  const deliveryWrapRef = useRef<HTMLDivElement | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef<unknown>(null);
  const blessingRef = useRef(blessing);
  const mounted = useRef(true);

  const hintId = useId();
  const consentErrorId = useId();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      busyRef.current = false;
    };
  }, []);

  useLayoutEffect(() => {
    blessingRef.current = blessing;
  });

  // Reset on open, not on close: clearing the draft while the close guard is
  // still evaluating would make a dirty drawer look pristine. The latest
  // `blessing` is read through a ref so a new object identity from the parent
  // cannot wipe a draft mid-typing.
  useEffect(() => {
    if (!open) return;
    const source = blessingRef.current;
    const [month = '01', day = '01'] = String(source?.friendBirthday || '01-01').split('-');
    const calendar = source?.friendBirthdayCalendar || 'solar';
    setNickname(source?.nickname || '');
    setContent(source?.content || '');
    setDelivery((source?.deliveryKey as DeliveryKey) || DELIVERY_KEY_BY_LABEL[source?.delivery || ''] || 'random');
    setFriendNickname(source?.friendNickname || '');
    setFriendCalendar(calendar);
    setFriendEmail(source?.friendEmail || '');
    setFriendMonth(month);
    setFriendDay(clampDay(day, month, calendar));
    setConsent(false);
    setErrors({});
    setConsentError(null);
    setRepositoryUsed(false);
    setBusy(false);
    setReceipt(null);
  }, [open]);

  // Layout effect, not render: the draft guard baselines on the next frame and
  // must already see the current draft. Radix Checkbox is invisible to
  // fieldSnapshot, so the snapshot is React state, not the DOM.
  useLayoutEffect(() => {
    draftRef.current = { nickname, content, delivery, friendNickname, friendCalendar, friendEmail, friendMonth, friendDay, consent };
    busyRef.current = busy;
  });
  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  // Once the receipt is on screen there is nothing left to discard.
  useEffect(() => {
    if (receipt) guard?.release();
  }, [receipt, guard]);

  // 祝福仓库每人限一条：提前取一次自己的投稿用于前端提示（服务端仍会兜底拦截）
  useEffect(() => {
    if (!open || editing) return;
    let cancelled = false;
    void request<MinePayload>('/api/public/warmth/blessings/mine')
      .then((payload) => {
        if (cancelled) return;
        const list = payload.blessings || [];
        setRepositoryUsed(list.some((item) => item.deliveryKey === 'repository' && item.status !== '已拒绝'));
        const occupied = list.filter((item) => item.status !== '已拒绝' && item.deliveryKey !== 'friend' && item.delivery !== '写给挚友').length;
        if (occupied >= (Number(payload.stats?.limit) || 3)) setDelivery('friend');
      })
      .catch(() => {
        /* 读取失败时交给服务端拦截 */
      });
    return () => {
      cancelled = true;
    };
  }, [open, editing]);

  const setError = (key: string, message: string) => setErrors((current) => ({ ...current, [key]: message }));
  const clearError = (key: string) => setErrors((current) => (current[key] ? { ...current, [key]: '' } : current));

  const monthOptions = birthdayMonthOptions(friendCalendar);
  const dayOptions = birthdayDayOptions(friendMonth, friendCalendar);
  const deliveryHint = delivery === 'repository' && repositoryUsed ? REPOSITORY_USED_HINT : DELIVERY_HINTS[delivery];

  const changeMonth = (next: string) => {
    setFriendMonth(next);
    setFriendDay((previous) => clampDay(previous, next, friendCalendar));
    clearError('friendDay');
  };
  const changeCalendar = (next: string) => {
    setFriendCalendar(next);
    setFriendDay((previous) => clampDay(previous, friendMonth, next));
    clearError('friendDay');
  };

  const submit = async () => {
    if (busyRef.current) return;
    setErrors({});
    setConsentError(null);
    if (!nickname.trim()) {
      setError('nickname', '请填写昵称');
      shakeField(nicknameRef.current);
      nicknameRef.current?.focus();
      return;
    }
    if (!content.trim()) {
      setError('content', '请写下祝福内容');
      shakeField(contentRef.current);
      contentRef.current?.focus();
      return;
    }
    if (content.trim().length > 200) {
      setError('content', '祝福内容不能超过 200 字');
      shakeField(contentRef.current);
      contentRef.current?.focus();
      return;
    }
    let friend: FriendPayload | null = null;
    if (delivery === 'friend') {
      if (!friendNickname.trim()) {
        setError('friendNickname', '请填写挚友昵称');
        friendNicknameRef.current?.focus();
        return;
      }
      const emailControl = friendEmailRef.current?.control as HTMLInputElement | null;
      if (!friendEmail.trim() || !emailControl?.checkValidity()) {
        setError('friendEmail', '请填写有效的挚友邮箱');
        friendEmailRef.current?.focus();
        return;
      }
      if (!friendMonth) {
        setError('friendMonth', '请选择挚友生日月份');
        friendMonthRef.current?.focus();
        return;
      }
      if (!friendDay) {
        setError('friendDay', '请选择挚友生日日期');
        friendDayRef.current?.focus();
        return;
      }
      friend = {
        friendNickname: friendNickname.trim(),
        friendBirthdayCalendar: friendCalendar,
        friendEmail: friendEmail.trim(),
        friendBirthday: `${friendMonth}-${friendDay}`,
      };
    }
    if (!editing && delivery === 'repository' && repositoryUsed) {
      push({ tone: 'warning', title: '祝福仓库每人限一条', message: '你已写过一条祝福仓库；可在会员中心修改它，或改为随机匹配。' });
      shake(deliveryWrapRef.current);
      return;
    }
    if (!consent) {
      setConsentError('请确认这段祝福由你本人撰写。');
      consentRef.current?.focus();
      shake(consentWrapRef.current);
      return;
    }

    const body = {
      nickname: nickname.trim(),
      content: content.trim(),
      delivery,
      consent: true,
      ...(friend ?? {}),
    };
    const source = blessingRef.current;
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await request<SubmitPayload>(
        editing && source?.id
          ? `/api/public/warmth/blessings/${encodeURIComponent(source.id)}/resubmit`
          : '/api/public/warmth/blessings',
        { method: 'POST', body },
      );
      if (!mounted.current) return;
      const friendRows: BlessingRow[] = friend
        ? [
            ['挚友昵称', friend.friendNickname],
            ['挚友生日', birthdayLabel({ birthdayCalendar: friend.friendBirthdayCalendar, birthdayMonthDay: friend.friendBirthday })],
            ['收件邮箱', friend.friendEmail],
            [
              '发送安排',
              payload.blessing?.scheduledDate
                ? `${payload.blessing.scheduledDate}，发送一次（须先通过审核）`
                : '下一次生日当天发送一次（须先通过审核）',
            ],
          ]
        : [];
      const rows: BlessingRow[] = [
        ['祝福编号', payload.blessing?.id],
        ['投递方式', payload.blessing?.delivery],
        ['当前状态', payload.blessing?.status],
        ...friendRows,
      ];
      const title = editing ? '祝福已重新提交' : '祝福已提交';
      const message = payload.message ?? '';
      setReceipt({ title, rows, message });
      push({ tone: 'success', title, message });
      onDone?.();
    } catch (error) {
      if (!mounted.current) return;
      if (redirectIfAuthError(error, telemetryRoute)) return;
      if (error instanceof ApiError && (error.status === 400 || error.isConflict || error.isRateLimited)) {
        // Native keeps the drawer and the draft; only the message is surfaced.
        push({ tone: 'warning', title: '未能提交祝福', message: error.message });
        return;
      }
      const failure = blessingErrorFeedback(error, '未能提交祝福');
      if (failure) push(failure);
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const remove = async () => {
    const source = blessingRef.current;
    if (!source?.id) return;
    const deleted = await deleteWrittenBlessing(source, { onChanged: onDone, feedback: push });
    if (!deleted || !mounted.current) return;
    guard?.release();
    onOpenChange(false);
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow="生日祝福"
      title={editing ? '修改生日祝福' : '给同学写一句祝福'}
      description={editing ? '未审核的修改不改变审核顺序；被退回的会重新进入审核序列' : '可以写多次 · 人工审核'}
      width={520}
      footer={
        receipt ? (
          <>
            <span className="flex-1" />
            <Button variant="primary" onClick={() => onOpenChange(false)}>
              完成
            </Button>
          </>
        ) : (
          <>
            {editing && blessing?.status !== '已拒绝' ? (
              <Button variant="danger" onClick={remove}>
                删除
              </Button>
            ) : null}
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button variant="primary" icon={CheckIcon} loading={busy} onClick={submit}>
              {editing ? '保存修改' : '提交祝福'}
            </Button>
          </>
        )
      }
    >
      {receipt ? (
        <div className="stack-4">
          <BlessingReceipt title={receipt.title} rows={receipt.rows} />
          <Notice tone="success">{receipt.message}</Notice>
        </div>
      ) : (
        <div className="stack-4">
          <Field
            ref={nicknameRef}
            label="你的昵称"
            name="blessingNickname"
            required
            maxLength={40}
            placeholder="其他参与者会看到这个称呼"
            hint="这个昵称会展示给收到祝福的同学。"
            value={nickname}
            error={errors.nickname || null}
            onInput={(event) => setNickname(event.target.value)}
          />
          <Field
            ref={contentRef}
            label="祝福内容"
            name="content"
            multiline
            rows={5}
            maxLength={200}
            required
            placeholder="写下你想送给同学的生日祝福。提交后会先进入人工审核。"
            hint={`不超过 200 字 · 已输入 ${content.length} / 200 字`}
            value={content}
            error={errors.content || null}
            onInput={(event) => {
              setContent(event.target.value);
              if (event.target.value.trim().length <= 200) clearError('content');
            }}
          />
          <div className="flex flex-col gap-1.5" data-slot="field">
            <p className="field__label">这份祝福送给谁</p>
            <div ref={deliveryWrapRef}>
              <Segmented
                role="radiogroup"
                ariaLabel="投递方式"
                describedBy={hintId}
                items={DELIVERY_ITEMS}
                value={delivery}
                onChange={(value) => setDelivery(value as DeliveryKey)}
              />
            </div>
          </div>
          <p id={hintId} className="t-caption t-secondary blessing-delivery-hint">
            {deliveryHint}
          </p>
          <div className="stack-4" hidden={delivery !== 'friend'}>
            <Field
              ref={friendNicknameRef}
              label="挚友昵称"
              name="friendNickname"
              required
              maxLength={40}
              placeholder="这封祝福想送给谁"
              value={friendNickname}
              error={errors.friendNickname || null}
              onInput={(event) => setFriendNickname(event.target.value)}
            />
            <Field
              ref={friendEmailRef}
              label="挚友邮箱"
              name="friendEmail"
              type="email"
              required
              maxLength={254}
              placeholder="填写挚友接收祝福的邮箱"
              hint="仅用于这次生日祝福，不向其他参与者公开。"
              value={friendEmail}
              error={errors.friendEmail || null}
              onInput={(event) => setFriendEmail(event.target.value)}
            />
            <Field
              label="挚友生日历法"
              name="friendBirthdayCalendar"
              options={BIRTHDAY_CALENDAR_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
              hint={BIRTHDAY_CALENDAR_HINT}
              value={friendCalendar}
              onInput={(event) => changeCalendar(event.target.value)}
            />
            <div className="grid items-start gap-4 grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))]">
              <Field
                ref={friendMonthRef}
                label="挚友生日（月）"
                name="friendBirthdayMonth"
                required
                options={monthOptions}
                value={friendMonth}
                error={errors.friendMonth || null}
                onInput={(event) => changeMonth(event.target.value)}
              />
              <Field
                ref={friendDayRef}
                label="挚友生日（日）"
                name="friendBirthdayDay"
                required
                options={dayOptions}
                value={friendDay}
                error={errors.friendDay || null}
                onInput={(event) => {
                  setFriendDay(event.target.value);
                  clearError('friendDay');
                }}
              />
            </div>
            <Notice tone="info">
              只需填写月、日，不收集出生年份。请核对邮箱；生日已过会安排下一年，2 月 29 日安排到下一个闰年。审核未及时通过或当日服务不可用时可能错过投递，不会在其他日期补发。
            </Notice>
          </div>
          <Notice tone="info">收件规则：「随机匹配」和「祝福仓库」的投稿，都会为你换取等量的一对一祝福。祝福仓库每个账号只能投稿一条。</Notice>
          <div ref={consentWrapRef}>
            <Checkbox
              ref={consentRef}
              name="blessingConsent"
              label="我确认这段祝福由我本人撰写"
              description="内容会先经过人工审核，通过后才会转达或被祝福仓库调用。"
              checked={consent}
              onCheckedChange={(next) => setConsent(next === true)}
              aria-describedby={consentErrorId}
              aria-invalid={consentError ? true : undefined}
            />
          </div>
          <p id={consentErrorId} role="alert" hidden={!consentError} className="field__error">
            {consentError}
          </p>
          {sink ? null : <BlessingFeedbackNotice feedback={feedback} />}
        </div>
      )}
    </Drawer>
  );
}