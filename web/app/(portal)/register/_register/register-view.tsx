'use client';

/**
 * 注册活动平台账号 (`/register`) — port of public/app/portal/pages/register.js.
 *
 * Guard: `redirectIfSignedIn` (main.js:172). The campus mailbox is the identity
 * anchor: the address is `${studentId}@${emailDomain}` (server: lib/identity/api.js:180),
 * the account only becomes usable after the code is verified, and verification
 * is what signs it in — so this page never adopts a session itself.
 *
 * A failed config read is a network symptom, never evidence that signup is
 * closed (register.js:29-40): the form stays usable and says so.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { Modal } from '@/components/ui/overlay';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { shellIcon } from '@/components/shell/icons';
import { ApiError } from '@/lib/api';
import { getRegistrationConfig, registerAccount, type RegistrationConfig } from '@/lib/auth';
import { shake } from '@/lib/motion';
import { PASSWORD_HINT, passwordPolicyError, registrationProfileError } from '@njuredcross/shared/password-policy';
import { AuthBackLink, AuthFeedback, focusOnDesktop, shakeField, useAuthFlash, useAuthPaint } from '@/components/auth/auth-bits';
import { DEFAULT_DOMAIN, DOMAIN_OPTIONS, requiresStaffDeclaration, safePortalNext, type StaffAnswer } from '@/components/auth/auth-flow';
import { useAuthNavigate } from '@/components/auth/signed-in-gate';

const UserIcon = shellIcon('user');
const LockIcon = shellIcon('lock');
const MailIcon = shellIcon('mail');
const ArrowRightIcon = shellIcon('arrowRight');

const CONFIG_FALLBACK: RegistrationConfig = {
  enabled: true,
  minimumPasswordLength: 8,
  maximumPasswordLength: 72,
  passwordHint: PASSWORD_HINT,
  emailDomains: ['smail.nju.edu.cn', 'nju.edu.cn'],
  staffEmailDomains: [],
  expiresInSeconds: 600,
  resendAfterSeconds: 60,
  message: '',
};

const STEPS = [
  '填写学号、真实姓名，选择校园邮箱后缀，并设置密码；',
  '查收验证码邮件（10 分钟内有效）；',
  '输入验证码完成验证，随即获得会员身份码并自动登录。',
];

export function RegisterView() {
  const pathname = usePathname();
  const route = pathname || '/register';
  const searchParams = useSearchParams();
  const next = safePortalNext(searchParams.get('next')) ?? '/me';
  const go = useAuthNavigate('portal');
  const { flash, push, dismiss } = useAuthFlash();
  useAuthPaint(route);

  const [config, setConfig] = useState<RegistrationConfig | null>(null);
  const [configUnavailable, setConfigUnavailable] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [realName, setRealName] = useState('');
  const [domain, setDomain] = useState(DEFAULT_DOMAIN);
  const [notificationEmail, setNotificationEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [failure, setFailure] = useState<{ message: string; rateLimited: boolean } | null>(null);
  const [staffOpen, setStaffOpen] = useState(false);

  const studentIdRef = useRef<FieldHandle | null>(null);
  const realNameRef = useRef<FieldHandle | null>(null);
  const notificationRef = useRef<FieldHandle | null>(null);
  const passwordRef = useRef<FieldHandle | null>(null);
  const confirmRef = useRef<FieldHandle | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef(false);
  const staffAnswers = useRef(new Map<string, StaffAnswer>());
  const staffResolver = useRef<((value: StaffAnswer | null) => void) | null>(null);

  useEffect(() => {
    let alive = true;
    void getRegistrationConfig()
      .then((payload) => {
        if (alive) setConfig(payload);
      })
      .catch(() => {
        if (!alive) return;
        setConfigUnavailable(true);
        setConfig(CONFIG_FALLBACK);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    focusOnDesktop(studentIdRef.current);
  }, []);

  const settleStaff = useCallback((value: StaffAnswer | null) => {
    const resolve = staffResolver.current;
    staffResolver.current = null;
    setStaffOpen(false);
    resolve?.(value);
  }, []);

  const confirmStaff = useCallback(
    () =>
      new Promise<StaffAnswer | null>((resolve) => {
        staffResolver.current = resolve;
        setStaffOpen(true);
      }),
    [],
  );

  const submit = useCallback(async () => {
    const registration = config ?? CONFIG_FALLBACK;
    if (registration.enabled === false || pendingRef.current) return;
    setErrors({});
    setFailure(null);

    const emailDomain = domain;
    const trimmedId = studentId.trim();
    const email = `${trimmedId}@${emailDomain}`;
    const trimmedName = realName.trim();
    const trimmedNotification = notificationEmail.trim();

    const notificationControl = notificationRef.current?.control;
    if (notificationControl && !notificationControl.reportValidity()) return;
    if (trimmedNotification && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedNotification)) {
      setErrors({ notificationEmail: '请填写有效的收信邮箱，或留空使用校园邮箱。' });
      notificationRef.current?.focus();
      return;
    }
    const profileError = registrationProfileError(trimmedName, trimmedId);
    if (profileError) {
      const target = profileError.includes('学号') ? 'studentId' : 'realName';
      setErrors({ [target]: profileError });
      (target === 'studentId' ? studentIdRef : realNameRef).current?.focus();
      return;
    }
    if (!password) {
      setErrors({ password: '请设置密码' });
      shakeField(passwordRef.current);
      return;
    }
    const passwordError = passwordPolicyError(password);
    if (passwordError) {
      setErrors({ password: passwordError });
      passwordRef.current?.focus();
      return;
    }
    if (confirm !== password) {
      setErrors({ confirmPassword: '两次输入的密码不一致' });
      confirmRef.current?.focus();
      return;
    }

    pendingRef.current = true;
    try {
      let staffDeclared: StaffAnswer = '未确认';
      if (requiresStaffDeclaration(email, registration.staffEmailDomains)) {
        const answer = staffAnswers.current.get(email) ?? (await confirmStaff());
        // Cancelling the declaration aborts the submit; the server would answer
        // staff_confirmation_required anyway (lib/identity/api.js:332).
        if (!answer) return;
        staffDeclared = answer;
        staffAnswers.current.set(email, answer);
      }
      const payload = await registerAccount({
        emailDomain,
        password,
        realName: trimmedName,
        studentId: trimmedId,
        notificationEmail: trimmedNotification,
        staffDeclared,
      });
      const deliveryFailed = (payload as { deliveryStatus?: string })?.deliveryStatus === 'failed';
      if (deliveryFailed) {
        push({ tone: 'warning', title: '账号已创建，邮件未送达', message: '请在验证页稍后重发验证码；验证前账号不可登录。' });
      } else {
        push({ tone: 'success', title: '注册成功', message: `验证码已发送到 ${email}，10 分钟内有效。` });
      }
      setPassword('');
      setConfirm('');
      const deliveryQuery = deliveryFailed ? '&delivery=failed' : '';
      go(`/verify-email?email=${encodeURIComponent(email)}&sent=1&next=${encodeURIComponent(next)}${deliveryQuery}`, { replace: true });
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      setFailure({
        message: (error as Error).message || '注册失败，请稍后重试。',
        rateLimited: Boolean(apiError?.isRateLimited),
      });
      shake(errorRef.current);
    } finally {
      pendingRef.current = false;
    }
  }, [config, domain, studentId, realName, notificationEmail, password, confirm, next, go, push, confirmStaff]);

  if (!config) {
    return (
      <div className="auth-page">
        <div className="stack-4" role="status" aria-label="正在读取注册配置">
          <SkeletonBlock className="min-h-16" />
          <SkeletonBlock />
        </div>
      </div>
    );
  }

  const blocked = config.enabled === false;
  const minimumPasswordLength = Number(config.minimumPasswordLength) || 8;
  const domainHint = (config.emailDomains?.length ? config.emailDomains : CONFIG_FALLBACK.emailDomains)
    .map((value) => `@${value}`)
    .join(' 或 ');
  const smailHint = `注册邮箱须为 ${domainHint}，验证码会发送到该邮箱。`;
  const trimmedId = studentId.trim();
  const emailPreview = trimmedId ? `验证码将发送至：${trimmedId}@${domain}` : '填写学号后将自动生成校园邮箱。';

  return (
    <div className="auth-page">
      <header className="stack-3 auth-head">
        <AuthBackLink href="/login">返回登录</AuthBackLink>
        <div className="row-3 row-wrap auth-head__eyebrow">
          <p className="t-label auth-head__label">注册活动平台账号</p>
          <Badge tone="warning" icon={UserIcon}>
            报名 · 投稿 · 温暖连接
          </Badge>
        </div>
        <h1 className="t-h1 auth-head__title">用校园邮箱创建你的账号</h1>
        <p className="auth-prose">
          注册后即可在线报名活动、申请物资借用、投递内容与参加温暖连接计划。每位同学拥有唯一的会员身份码，所有记录都归属到你的账号下。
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
            ref={studentIdRef}
            label="学号"
            name="studentId"
            required
            maxLength={20}
            autoComplete="username"
            inputMode="numeric"
            placeholder="请填写本人真实学号"
            value={studentId}
            error={errors.studentId}
            onInput={(event) => setStudentId(event.target.value)}
          />
          <Field
            ref={realNameRef}
            label="真实姓名"
            name="realName"
            required
            maxLength={40}
            autoComplete="name"
            placeholder="请填写本人真实姓名"
            value={realName}
            error={errors.realName}
            onInput={(event) => setRealName(event.target.value)}
          />
          <Field
            label="校园邮箱后缀"
            name="emailDomain"
            value={domain}
            options={DOMAIN_OPTIONS}
            onInput={(event) => setDomain(event.target.value)}
          />
          <p className="t-caption t-muted" aria-live="polite">
            {emailPreview}
          </p>
          <p className="t-caption t-muted">
            身份资料仅需填写学号和真实姓名，校园邮箱自动生成；手机号等资料可在会员中心补全。重名时请使用学号或邮箱登录。
          </p>
          <Field
            ref={notificationRef}
            label="收信邮箱（选填）"
            name="notificationEmail"
            type="email"
            maxLength={160}
            autoComplete="email"
            placeholder="留空则使用校园邮箱接收通知"
            hint="平台通知邮件将发到此邮箱；留空时使用校园邮箱。注册验证码仍只发送到校园邮箱，此邮箱不用于登录或找回密码。"
            value={notificationEmail}
            error={errors.notificationEmail}
            onInput={(event) => setNotificationEmail(event.target.value)}
          />
          <Field
            ref={passwordRef}
            label="设置密码"
            name="password"
            type="password"
            required
            icon={LockIcon}
            autoComplete="new-password"
            maxLength={72}
            placeholder={`至少 ${minimumPasswordLength} 位`}
            value={password}
            error={errors.password}
            onInput={(event) => setPassword(event.target.value)}
          />
          <Field
            ref={confirmRef}
            label="再次输入密码"
            name="confirmPassword"
            type="password"
            required
            autoComplete="new-password"
            maxLength={72}
            value={confirm}
            error={errors.confirmPassword}
            onInput={(event) => setConfirm(event.target.value)}
          />
          <p className="t-caption t-muted">{`${PASSWORD_HINT} 完成邮箱验证前账号不可登录。`}</p>
          {blocked ? (
            <Notice tone="warning" title="注册通道暂未开放">
              {config.message}
            </Notice>
          ) : null}
          {configUnavailable ? (
            <Notice tone="warning" title="网络连接不稳定">
              暂时无法确认注册服务状态，仍可直接提交；若提交失败请检查网络后重试。
            </Notice>
          ) : null}
          <div ref={errorRef} role="alert" hidden={!failure}>
            {failure ? (
              <Notice tone={failure.rateLimited ? 'warning' : 'error'} title="无法完成注册">
                {failure.message}
              </Notice>
            ) : null}
          </div>
          <Button variant="primary" size="lg" block icon={ArrowRightIcon} disabled={blocked} onClick={() => submit()}>
            注册并获取验证码
          </Button>
          <div className="row-3 row-wrap">
            <Badge tone="accent" icon={MailIcon}>
              强绑定校园邮箱
            </Badge>
            <span className="t-caption">{smailHint}</span>
          </div>
        </form>
      </Panel>

      <Panel>
        <div className="stack-4">
          <p className="t-label auth-head__label">注册流程</p>
          <ol className="stack-2 auth-prose auth-steps">
            {STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <hr className="auth-divider" />
          <div className="row-3 row-wrap">
            <span className="t-caption t-muted">已有账号？</span>
            <span className="spacer" />
            <ButtonLink variant="ghost" size="sm" icon={ArrowRightIcon} href="/login">
              直接登录
            </ButtonLink>
          </div>
        </div>
      </Panel>

      <Modal
        open={staffOpen}
        onOpenChange={(open) => {
          if (!open) settleStaff(null);
        }}
        title="是否为教职工"
        footer={
          <>
            <Button onClick={() => settleStaff(null)}>取消</Button>
            <Button onClick={() => settleStaff('否')}>否，我不是教职工</Button>
            <Button variant="primary" onClick={() => settleStaff('是')}>
              是，我是教职工
            </Button>
          </>
        }
      >
        <p className="auth-prose">你选择的邮箱后缀需要确认身份。你是否为教职工？</p>
      </Modal>

      <AuthFeedback feedback={flash} onDismiss={dismiss} />
    </div>
  );
}