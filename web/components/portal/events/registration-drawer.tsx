'use client';

/**
 * Port of `openRegistrationDrawer` in portal/pages/event-detail.js:27-232.
 *
 * The three-step choreography (填写信息 → 确认授权 → 完成), the explicit impact
 * preview, the waitlist wording, the receipt + one-time QR credential and the
 * footer swap are all kept. The account precheck stays with the caller, exactly
 * as native performs it before the drawer is mounted.
 *
 * Overlay kind: this is a create flow, so Drawer (Sheet on narrow screens) per
 * the frozen overlay contract; native always used a 520px drawer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { dateRange, fullDateTime } from '@njuredcross/shared/format';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { request, type ApiError } from '@/lib/api';
import { useMediaQuery } from '@/components/console/use-media';
import { useAuthRedirect } from '@/components/portal/session-gate';
import { shake } from '@/lib/motion';
import { CopyableCode, Receipt, Steps, type Notify } from './activity-bits';
import { drawerSession, type DetailEvent, type DetailSession, type RegistrationResult } from './event-detail-model';
import { bookingCalendar, saveBookingCalendar } from './booking-calendar';
import { SessionChoices } from './session-choices';

const CheckIcon = shellIcon('check');
const UserIcon = shellIcon('user');
const MailIcon = shellIcon('mail');
const CalendarIcon = shellIcon('calendar');
const DownloadIcon = shellIcon('download');
const TargetIcon = shellIcon('target');

const STEPS = ['填写信息', '确认授权', '完成'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface RegistrationAccount {
  realName?: string;
  email?: string;
  emailVerified?: boolean;
  campus?: string;
}

export function RegistrationDrawer({
  event,
  account,
  sessionId,
  open,
  onOpenChange,
  onDone,
  onFeedback,
}: {
  event: DetailEvent;
  account: RegistrationAccount;
  sessionId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
  onFeedback: Notify;
}) {
  const narrow = useMediaQuery('(max-width: 720px)');
  const redirectIfAuthError = useAuthRedirect();
  const [controller, setController] = useState<OverlayController | null>(null);
  const [selected, setSelected] = useState<DetailSession | null>(() => drawerSession(event, sessionId));
  const [step, setStep] = useState(0);
  const [campus, setCampus] = useState(account.campus || event.campus || '');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RegistrationResult | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef<unknown>(null);
  const nameRef = useRef<FieldHandle | null>(null);
  const emailRef = useRef<FieldHandle | null>(null);
  const consentRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // Reset on open so a second registration never inherits the previous receipt.
  useEffect(() => {
    if (!open) return;
    setSelected(drawerSession(event, sessionId));
    setStep(0);
    setCampus(account.campus || event.campus || '');
    setNote('');
    setConsent(false);
    setBusy(false);
    busyRef.current = false;
    setResult(null);
    nameRef.current?.setError(null);
    emailRef.current?.setError(null);
  }, [open, event, sessionId, account]);

  useEffect(() => {
    draftRef.current = { campus, note, consent, selected: selected?.sessionId ?? '' };
  }, [campus, note, consent, selected]);
  const guard = useDrawerDraft(controller, {
    readFields: () => draftRef.current,
    isBusy: () => busyRef.current,
  });

  const full = selected ? selected.full : event.full;
  const scope = selected || event;

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    nameRef.current?.setError(null);
    emailRef.current?.setError(null);
    const name = (nameRef.current?.value ?? '').trim();
    const email = (emailRef.current?.value ?? '').trim();
    let invalid: FieldHandle | null = null;
    if (!name) {
      nameRef.current?.setError('请填写姓名');
      invalid = nameRef.current;
    }
    if (!EMAIL_PATTERN.test(email)) {
      emailRef.current?.setError('请填写有效的校内邮箱');
      invalid = invalid || emailRef.current;
    }
    if (!consent) {
      consentRef.current?.querySelector<HTMLElement>('[role=checkbox],input[type=checkbox]')?.focus();
      shake(consentRef.current);
      onFeedback({ tone: 'warning', title: '需要你的明确同意', message: '请勾选授权说明后再提交报名。' });
      return;
    }
    if (invalid) {
      shake(invalid.control);
      invalid.focus();
      return;
    }
    setStep(1);
    setBusy(true);
    busyRef.current = true;
    try {
      const payload = await request<RegistrationResult>(
        `/api/public/events/${encodeURIComponent(event.eventId)}/registrations`,
        {
          method: 'POST',
          body: {
            name,
            email,
            campus: campus.trim(),
            note: note.trim(),
            sessionId: selected?.sessionId || '',
            consent: true,
          },
        },
      );
      setResult(payload);
      setStep(2);
      guard?.markSaved();
      onFeedback({
        tone: 'success',
        title: payload.message || '报名已提交',
        message: `报名编号 ${payload.registration.code}`,
      });
      onDone();
      requestAnimationFrame(() => {
        const body = bodyRef.current;
        if (!body) return;
        const scrollArea = body.closest('.overflow-y-auto');
        if (scrollArea) scrollArea.scrollTop = 0;
        body.tabIndex = -1;
        body.focus({ preventScroll: true });
      });
    } catch (error) {
      setStep(0);
      const failure = error as ApiError;
      if (redirectIfAuthError(failure)) return;
      if (failure?.isConflict) {
        emailRef.current?.setError(failure.message);
        shake(emailRef.current?.control ?? null);
        onFeedback({ tone: 'warning', title: '无法提交报名', message: failure.message });
        return;
      }
      if (failure?.status === 400) {
        emailRef.current?.setError(failure.message);
        shake(emailRef.current?.control ?? null);
        return;
      }
      onFeedback({ tone: 'error', title: '报名未提交', message: failure?.message || '请稍后重试。' });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [consent, campus, note, selected, event.eventId, guard, onFeedback, onDone, redirectIfAuthError]);

  const download = useCallback(() => {
    if (!result?.registration.qrDataUrl) return;
    const link = document.createElement('a');
    link.href = result.registration.qrDataUrl;
    link.download = `${result.registration.code}.png`;
    link.click();
  }, [result]);

  const registration = result?.registration;
  const calendar = registration ? bookingCalendar(event, selected, registration) : null;
  const Overlay = narrow ? Sheet : Drawer;

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow={event.type || '活动报名'}
      title={event.name}
      description={dateRange(event.startAt, event.endAt)}
      width={520}
      footer={
        registration ? (
          <>
            <ButtonLink href="/status" variant="ghost" icon={TargetIcon}>
              查询我的状态
            </ButtonLink>
            <span className="spacer" />
            <Button variant="primary" onClick={() => onOpenChange(false)}>
              完成
            </Button>
          </>
        ) : (
          <>
            <p className="t-caption t-muted">请核对报名邮箱</p>
            <span className="spacer" />
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button variant="primary" icon={CheckIcon} loading={busy} onClick={() => void submit()}>
              {full ? '提交并加入候补' : '提交报名'}
            </Button>
          </>
        )
      }
    >
      <div className="stack-4 registration-drawer" data-result={registration?.status} ref={bodyRef}>
        <Steps items={STEPS} activeIndex={step} />
        {registration ? (
          <>
            <Receipt
              title={
                registration.status === '已确认'
                  ? '报名已确认'
                  : `已进入候补（第 ${registration.waitlist} 位）`
              }
              rows={[
                ['报名编号', registration.code],
                ['活动', registration.eventName],
                ['开始时间', fullDateTime(registration.sessionStartAt)],
                ['地点', registration.location || '待公布'],
                ['当前状态', registration.status],
              ]}
            />
            {registration.qrDataUrl ? (
              <div className="qr-block">
                {/* eslint-disable-next-line @next/next/no-img-element -- 一次性签到凭证是服务端返回的 data URL，next/image 会改写并重优化它 */}
                <img
                  className="qr"
                  src={registration.qrDataUrl}
                  alt="报名签到二维码"
                  width={168}
                  height={168}
                />
                <div className="stack-3">
                  <p className="t-secondary t-strong">{registration.status === '候补' ? '递补成功后方可签到' : '现场签到凭证'}</p>
                  <p className="t-caption">
                    请先保存二维码。离开后无法再次查看，也可以记下报名编号用于查询。
                  </p>
                  <CopyableCode value={registration.code} label="复制报名编号" onFeedback={onFeedback} />
                  <Button variant="secondary" size="sm" icon={DownloadIcon} onClick={download}>
                    下载凭证图片
                  </Button>
                  {calendar ? (
                    <Button variant="secondary" size="sm" icon={CalendarIcon} onClick={() => saveBookingCalendar(calendar)}>
                      下载日历文件
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <CopyableCode value={registration.code} label="复制报名编号" onFeedback={onFeedback} />
            )}
            <Notice tone="info">
              {calendar ? '日历文件仅包含当前活动安排，不会自动更新。' : null}如需取消，请尽早联系活动负责人。
            </Notice>
          </>
        ) : (
          <>
            <div className="stack-3">
              {event.sessions.length <= 1 ? (
                <p className="t-caption">
                  {event.sessions.length === 1
                    ? `场次：${dateRange(event.sessions[0].startAt, event.sessions[0].endAt)}`
                    : ['活动地点', event.location || '待公布'].join(' · ')}
                </p>
              ) : (
                <SessionChoices
                  event={event}
                  selectedId={selected?.sessionId}
                  onChange={setSelected}
                  name="drawer-session"
                />
              )}
            </div>
            <div className="formgrid">
              <Field
                ref={nameRef}
                label="姓名"
                name="name"
                required
                value={account.realName ?? ''}
                readOnly
                icon={UserIcon}
              />
              <Field
                ref={emailRef}
                label="校内邮箱"
                name="email"
                type="email"
                required
                value={account.email ?? ''}
                readOnly
                hint="报名结果将发送至此邮箱。"
                icon={MailIcon}
              />
            </div>
            <Field
              label="校区"
              name="campus"
              placeholder="鼓楼 / 仙林 / 苏州"
              value={campus}
              onInput={(event_) => setCampus(event_.currentTarget.value)}
            />
            <Field
              label="需要我们知道的情况"
              name="note"
              multiline
              rows={3}
              placeholder="例如：有急救证、需要无障碍协助、只能参加部分时段"
              maxLength={300}
              value={note}
              onInput={(event_) => setNote(event_.currentTarget.value)}
            />
            <div ref={consentRef}>
              <Checkbox
                label="我确认自愿报名，并同意平台为本次活动使用上述信息"
                description="信息仅用于本次活动的名额确认、现场签到与必要通知；不会在公开页面展示，也不会用于其他用途。你可以随时通过会员中心的编号查询查询或联系管理员取消。"
                checked={consent}
                onCheckedChange={(checked) => setConsent(checked === true)}
              />
            </div>
            {full ? (
              <Notice tone="warning" title="提交结果：进入候补">
                {`该${selected ? '场次' : '活动'}名额已满。提交后你会进入候补队列，前面的人取消时会按顺序自动递补，并通过邮箱通知你。`}
              </Notice>
            ) : (
              <Notice tone="info" title="提交结果：直接确认">
                {`提交后名额将立即确认，剩余名额 ${scope.remaining} → ${Math.max(0, (scope.remaining ?? 0) - 1)}，并生成仅你可见的签到凭证。`}
              </Notice>
            )}
          </>
        )}
      </div>
    </Overlay>
  );
}
