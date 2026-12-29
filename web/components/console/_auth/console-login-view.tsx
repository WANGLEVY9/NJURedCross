'use client';

/**
 * 运营端登录 (`/console/login`) — port of public/app/console/pages/login.js.
 *
 * Guard: `redirectIfSignedIn` (main.js:178), shared with `/login` and `/register`
 * through `SignedInGate`. The page returns `chrome:false` natively (:156), so it
 * lives in the `(console-auth)` route group instead of under ConsoleShell.
 *
 * Composition follows the web `/login` house pattern (`auth-page` + Panels), not
 * native's split `gate--studio` illustration: the two sign-in screens are one
 * design family, and the frozen primitives already carry the focus, overlay and
 * touch-target language the native gate art was built around.
 *
 * Two deliberate differences from native, both house-wide rather than local:
 *  - the card's `返回公众端首页` link is dropped because the header back link
 *    already goes to `/` (native carries both; web `/login` carries one).
 *  - `handoffFlash` writes the key the *native* shell replays on boot
 *    (main.js:377). web has no toast host that survives a route change, so the
 *    in-page notice is the only announcement that always renders.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import { Button, ButtonLink, IconButton } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { Drawer } from '@/components/ui/overlay';
import { ThemePicker } from '@/components/ui/theme-picker';
import { ShellLink } from '@/components/shell/shell-link';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { ApiError } from '@/lib/api';
import { login } from '@/lib/auth';
import { shake } from '@/lib/motion';
import { AuthBackLink, AuthFeedback, focusOnDesktop, handoffFlash, shakeField, useAuthFlash, useAuthPaint } from '@/components/auth/auth-bits';
import { administratorLoginIdentifier, DEFAULT_DOMAIN, DOMAIN_OPTIONS } from '@/components/auth/auth-flow';
import { useAuthNavigate } from '@/components/auth/signed-in-gate';

const UserIcon = CONSOLE_ICONS.user;
const LockIcon = CONSOLE_ICONS.lock;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight;
const PaletteIcon = CONSOLE_ICONS.palette;

/** login.js:18-23 — what this account can reach, in native order. */
const FACTS: readonly (readonly [LucideIcon, string, string])[] = [
  [CONSOLE_ICONS.calendar, '活动管理', '创建活动、处理报名与现场签到。'],
  [CONSOLE_ICONS.box, '物资管理', '处理借用申请，登记出库与归还。'],
  [CONSOLE_ICONS.heart, '志愿服务', '查看参与记录，确认志愿时长。'],
  [CONSOLE_ICONS.megaphone, '内容发布', '审核投稿并安排宣传计划。'],
];

const MEMBER_TITLE = '该账号属于活动平台';
const MEMBER_MESSAGE = '这里只对管理平台账号开放，已为你打开个人中心。';

export function ConsoleLoginView() {
  const pathname = usePathname();
  const route = pathname || '/console/login';
  const searchParams = useSearchParams();
  const next = searchParams.get('next') || '/console/overview';
  const go = useAuthNavigate('console');
  const { flash, push, dismiss } = useAuthFlash();
  useAuthPaint(route);

  const [username, setUsername] = useState('');
  const [domain, setDomain] = useState(DEFAULT_DOMAIN);
  const [password, setPassword] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; rateLimited: boolean } | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);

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
      identifier = administratorLoginIdentifier(username, domain);
    } catch (error) {
      setUsernameError((error as Error).message);
      shakeField(usernameRef.current);
      usernameRef.current?.focus();
      return;
    }
    if (!identifier) {
      setUsernameError('请输入管理员账号');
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
      // login.js:70-76 — a member can authenticate here but has no console to
      // reach; send it to its own surface instead of a workspace of 403s.
      if (payload?.user?.consoleAccess !== true) {
        handoffFlash('warning', MEMBER_TITLE, MEMBER_MESSAGE);
        push({ tone: 'warning', title: MEMBER_TITLE, message: MEMBER_MESSAGE });
        go('/me', { replace: true });
        return;
      }
      push({ tone: 'success', title: '登录成功', message: '已进入运营端工作区。' });
      go(next.startsWith('/console') ? next : '/console/overview', { replace: true });
    } catch (error) {
      const rateLimited = error instanceof ApiError && error.isRateLimited;
      setFailure({ message: (error as Error).message || '登录失败，请稍后重试。', rateLimited });
      shake(errorRef.current);
      setPassword('');
      passwordRef.current?.focus();
    } finally {
      pendingRef.current = false;
    }
  }, [username, domain, password, next, go, push]);

  useEffect(() => {
    focusOnDesktop(usernameRef.current);
  }, []);

  return (
    <div className="auth-page">
      <header className="stack-3 auth-head">
        <div className="row-3">
          <AuthBackLink href="/">返回活动平台</AuthBackLink>
          <span className="spacer" />
          <IconButton
            label="外观主题"
            icon={PaletteIcon}
            variant="secondary"
            className="theme-trigger"
            onClick={() => setThemeOpen(true)}
          />
        </div>
        <p className="t-label auth-head__label">南京大学红十字会 · 运营管理端</p>
        <h1 className="t-h1 auth-head__title">欢迎回来</h1>
        <p className="auth-prose">登录后可处理活动报名、物资申请和内容审核。</p>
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
            ref={usernameRef}
            label="管理员账号"
            name="username"
            required
            icon={UserIcon}
            autoComplete="username"
            placeholder="学号、完整邮箱或原管理账号"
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
            hint="填写学号时自动补全邮箱；完整邮箱及原管理账号不受此选项影响。"
            onInput={(event) => setDomain(event.target.value)}
          />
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
          <div ref={errorRef} role="alert" hidden={!failure}>
            {failure ? (
              <Notice tone={failure.rateLimited ? 'warning' : 'error'} title={failure.rateLimited ? '登录尝试过多' : '无法登录'}>
                {failure.message}
              </Notice>
            ) : null}
          </div>
          <Button variant="primary" size="lg" block icon={ArrowRightIcon} onClick={() => submit()}>
            登录运营端
          </Button>
          <p className="t-caption t-muted">
            活动平台成员账号请走
            <ShellLink href="/login" className="t-caption">
              活动平台登录
            </ShellLink>
            。
          </p>
          <hr className="auth-divider" />
          <div className="row-3 row-wrap">
            <span className="spacer" />
            <ButtonLink variant="ghost" size="sm" href="/about">
              平台与隐私说明
            </ButtonLink>
          </div>
        </form>
      </Panel>

      <Panel>
        <div className="stack-4">
          <p className="t-label auth-head__label">这个入口可以处理什么</p>
          <dl className="auth-dl">
            {FACTS.map(([Icon, term, description]) => (
              <div key={term} className="auth-dl__row">
                <dt className="t-caption t-muted row-2">
                  <Icon aria-hidden className="ico ico--sm" />
                  <span>{term}</span>
                </dt>
                <dd className="t-secondary">
                  <span>{description}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Panel>

      <p className="t-caption t-muted auth-signature">人道 · 博爱 · 奉献</p>

      <Drawer
        open={themeOpen}
        onOpenChange={setThemeOpen}
        title="管理平台外观"
        description="选择即刻预览，下次打开时保留。两个平台可分别设置。"
        width={540}
        footer={
          <Button variant="primary" onClick={() => setThemeOpen(false)}>
            完成
          </Button>
        }
      >
        <ThemePicker />
      </Drawer>

      <AuthFeedback feedback={flash} onDismiss={dismiss} />
    </div>
  );
}
