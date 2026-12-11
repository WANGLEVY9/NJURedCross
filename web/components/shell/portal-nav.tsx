'use client';

import { Button, buttonVariants } from '@/components/ui/button';
import type { SessionState } from '@/lib/api';
import { cn } from '@/lib/cn';
import { PORTAL_HEADER_LINKS, isNavActive } from '@/lib/navigation';
import { shellIcon } from './icons';
import { ShellLink } from './shell-link';
import { warmRoute } from './warm';

const Quote = shellIcon('quote');
const Lock = shellIcon('lock');
const User = shellIcon('user');

export function PortalNav({
  pathname,
  open,
  session,
  onFeedback,
  onNavigate,
}: {
  pathname: string;
  open: boolean;
  session: SessionState;
  onFeedback: () => void;
  onNavigate: () => void;
}) {
  const consoleAccess = Boolean(session.user?.consoleAccess);
  const utilityHref = consoleAccess ? '/console/overview' : '/console/login';

  return (
    <nav className="pnav" id="portal-navigation" aria-label="主导航" data-open={open ? 'true' : undefined}>
      {PORTAL_HEADER_LINKS.map((item) => {
        const Icon = shellIcon(item.iconName);
        return (
          <ShellLink
            key={item.path}
            href={item.path}
            className="pnav__link"
            aria-current={isNavActive(item.path, pathname) ? 'page' : undefined}
            onClick={onNavigate}
            onPointerEnter={() => warmRoute(item.path)}
            onFocus={() => warmRoute(item.path)}
          >
            <Icon aria-hidden className="ico ico--sm pnav__icon" />
            <span>{item.label}</span>
          </ShellLink>
        );
      })}
      <button
        type="button"
        className="pnav__link pnav__utility"
        onClick={() => {
          onNavigate();
          onFeedback();
        }}
      >
        <Quote aria-hidden className="ico ico--sm pnav__icon" />
        <span>问题反馈</span>
      </button>
      <ShellLink
        href={utilityHref}
        className="pnav__link pnav__utility"
        hidden={session.authenticated && !consoleAccess}
        onClick={onNavigate}
      >
        <Lock aria-hidden className="ico ico--sm pnav__icon" />
        <span>{consoleAccess ? '管理平台' : '管理端登录'}</span>
      </ShellLink>
    </nav>
  );
}

/**
 * Auth affordances mirror the session. The console link is never shown to a
 * plain member: the console would refuse them anyway.
 */
export function PortalAuth({ session, onFeedback }: { session: SessionState; onFeedback: () => void }) {
  const ghost = buttonVariants({ variant: 'ghost', size: 'sm' });
  const consoleAccess = Boolean(session.user?.consoleAccess);

  return (
    <span className="row-2 phead__auth">
      <Button variant="ghost" size="sm" icon={Quote} onClick={onFeedback} data-hide-sm="true" data-feedback-entry="true">
        问题反馈
      </Button>
      {!session.authenticated ? (
        <>
          <ShellLink href="/console/login" className={cn(ghost)} data-hide-sm="true">
            <Lock aria-hidden className="size-4" />
            <span>管理端</span>
          </ShellLink>
          <ShellLink href="/login" className={cn(ghost)} data-account="true">
            <User aria-hidden className="size-4" />
            <span>登录</span>
          </ShellLink>
        </>
      ) : consoleAccess ? (
        <ShellLink href="/console/overview" className={cn(ghost)} data-hide-sm="true">
          <Lock aria-hidden className="size-4" />
          <span>管理平台</span>
        </ShellLink>
      ) : null}
    </span>
  );
}