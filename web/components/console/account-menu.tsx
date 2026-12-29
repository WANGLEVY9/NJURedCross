'use client';

/**
 * Account menu + avatar drawer — port of `public/app/console/shell.js:499-577`.
 * The menu is an object menu (frozen `menuFromTrigger`), logout is an
 * irreversible confirmation (frozen `confirmAction` → Modal), and the avatar
 * picker is a Drawer because it is an edit flow, not a confirmation.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Drawer, confirmAction, menuFromTrigger, type MenuItem } from '@/components/ui/overlay';
import { getSessionState, onSessionChange, setSession, type SessionState, type SessionUser } from '@/lib/api';
import { logout as logoutAccount, updateAvatar } from '@/lib/auth';
import { leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { initials, relative } from '@njuredcross/shared/format';
import { useFlash } from './flash';
import { CONSOLE_ICONS } from './icons';
import { isConsoleMigrated } from './routes';

const UploadIcon = CONSOLE_ICONS.upload;
const ClockIcon = CONSOLE_ICONS.clock;
const UserIcon = CONSOLE_ICONS.user;
const HelpIcon = CONSOLE_ICONS.help;
const ImageIcon = CONSOLE_ICONS.image;
const LogoutIcon = CONSOLE_ICONS.logout;

type NamedUser = SessionUser & { displayName?: string; realName?: string; roleLabel?: string; avatarUrl?: string };

/** shell.js:73 — local helper, not a semantic source. */
export function consoleDisplayName(user: SessionUser | null): string {
  const named = user as NamedUser | null;
  return named?.displayName || named?.realName || named?.username || '未登录';
}

export function consoleRoleLabel(user: SessionUser | null): string {
  return (user as NamedUser | null)?.roleLabel || '运营端';
}

const noopSubscribe = () => () => {};

/**
 * `core/keys.js` reads `navigator.platform` at module scope, so it cannot be
 * imported into a component that Next also renders on the server. Same test,
 * evaluated lazily.
 */
export function modLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl';
  return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';
}

/** Hydration-safe modifier key label: SSR and first client render both use 'Ctrl'. */
export function useModLabel(): string {
  return useSyncExternalStore(noopSubscribe, modLabel, () => 'Ctrl');
}

function AvatarDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const picker = useRef<FieldHandle>(null);
  const [error, setError] = useState<string | null>(null);
  // Native clears `picker.control.value` on close; remounting the field does the
  // same without mutating a ref the compiler treats as render-owned.
  const [resetKey, setResetKey] = useState(0);
  const { notify } = useFlash();

  useEffect(() => {
    const control = picker.current?.control;
    if (control instanceof HTMLInputElement) {
      control.accept = 'image/jpeg,image/png,image/webp';
      control.required = true;
    }
  }, [open, resetKey]);

  const save = async () => {
    const control = picker.current?.control;
    const file = control instanceof HTMLInputElement ? control.files?.[0] : undefined;
    if (!file) {
      setError('请先选择一张图片。');
      picker.current?.focus();
      return;
    }
    const form = new FormData();
    form.append('avatar', file);
    try {
      const result = await updateAvatar(form);
      const session = getSessionState();
      setSession({
        user: { ...session.user, ...result.user },
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt,
      });
      setError(null);
      onOpenChange(false);
      notify({ tone: 'success', title: '头像已更新' });
    } catch (cause) {
      setError((cause as Error)?.message || '头像更新失败，请稍后重试。');
    }
  };

  const change = (next: boolean) => {
    if (!next) {
      setError(null);
      setResetKey((key) => key + 1);
    }
    onOpenChange(next);
  };

  return (
    <Drawer
      open={open}
      onOpenChange={change}
      eyebrow="账号设置"
      title="更新头像"
      description="头像只用于当前管理端账号识别，不会出现在公众端。"
      width={420}
      footer={
        <>
          <Button variant="ghost" onClick={() => change(false)}>
            取消
          </Button>
          <span className="flex-1" />
          <Button variant="primary" icon={UploadIcon} onClick={save}>
            保存头像
          </Button>
        </>
      }
    >
      <Field
        key={resetKey}
        ref={picker}
        label="选择头像"
        name="avatar"
        type="file"
        required
        error={error}
        hint="仅支持 JPG、PNG、WebP，不超过 2 MB。上传后会自动裁成正方形并压缩。"
      />
    </Drawer>
  );
}

export function ConsoleAccount({ onOpenPalette }: { onOpenPalette: () => void }) {
  const router = useRouter();
  const { notify } = useFlash();
  const [session, setSessionState] = useState<SessionState>(() => getSessionState());
  const [avatarOpen, setAvatarOpen] = useState(false);

  useEffect(() => onSessionChange(setSessionState), []);

  const go = useCallback(
    (path: string) => {
      void timeBrowserPhase(path, 'navigation', () => {
        if (isConsoleMigrated(path)) router.push(path);
        else leaveTo(path);
      });
    },
    [router],
  );

  const logout = useCallback(async () => {
    const confirmed = await confirmAction({
      title: '退出当前登录？',
      description: '退出后需要重新输入账号密码才能访问物资、活动与审核数据。未提交的表单内容会丢失。',
      confirmLabel: '退出登录',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await logoutAccount();
      notify({ tone: 'success', title: '已退出登录' });
      // Full document load even though the route migrated: it discards every
      // module-level client cache (session, warmed prefetches) in one step.
      leaveTo('/console/login');
    } catch (cause) {
      notify({ tone: 'error', title: '退出失败', message: (cause as Error)?.message || '请稍后重试。' });
    }
  }, [notify]);

  const open = (event: MouseEvent<HTMLButtonElement>) => {
    const items: MenuItem[] = [
      { label: consoleDisplayName(session.user), heading: true },
      { label: `会话到期 ${relative(session.expiresAt)}`, icon: ClockIcon, disabled: true },
      { separator: true },
      { label: '管理员中心', icon: UserIcon, onSelect: () => go('/console/admin') },
      { label: '快捷键一览', icon: HelpIcon, keys: [modLabel(), 'K'], onSelect: onOpenPalette },
      { label: '更新头像', icon: ImageIcon, onSelect: () => setAvatarOpen(true) },
      { separator: true },
      {
        label: '退出登录',
        icon: LogoutIcon,
        variant: 'danger',
        onSelect: () => {
          void logout();
        },
      },
    ];
    menuFromTrigger(event.currentTarget, items);
  };

  const user = session.user as NamedUser | null;
  const name = consoleDisplayName(session.user);

  return (
    <>
      <button className="who" type="button" aria-haspopup="menu" onClick={open}>
        <span className="sr-only">账号菜单</span>
        <span className="who__avatar" aria-hidden>
          {user?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- avatar bytes come from the API, not the asset pipeline
            <img className="who__image" src={user.avatarUrl} alt="" width={32} height={32} decoding="async" />
          ) : (
            <span className="avatar">{initials(name)}</span>
          )}
        </span>
        <span className="who__text">
          <b>{name}</b>
          <small>{consoleRoleLabel(session.user)}</small>
        </span>
      </button>
      <AvatarDrawer open={avatarOpen} onOpenChange={setAvatarOpen} />
    </>
  );
}
