'use client';

/**
 * 修改密码 (`/change-password`) — port of public/app/portal/pages/change-password.js.
 *
 * `requirePortalSession` (main.js:176) is the existing `PortalGate`; this view only
 * runs once a session is confirmed. The profile and the mail-service config are
 * read together (change-password.js:9-12) and a failed config read must not
 * disable the form — only an explicit `enabled:false` does.
 *
 * `changePassword` drops the session inside lib/auth, so the success path always
 * lands on `/login`, never on a signed-in surface.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { shellIcon } from '@/components/shell/icons';
import { ApiError, type ErrorLike } from '@/lib/api';
import { changePassword, getAccountProfile, getRegistrationConfig, sendPasswordChangeCode } from '@/lib/auth';
import { PASSWORD_HINT, passwordPolicyError } from '@njuredcross/shared/password-policy';
import { AuthBackLink, AuthFeedback, useAuthFlash, useAuthPaint, useCountdown } from '@/components/auth/auth-bits';
import { useAuthNavigate } from '@/components/auth/signed-in-gate';

const MailIcon = shellIcon('mail');
const LockIcon = shellIcon('lock');

const DOMAIN_FALLBACK = ['smail.nju.edu.cn', 'nju.edu.cn'];
const CONFIG_FALLBACK = { enabled: true, emailDomains: DOMAIN_FALLBACK };

interface Loaded {
  email: string;
  emailVerified: boolean;
  enabled: boolean;
  emailDomains: string[];
}

export function ChangePasswordView() {
  const pathname = usePathname();
  const route = pathname || '/change-password';
  const go = useAuthNavigate('portal');
  const { flash, push, dismiss } = useAuthFlash();
  const { remaining, start } = useCountdown();
  useAuthPaint(route);

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<ErrorLike | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [feedback, setFeedback] = useState<{ tone: NoticeTone; message: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [changing, setChanging] = useState(false);
  /* Once a cooldown has run the native send button reads 重新发送验证码. */
  const [sentOnce, setSentOnce] = useState(false);

  const codeRef = useRef<FieldHandle | null>(null);
  const passwordRef = useRef<FieldHandle | null>(null);
  const confirmRef = useRef<FieldHandle | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setLoaded(null);
    setLoadError(null);
    void Promise.all([
      getAccountProfile(),
      // Disabling only follows an explicit server answer, not a failed config read.
      getRegistrationConfig().catch(() => CONFIG_FALLBACK),
    ])
      .then(([profile, config]) => {
        if (!alive) return;
        const account = (profile.account ?? {}) as { email?: string; emailVerified?: boolean };
        const domains = config.emailDomains?.length ? config.emailDomains : DOMAIN_FALLBACK;
        setLoaded({
          email: account.email || '',
          emailVerified: Boolean(account.emailVerified),
          enabled: config.enabled !== false,
          emailDomains: domains,
        });
      })
      .catch((error: unknown) => {
        if (alive) setLoadError(error as ErrorLike);
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const verified = Boolean(loaded?.emailVerified && loaded.emailDomains.includes(loaded.email.split('@')[1]));
  const enabled = Boolean(verified && loaded?.enabled);

  const cooldown = useCallback(
    (seconds: unknown) => {
      // change-password.js:34 — ceil, and never less than one second.
      setSentOnce(true);
      start(Math.max(1, Math.ceil(Number(seconds) || 60)));
    },
    [start],
  );

  const sendCode = useCallback(async () => {
    if (!enabled || sending || changing || remaining > 0) return;
    setSending(true);
    try {
      const result = (await sendPasswordChangeCode()) as { message?: string; retryAfter?: number };
      if (!aliveRef.current) return;
      setFeedback({ tone: 'info', message: result.message ?? '' });
      cooldown(result.retryAfter);
    } catch (error) {
      if (!aliveRef.current) return;
      setFeedback({ tone: 'error', message: (error as Error).message || '验证码发送失败，请稍后重试。' });
      const detail = (error instanceof ApiError ? error.detail : null) as { retryAfter?: number } | null;
      if (detail?.retryAfter) cooldown(detail.retryAfter);
    } finally {
      setSending(false);
    }
  }, [enabled, sending, changing, remaining, cooldown]);

  const submitChange = useCallback(async () => {
    if (!enabled || sending || changing) return;
    setFailure(null);
    setErrors({});
    const trimmedCode = code.trim();
    if (!/^\d{6}$/.test(trimmedCode)) {
      setErrors({ code: '请输入 6 位数字验证码' });
      codeRef.current?.focus();
      return;
    }
    const policyError = passwordPolicyError(password);
    if (policyError) {
      setErrors({ password: policyError });
      passwordRef.current?.focus();
      return;
    }
    if (password !== confirm) {
      setErrors({ confirm: '两次输入的新密码不一致' });
      confirmRef.current?.focus();
      return;
    }

    setChanging(true);
    try {
      const result = (await changePassword(trimmedCode, password)) as { securityNoticeSent?: boolean };
      setPassword('');
      setConfirm('');
      setCode('');
      push({
        tone: 'success',
        title: '密码已修改',
        message: result.securityNoticeSent
          ? '已发送改密通知，全部旧登录会话已失效，请重新登录。'
          : '全部旧登录会话已失效，请重新登录。改密通知邮件暂未送达。',
      });
      go('/login', { replace: true });
    } catch (error) {
      if (!aliveRef.current) return;
      setFailure((error as Error).message || '修改失败，请稍后重试。');
    } finally {
      setChanging(false);
    }
  }, [enabled, sending, changing, code, password, confirm, push, go]);

  if (loadError) {
    return (
      <div className="auth-page">
        <ErrorState
          title="无法读取账号信息"
          error={loadError}
          onRetry={() => setReloadKey((key) => key + 1)}
          onBack={() => go('/me')}
        />
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className="auth-page">
        <div className="stack-4" role="status" aria-label="正在读取账号与验证码服务状态">
          <SkeletonBlock className="min-h-16" />
          <SkeletonBlock />
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <header className="stack-3 auth-head">
        <AuthBackLink href="/me">返回会员中心</AuthBackLink>
        <h1 className="t-h1 auth-head__title">验证邮箱后修改密码</h1>
        <p className="auth-prose">修改成功后请使用新密码重新登录。</p>
      </header>

      <Panel>
        <form
          className="stack-4 auth-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submitChange();
          }}
        >
          <Field
            label={verified ? '已验证邮箱' : '账号邮箱'}
            name="email"
            type="email"
            value={loaded.email}
            autoComplete="email"
            readOnly
          />
          {!verified ? <Notice tone="warning">校园邮箱尚未验证。</Notice> : null}
          {verified && !loaded.enabled ? <Notice tone="warning">验证码邮件服务暂不可用。</Notice> : null}
          <Button
            variant="secondary"
            icon={MailIcon}
            disabled={!enabled || sending || changing || remaining > 0}
            onClick={() => sendCode()}
          >
            {remaining > 0 ? `${remaining} 秒后可重发` : sentOnce ? '重新发送验证码' : '发送修改密码验证码'}
          </Button>
          <div className="auth-feedback-inline" aria-live="polite">
            {feedback ? <Notice tone={feedback.tone}>{feedback.message}</Notice> : null}
          </div>
          <Field
            ref={codeRef}
            label="6 位修改密码验证码"
            name="code"
            required
            maxLength={6}
            autoComplete="one-time-code"
            inputMode="numeric"
            placeholder="请输入邮件中的验证码"
            value={code}
            error={errors.code}
            onInput={(event) => setCode(event.target.value)}
          />
          <Field
            ref={passwordRef}
            label="新密码"
            name="password"
            type="password"
            required
            autoComplete="new-password"
            maxLength={72}
            placeholder="至少 8 位，包含大小写字母、数字和符号"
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
          <p className="t-caption t-muted">
            {`验证码 10 分钟内有效，仅限本账号修改密码；重新发送后旧验证码失效。${PASSWORD_HINT} 新密码不能与当前密码相同。`}
          </p>
          <div role="alert" hidden={!failure}>
            {failure ? <Notice tone="error">{failure}</Notice> : null}
          </div>
          <Button
            variant="primary"
            block
            icon={LockIcon}
            disabled={!enabled || sending || changing}
            onClick={() => submitChange()}
          >
            验证邮箱并修改密码
          </Button>
        </form>
      </Panel>

      <AuthFeedback feedback={flash} onDismiss={dismiss} />
    </div>
  );
}