'use client';

/**
 * 找回密码 (`/reset-password`) — port of public/app/portal/pages/reset-password.js.
 *
 * No route guard (main.js:174). A failed config read must not disable recovery
 * (reset-password.js:9-11): the server still answers 503 when the mail service is
 * genuinely unavailable. Resetting drops the session inside `lib/auth`, then the
 * page lands on `/login` — never on a signed-in surface.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { shellIcon } from '@/components/shell/icons';
import { ApiError } from '@/lib/api';
import { getRegistrationConfig, resendEmailCode, resetPassword } from '@/lib/auth';
import { PASSWORD_HINT, passwordPolicyError } from '@njuredcross/shared/password-policy';
import { AuthBackLink, AuthFeedback, focusOnDesktop, useAuthFlash, useAuthPaint, useCountdown } from '@/components/auth/auth-bits';
import { useAuthNavigate } from '@/components/auth/signed-in-gate';

const MailIcon = shellIcon('mail');

const CONFIG_FALLBACK = { enabled: true, minimumPasswordLength: 8 };

export function ResetPasswordView() {
  const pathname = usePathname();
  const route = pathname || '/reset-password';
  const go = useAuthNavigate('portal');
  const { flash, push, dismiss } = useAuthFlash();
  const { remaining, start } = useCountdown();
  useAuthPaint(route);

  const [config, setConfig] = useState<{ enabled: boolean; minimumPasswordLength: number } | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [feedback, setFeedback] = useState<{ tone: NoticeTone; message: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  /* Once a cooldown has run the native button reads 重新发送验证码, not the first-send label. */
  const [sentOnce, setSentOnce] = useState(false);

  const emailRef = useRef<FieldHandle | null>(null);
  const codeRef = useRef<FieldHandle | null>(null);
  const passwordRef = useRef<FieldHandle | null>(null);
  const confirmRef = useRef<FieldHandle | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const resettingRef = useRef(false);

  useEffect(() => {
    let alive = true;
    void getRegistrationConfig()
      .then((payload) => {
        if (alive) setConfig({ enabled: payload.enabled !== false, minimumPasswordLength: payload.minimumPasswordLength || 8 });
      })
      .catch(() => {
        if (alive) setConfig(CONFIG_FALLBACK);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    focusOnDesktop(emailRef.current);
  }, []);

  const sendCode = useCallback(async () => {
    if (sending || remaining > 0 || config?.enabled === false) return;
    setErrors((current) => ({ ...current, email: null }));
    const submitEmail = email.trim();
    if (!submitEmail) {
      setErrors((current) => ({ ...current, email: '请填写校园邮箱' }));
      emailRef.current?.focus();
      return;
    }
    setSending(true);
    try {
      const result = await resendEmailCode(submitEmail, 'reset');
      const payload = result as { message?: string; retryAfter?: number };
      setFeedback({ tone: 'info', message: payload.message ?? '' });
      setSentOnce(true);
      start(payload.retryAfter || 60);
    } catch (error) {
      const detail = (error instanceof ApiError ? error.detail : null) as { retryAfter?: number } | null;
      setFeedback({ tone: 'error', message: (error as Error).message });
      if (detail?.retryAfter) {
        setSentOnce(true);
        start(detail.retryAfter);
      }
    } finally {
      setSending(false);
    }
  }, [sending, remaining, config, email, start]);

  const reset = useCallback(async () => {
    if (resettingRef.current || config?.enabled === false) return;
    setFailure(null);
    setErrors({});
    const submitEmail = email.trim();
    const trimmedCode = code.trim();
    if (!submitEmail) {
      setErrors({ email: '请填写校园邮箱' });
      emailRef.current?.focus();
      return;
    }
    if (!/^\d{6}$/.test(trimmedCode)) {
      setErrors({ code: '请输入 6 位重置验证码' });
      codeRef.current?.focus();
      return;
    }
    const passwordError = passwordPolicyError(password);
    if (passwordError) {
      setErrors({ password: passwordError });
      passwordRef.current?.focus();
      return;
    }
    if (password !== confirm) {
      setErrors({ confirm: '两次输入的密码不一致' });
      confirmRef.current?.focus();
      return;
    }

    resettingRef.current = true;
    try {
      await resetPassword(submitEmail, trimmedCode, password);
      setPassword('');
      setConfirm('');
      setCode('');
      push({ tone: 'success', title: '密码已重置', message: '旧会话已失效，请使用新密码登录。' });
      go('/login', { replace: true });
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      resettingRef.current = false;
    }
  }, [config, email, code, password, confirm, push, go]);

  if (!config) {
    return (
      <div className="auth-page">
        <div className="stack-4" role="status" aria-label="正在读取验证码服务状态">
          <SkeletonBlock className="min-h-16" />
          <SkeletonBlock />
        </div>
      </div>
    );
  }

  const blocked = config.enabled === false;
  const min = config.minimumPasswordLength || 8;

  return (
    <div className="auth-page">
      <header className="stack-3 auth-head">
        <AuthBackLink href="/login">返回登录</AuthBackLink>
        <h1 className="t-h1 auth-head__title">通过校园邮箱找回密码</h1>
        <p className="auth-prose">适用于已完成邮箱验证的学生账号。查收重置验证码后设置新密码；管理员账号请联系核心负责人处理。</p>
      </header>

      <Panel>
        <form
          className="stack-4 auth-form"
          onSubmit={(event) => {
            event.preventDefault();
            void reset();
          }}
        >
          <Field
            ref={emailRef}
            label="校园邮箱"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@smail.nju.edu.cn"
            value={email}
            error={errors.email}
            onInput={(event) => setEmail(event.target.value)}
          />
          <Button variant="ghost" icon={MailIcon} disabled={blocked || sending || remaining > 0} onClick={() => sendCode()}>
            {remaining > 0 ? `${remaining} 秒后可重发` : sentOnce ? '重新发送验证码' : '获取重置验证码'}
          </Button>
          <div className="auth-feedback-inline" aria-live="polite">
            {feedback ? <Notice tone={feedback.tone}>{feedback.message}</Notice> : null}
          </div>
          <Field
            ref={codeRef}
            label="6 位重置验证码"
            name="code"
            required
            maxLength={6}
            autoComplete="one-time-code"
            inputMode="numeric"
            value={code}
            error={errors.code}
            onInput={(event) => setCode(event.target.value)}
          />
          <Field
            ref={passwordRef}
            label="设置新密码"
            name="password"
            type="password"
            required
            autoComplete="new-password"
            maxLength={72}
            placeholder={`至少 ${min} 位`}
            value={password}
            error={errors.password}
            onInput={(event) => setPassword(event.target.value)}
          />
          <Field
            ref={confirmRef}
            label="再次输入新密码"
            name="confirm"
            type="password"
            required
            autoComplete="new-password"
            maxLength={72}
            value={confirm}
            error={errors.confirm}
            onInput={(event) => setConfirm(event.target.value)}
          />
          <p className="t-caption t-muted">{`验证码 10 分钟内有效，仅最新验证码可用。${PASSWORD_HINT} 重置后需要重新登录。`}</p>
          {blocked ? <Notice tone="warning">验证码邮件服务暂不可用，请稍后再试。</Notice> : null}
          <div ref={errorRef} role="alert" hidden={!failure}>
            {failure ? <Notice tone="error">{failure}</Notice> : null}
          </div>
          <Button variant="primary" block disabled={blocked} onClick={() => reset()}>
            重置密码
          </Button>
        </form>
      </Panel>

      <AuthFeedback feedback={flash} onDismiss={dismiss} />
    </div>
  );
}