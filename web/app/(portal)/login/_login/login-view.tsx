'use client';

/**
 * 活动平台登录 (`/login`) — port of public/app/portal/pages/login.js.
 *
 * Guard: `redirectIfSignedIn` (main.js:171), shared with `/register` and
 * `/console/login` through `SignedInGate`. One account system serves both
 * surfaces; the role on the account decides which one opens after sign-in.
 *
 * `?next=` is honoured verbatim: a console account may keep a `/console…`
 * destination, a member is always filtered through `safePortalNext`, and the
 * fallback is the account's own surface. The register link and the
 * `email_verification_required` hop both carry the *portal-safe* next.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { Modal } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { ApiError, getSessionState } from '@/lib/api';
import { login } from '@/lib/auth';
import { shake } from '@/lib/motion';
import { AuthBackLink, AuthFeedback, focusOnDesktop, shakeField, useAuthFlash, useAuthPaint } from '@/components/auth/auth-bits';
import { campusLoginIdentifier, DEFAULT_DOMAIN, DOMAIN_OPTIONS, safeLoginNext, safePortalNext } from '@/components/auth/auth-flow';
import { useAuthNavigate } from '@/components/auth/signed-in-gate';

const UserIcon = shellIcon('user');
const LockIcon = shellIcon('lock');
const ArrowRightIcon = shellIcon('arrowRight');

const REMINDER_KEY = 'njurc:registration-reminder:v1';
let reminderShown = false;

const PROTECTED: readonly (readonly [string, string])[] = [
  ['活动报名与候补', '报名需要账号身份，报名记录会归属到你的账号下，随时可查。'],
  ['物资借用申请', '借用与归还责任需要绑定到明确的申请人，避免匿名申请无法追溯。'],
  ['内容投稿', '投稿的审核结论会回到你的账号，无需再靠邮箱翻找结果。'],
  ['温暖连接登记', '参加意愿与退出操作都记在账号上，随时可以自行管理。'],
];

const MODE_OPTIONS = [
  { value: 'campus', label: '学号＋校园邮箱后缀' },
  { value: 'other', label: '其他已有账号方式' },
];

export function LoginView() {
  const pathname = usePathname();
  const route = pathname || '/login';
  const searchParams = useSearchParams();
  const next = searchParams.get('next') || '';
  const portalNext = safePortalNext(next) ?? '/me';
  const registerHref = `/register?next=${encodeURIComponent(portalNext)}`;
  const go = useAuthNavigate('portal');
  const { flash, push, dismiss } = useAuthFlash();
  useAuthPaint(route);

  const [mode, setMode] = useState('campus');
  const [username, setUsername] = useState('');
  const [domain, setDomain] = useState(DEFAULT_DOMAIN);
  const [alternate, setAlternate] = useState('');
  const [password, setPassword] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; rateLimited: boolean } | null>(null);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [remember, setRemember] = useState(false);

  const usernameRef = useRef<FieldHandle | null>(null);
  const passwordRef = useRef<FieldHandle | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef(false);

  const submit = useCallback(async () => {
    if (pendingRef.current) return;
    setUsernameError(null);
    setPasswordError(null);
    setFailure(null);

    let identifier: string;
    try {
      identifier = mode === 'campus' ? campusLoginIdentifier(username, domain) : alternate.trim();
    } catch (error) {
      setUsernameError((error as Error).message);
      usernameRef.current?.focus();
      return;
    }
    if (!identifier) {
      setUsernameError('请输入账号');
      shakeField(usernameRef.current);
      usernameRef.current?.focus();
      return;
    }
    if (!password) {
      setPasswordError('请输入密码');
      shakeField(passwordRef.current);
      passwordRef.current?.focus();
      return;
    }

    pendingRef.current = true;
    try {
      const payload = await login(identifier, password);
      const consoleAccess = payload?.user?.consoleAccess === true;
      push({
        tone: 'success',
        title: '登录成功',
        message: consoleAccess ? '该账号同时具备管理平台权限。' : '已进入活动平台。',
      });
      const target = safeLoginNext(next, consoleAccess) || (consoleAccess ? '/console/overview' : '/me');
      go(target, { replace: true });
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      if (apiError?.code === 'email_verification_required') {
        const detail = apiError.detail as { email?: string } | null;
        go(`/verify-email?email=${encodeURIComponent(detail?.email || identifier)}&next=${encodeURIComponent(portalNext)}`);
        return;
      }
      const rateLimited = Boolean(apiError?.isRateLimited);
      setFailure({ message: (error as Error).message || '登录失败，请稍后重试。', rateLimited });
      shake(errorRef.current);
      setPassword('');
      passwordRef.current?.focus();
    } finally {
      pendingRef.current = false;
    }
  }, [mode, username, domain, alternate, password, next, portalNext, go, push]);

  /* login.js:178-208 — the first-visit reminder, once per tab and never again
     after 不再提示. Storage failures leave the reminder usable. */
  useEffect(() => {
    if (getSessionState().authenticated || reminderShown) return;
    try {
      if (localStorage.getItem(REMINDER_KEY) === 'dismissed' || sessionStorage.getItem(REMINDER_KEY) === 'shown') return;
    } catch {
      /* The reminder remains usable when browser storage is unavailable. */
    }
    reminderShown = true;
    try {
      sessionStorage.setItem(REMINDER_KEY, 'shown');
    } catch {
      /* Best effort for this tab. */
    }
    setReminderOpen(true);
  }, []);

  useEffect(() => {
    focusOnDesktop(usernameRef.current);
  }, []);

  const closeReminder = useCallback(() => {
    setReminderOpen(false);
    if (remember) {
      try {
        localStorage.setItem(REMINDER_KEY, 'dismissed');
      } catch {
        /* Closing is always available. */
      }
    }
    focusOnDesktop(usernameRef.current);
  }, [remember]);

  return (
    <div className="auth-page">
      <header className="stack-3 auth-head">
        <AuthBackLink href="/">返回首页</AuthBackLink>
        <div className="row-3 row-wrap auth-head__eyebrow">
          <p className="t-label auth-head__label">活动平台登录</p>
          <Badge tone="warning" icon={LockIcon}>
            报名与投稿需要账号
          </Badge>
        </div>
        <h1 className="t-h1 auth-head__title">登录后管理你的参与记录</h1>
        <p className="auth-prose">
          浏览活动、了解物资借用规则与温暖连接计划无需登录。登录用于提交报名、借用、投稿与参加登记，并让你在会员中心里看到这些记录的最新状态。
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
            label="登录方式"
            name="loginMode"
            value={mode}
            options={MODE_OPTIONS}
            onInput={(event) => setMode(event.target.value)}
          />
          {mode === 'campus' ? (
            <>
              <Field
                ref={usernameRef}
                label="学号"
                name="username"
                required
                icon={UserIcon}
                autoComplete="username"
                placeholder="请输入本人学号"
                maxLength={80}
                value={username}
                error={usernameError}
                onInput={(event) => setUsername(event.target.value)}
              />
              <Field
                label="校园邮箱后缀"
                name="emailDomain"
                value={domain}
                options={DOMAIN_OPTIONS}
                onInput={(event) => setDomain(event.target.value)}
              />
            </>
          ) : (
            <Field
              ref={usernameRef}
              label="邮箱 / 姓名 / 原管理账号"
              name="alternate"
              autoComplete="username"
              placeholder="已有账号可使用原登录方式"
              required
              value={alternate}
              error={usernameError}
              onInput={(event) => setAlternate(event.target.value)}
            />
          )}
          <Field
            ref={passwordRef}
            label="密码"
            name="password"
            type="password"
            required
            icon={LockIcon}
            autoComplete="current-password"
            value={password}
            error={passwordError}
            onInput={(event) => setPassword(event.target.value)}
          />
          <p className="t-caption t-muted">
            填写学号后自动补全校园邮箱。请选择注册时的邮箱后缀；姓名、完整邮箱及原管理账号可通过“其他已有账号方式”登录。
          </p>
          <div ref={errorRef} role="alert" hidden={!failure}>
            {failure ? (
              <Notice tone={failure.rateLimited ? 'warning' : 'error'} title={failure.rateLimited ? '登录尝试过多' : '无法登录'}>
                {failure.message}
              </Notice>
            ) : null}
          </div>
          <Button variant="primary" size="lg" block icon={ArrowRightIcon} onClick={() => submit()}>
            登录活动平台
          </Button>
          <div className="row-3 row-wrap">
            <Badge tone="accent" icon={UserIcon}>
              学生账号
            </Badge>
            <span className="t-caption">还没有账号？用校园邮箱即可自助注册。</span>
          </div>
          <div className="row-3 row-wrap">
            <span className="t-caption t-muted">首次使用？</span>
            <span className="spacer" />
            <ButtonLink variant="ghost" size="sm" icon={UserIcon} href={registerHref}>
              注册新账号
            </ButtonLink>
            <ButtonLink variant="ghost" size="sm" href="/reset-password">
              忘记密码
            </ButtonLink>
          </div>
        </form>
      </Panel>

      <Panel>
        <div className="stack-4">
          <p className="t-label auth-head__label">登录后可以做什么</p>
          <dl className="auth-dl">
            {PROTECTED.map(([term, description]) => (
              <div key={term} className="auth-dl__row">
                <dt className="t-caption t-muted">{term}</dt>
                <dd className="t-secondary">
                  <span>{description}</span>
                </dd>
              </div>
            ))}
          </dl>
          <hr className="auth-divider" />
          <div className="row-3 row-wrap">
            <span className="t-caption t-muted">管理人员请走专用入口。</span>
            <span className="spacer" />
            <ButtonLink variant="ghost" size="sm" icon={LockIcon} href="/console/login">
              前往管理平台登录
            </ButtonLink>
          </div>
        </div>
      </Panel>

      <Modal
        open={reminderOpen}
        onOpenChange={(open) => {
          if (!open) closeReminder();
        }}
        title="注册你的平台账号"
        width={440}
        className="auth-reminder"
        footer={
          <>
            {/* Native routes every close through onClose (login.js:201-204), so the
                footer buttons persist 不再提示 and restore focus too. */}
            <Button onClick={closeReminder}>继续登录</Button>
            <Button
              variant="primary"
              onClick={() => {
                closeReminder();
                go(registerHref);
              }}
            >
              去注册
            </Button>
          </>
        }
      >
        <div className="stack-4">
          <div className="stack-2">
            <p className="auth-prose">第一次来？用校园邮箱注册账号，即可报名活动、借用物资，并随时查看参与记录。</p>
            <p className="t-caption t-muted">已有账号直接用注册时设置的密码登录。</p>
          </div>
          <Checkbox label="不再提示" checked={remember} onCheckedChange={(value) => setRemember(value === true)} />
        </div>
      </Modal>

      <AuthFeedback feedback={flash} onDismiss={dismiss} />
    </div>
  );
}