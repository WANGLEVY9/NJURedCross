'use client';

/**
 * 邮箱验证 (`/verify-email`) — port of public/app/portal/pages/verify-email.js.
 *
 * No route guard (main.js:173). Verifying adopts the session inside `lib/auth`,
 * issues the member code and lands on `safePortalNext(next)`; this page never
 * touches `setSession`. `?sent=1` starts the 60-second resend cooldown on arrival
 * and `?delivery=failed` is the honest "account created, mail did not arrive" face.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { shellIcon } from '@/components/shell/icons';
import { ApiError } from '@/lib/api';
import { resendEmailCode, verifyEmail } from '@/lib/auth';
import { shake } from '@/lib/motion';
import { AuthBackLink, AuthFeedback, focusOnDesktop, shakeField, useAuthFlash, useAuthPaint, useCountdown } from '@/components/auth/auth-bits';
import { safePortalNext } from '@/components/auth/auth-flow';
import { useAuthNavigate } from '@/components/auth/signed-in-gate';

const MailIcon = shellIcon('mail');
const LockIcon = shellIcon('lock');
const ClockIcon = shellIcon('clock');
const ArrowRightIcon = shellIcon('arrowRight');

export function VerifyEmailView() {
  const pathname = usePathname();
  const route = pathname || '/verify-email';
  const searchParams = useSearchParams();
  const queryEmail = (searchParams.get('email') || '').trim();
  const deliveryFailed = searchParams.get('delivery') === 'failed';
  const next = searchParams.get('next') || '';
  const sent = searchParams.get('sent') === '1';
  const go = useAuthNavigate('portal');
  const { flash, push, dismiss } = useAuthFlash();
  const { remaining, start } = useCountdown();
  useAuthPaint(route);

  const [email, setEmail] = useState(queryEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; rateLimited: boolean } | null>(null);
  const [sending, setSending] = useState(false);

  const emailRef = useRef<FieldHandle | null>(null);
  const codeRef = useRef<FieldHandle | null>(null);
  const passwordRef = useRef<FieldHandle | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef(false);

  /* verify-email.js:162 — arriving from the register form starts the cooldown. */
  useEffect(() => {
    if (sent) start(60);
  }, [sent, start]);

  useEffect(() => {
    focusOnDesktop(codeRef.current);
  }, []);

  const submit = useCallback(async () => {
    if (pendingRef.current) return;
    setEmailError(null);
    setCodeError(null);
    setPasswordError(null);
    setFailure(null);

    const submitEmail = email.trim();
    const trimmedCode = code.trim();
    if (!submitEmail) {
      setEmailError('请填写校园邮箱');
      shakeField(emailRef.current);
      return;
    }
    if (!/^\d{6}$/.test(trimmedCode)) {
      setCodeError('请输入 6 位数字验证码');
      shakeField(codeRef.current);
      return;
    }
    if (!password) {
      setPasswordError('请输入注册时设置的密码');
      passwordRef.current?.focus();
      return;
    }

    pendingRef.current = true;
    try {
      const payload = await verifyEmail(submitEmail, trimmedCode, password);
      const memberCode = (payload as { memberCode?: string })?.memberCode;
      push({ tone: 'success', title: '验证成功', message: `已登录，你的会员身份码是 ${memberCode || '见会员中心'}。` });
      setPassword('');
      go(safePortalNext(next) ?? '/me', { replace: true });
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      setFailure({
        message: (error as Error).message || '验证失败，请稍后重试。',
        rateLimited: Boolean(apiError?.isRateLimited),
      });
      shake(errorRef.current);
      setCode('');
      codeRef.current?.focus();
    } finally {
      pendingRef.current = false;
    }
  }, [email, code, password, next, go, push]);

  const resend = useCallback(async () => {
    const submitEmail = email.trim();
    if (!submitEmail) {
      setEmailError('请先填写校园邮箱');
      shakeField(emailRef.current);
      return;
    }
    setSending(true);
    try {
      await resendEmailCode(submitEmail, 'register');
      push({ tone: 'success', title: '验证码已重新发送', message: '10 分钟内有效，请查收邮箱。' });
      setCode('');
      start(60);
    } catch (error) {
      const detail = (error instanceof ApiError ? error.detail : null) as { retryAfter?: number } | null;
      if (detail?.retryAfter) start(detail.retryAfter);
      push({ tone: 'warning', title: '发送失败', message: (error as Error).message || '请稍后重试。' });
    } finally {
      setSending(false);
    }
  }, [email, push, start]);

  return (
    <div className="auth-page">
      <header className="stack-3 auth-head">
        <AuthBackLink href="/register">返回注册</AuthBackLink>
        <div className="row-3 row-wrap auth-head__eyebrow">
          <p className="t-label auth-head__label">邮箱验证</p>
          <Badge tone="warning" icon={ClockIcon}>
            验证码 10 分钟内有效
          </Badge>
        </div>
        <h1 className="t-h1 auth-head__title">输入验证码，完成注册</h1>
        <p className="auth-prose">
          {deliveryFailed
            ? '邮件服务暂时未能送达验证码。你可以稍后重发；验证成功后会为你签发唯一的会员身份码，并直接登录活动平台。'
            : '验证码已发送到你填写的校园邮箱。验证通过后会为你签发唯一的会员身份码，并直接登录活动平台。'}
        </p>
      </header>

      <Panel>
        <form
          className="stack-4 auth-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Field
            ref={emailRef}
            label="校园邮箱"
            name="email"
            type="email"
            required
            icon={MailIcon}
            autoComplete="email"
            placeholder="you@smail.nju.edu.cn"
            value={email}
            error={emailError}
            onInput={(event) => setEmail(event.target.value)}
          />
          <Field
            ref={codeRef}
            label="6 位验证码"
            name="code"
            required
            icon={LockIcon}
            placeholder="邮件中的 6 位数字"
            maxLength={6}
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            error={codeError}
            onInput={(event) => setCode(event.target.value)}
          />
          <Field
            ref={passwordRef}
            label="注册时设置的密码"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            maxLength={72}
            hint="邮箱验证码和本次注册密码共同完成验证。"
            value={password}
            error={passwordError}
            onInput={(event) => setPassword(event.target.value)}
          />
          {deliveryFailed ? (
            <Notice tone="warning" title="需要重新发送验证码">
              账号已创建，但首次验证码邮件未送达。请稍后点击“重新发送验证码”；账号完成邮箱验证前不可登录。
            </Notice>
          ) : null}
          <div ref={errorRef} role="alert" hidden={!failure}>
            {failure ? (
              <Notice tone={failure.rateLimited ? 'warning' : 'error'} title="无法完成验证">
                {failure.message}
              </Notice>
            ) : null}
          </div>
          <Button variant="primary" size="lg" block icon={ArrowRightIcon} onClick={() => submit()}>
            验证并登录
          </Button>
          <Button variant="ghost" size="sm" icon={MailIcon} disabled={sending || remaining > 0} onClick={() => resend()}>
            {remaining > 0 ? `${remaining} 秒后可重发` : '重新发送验证码'}
          </Button>
        </form>
      </Panel>

      <AuthFeedback feedback={flash} onDismiss={dismiss} />
    </div>
  );
}